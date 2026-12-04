import { put } from '@vercel/blob';

interface DreamForImage {
  id: string;
  title: string;
  content: string;
  setting?: string | null;
}

// OpenRouter 経由の画像生成モデル。既定は最安・現行の Gemini 2.5 Flash Image(Nano Banana)。
// 環境変数 DREAM_IMAGE_MODEL で差し替え可能（例: openai/gpt-5-image, black-forest-labs/flux.2-pro 等）。
const DEFAULT_IMAGE_MODEL = 'google/gemini-2.5-flash-image';

/** 夢の内容から、絵にするためのプロンプトを組み立てる（安全・抽象寄り） */
function buildImagePrompt(dream: DreamForImage): string {
  const content = dream.content.slice(0, 1500);
  return [
    'やわらかく幻想的なイラストレーションを1枚描いてください。夢の世界を象徴的・絵画的に表現します。',
    '穏やかで美しい色彩、淡い光、少し神秘的な雰囲気。人物が出る場合も顔の細部は描き込みすぎない。',
    '画像内に文字やロゴは入れない。過激・不快な表現は避け、象徴的でやさしい表現にする。',
    '',
    `タイトル: ${dream.title}`,
    dream.setting ? `場所: ${dream.setting}` : '',
    `夢の内容: ${content}`,
  ]
    .filter(Boolean)
    .join('\n');
}

export class DreamImageError extends Error {
  constructor(
    message: string,
    public kind: 'no_key' | 'moderation' | 'api' | 'upload' = 'api'
  ) {
    super(message);
  }
}

const EXT_BY_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

/**
 * 夢のイメージ画像を OpenRouter（既定: Gemini 2.5 Flash Image）で生成し、
 * Vercel Blob に保存して URL を返す。OpenRouter の chat/completions に
 * modalities:["image","text"] を付け、画像は choices[0].message.images[0].image_url.url
 * に base64 データURLとして返る。
 */
export async function generateAndStoreDreamImage(
  dream: DreamForImage,
  userId: string
): Promise<string> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new DreamImageError('OPENROUTER_API_KEY is not configured', 'no_key');
  }
  const model = process.env.DREAM_IMAGE_MODEL || DEFAULT_IMAGE_MODEL;

  // 1) 画像生成（OpenRouter chat/completions, 画像モダリティ）
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: buildImagePrompt(dream) }],
      modalities: ['image', 'text'],
      image_config: { aspect_ratio: '1:1' },
    }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    if (res.status === 400 && /safety|moderation|content policy|blocked|prohibited/i.test(detail)) {
      throw new DreamImageError(
        'この夢の内容は画像生成の安全ポリシーにより画像化できませんでした。',
        'moderation'
      );
    }
    throw new DreamImageError(`OpenRouter image API error: ${res.status} ${detail}`.trim(), 'api');
  }

  const json = (await res.json()) as {
    choices?: Array<{
      message?: {
        content?: string;
        images?: Array<{ image_url?: { url?: string } }>;
      };
    }>;
  };

  const dataUrl = json.choices?.[0]?.message?.images?.[0]?.image_url?.url;
  if (!dataUrl) {
    // 画像が無くテキストだけ返るのは、安全フィルタや未対応時に起きやすい
    throw new DreamImageError(
      'この夢の内容は画像化できませんでした（内容によっては安全ポリシーで生成されないことがあります）。別の夢でお試しください。',
      'moderation'
    );
  }

  const m = dataUrl.match(/^data:(image\/[\w.+-]+);base64,(.+)$/s);
  if (!m) {
    throw new DreamImageError('画像データの形式を解釈できませんでした', 'api');
  }
  const mime = m[1].toLowerCase();
  const buffer = Buffer.from(m[2], 'base64');
  const ext = EXT_BY_MIME[mime] ?? 'png';

  // 2) Vercel Blob に保存（BLOB_READ_WRITE_TOKEN は環境変数から自動取得）
  try {
    const { url } = await put(`dream-images/${userId}/${dream.id}-${Date.now()}.${ext}`, buffer, {
      access: 'public',
      contentType: mime,
    });
    return url;
  } catch (e) {
    throw new DreamImageError(
      `画像の保存に失敗しました: ${e instanceof Error ? e.message : String(e)}`,
      'upload'
    );
  }
}
