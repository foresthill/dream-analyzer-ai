import { put } from '@vercel/blob';
import { stylePromptByKey } from './dream-image-styles';

interface DreamForImage {
  id: string;
  title: string;
  content: string;
  setting?: string | null;
}

// OpenRouter 経由の画像生成モデル。既定は最安・現行の Gemini 2.5 Flash Image(Nano Banana)。
// 環境変数 DREAM_IMAGE_MODEL で差し替え可能（例: openai/gpt-5-image, black-forest-labs/flux.2-pro 等）。
const DEFAULT_IMAGE_MODEL = 'google/gemini-2.5-flash-image';
// 夢→安全な画像プロンプトへの書き換えに使う軽量テキストモデル。
const PROMPT_MODEL = process.env.DREAM_IMAGE_PROMPT_MODEL || 'google/gemini-2.5-flash';

const NO_TEXT_RULE = '1枚のイラストとして描く。画像内に文字やロゴは入れない。';

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';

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

/** フォールバック用の素朴なプロンプト（テキスト書き換えに失敗したとき用） */
function fallbackPrompt(dream: DreamForImage): string {
  const content = dream.content.slice(0, 1200);
  return [
    `タイトル: ${dream.title}`,
    dream.setting ? `場所: ${dream.setting}` : '',
    `夢の内容: ${content}`,
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * 夢の内容を、安全ポリシーに抵触しにくい「象徴的・絵画的」な画像プロンプトへ書き換える。
 * 暴力・性的・ヌード・流血・実在人物などは直接描写せず象徴的に置き換えることで、拒否を減らす。
 * 失敗時はフォールバックの素朴なプロンプトを返す。
 */
async function buildSafeImagePrompt(dream: DreamForImage, apiKey: string): Promise<string> {
  const system =
    'あなたは画像生成用プロンプトの専門家です。与えられた「夢の記録」を、画像生成の安全ポリシーに抵触しない' +
    '幻想的・象徴的なイラスト用プロンプトに書き換えてください。暴力・流血・性的表現・ヌード・残虐・実在の人物や' +
    '極端に不快な要素は、直接描写せず、象徴的・抽象的なモチーフ（光、影、自然、色、形など）に置き換えること。' +
    '穏やかで美しい、絵画的な情景にする。日本語で、画像プロンプトの本文のみを出力（説明や前置きは不要）。';
  const user = fallbackPrompt(dream);

  try {
    const res = await fetch(OPENROUTER_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: PROMPT_MODEL,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        max_tokens: 600,
        reasoning: { enabled: false },
      }),
    });
    if (!res.ok) return fallbackPrompt(dream);
    const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const out = (json.choices?.[0]?.message?.content ?? '').trim();
    return out || fallbackPrompt(dream);
  } catch {
    return fallbackPrompt(dream);
  }
}

/** 画像を1回生成して base64 データURLを返す。安全フィルタ等で画像が出なければ null。 */
async function requestImage(
  apiKey: string,
  model: string,
  prompt: string
): Promise<string | null> {
  const res = await fetch(OPENROUTER_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: prompt }],
      modalities: ['image', 'text'],
      image_config: { aspect_ratio: '1:1' },
    }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    // 安全ポリシー系は null（リトライ/やさしい通知へ）。それ以外は本当のAPIエラー。
    if (res.status === 400 && /safety|moderation|content policy|blocked|prohibited/i.test(detail)) {
      return null;
    }
    throw new DreamImageError(`OpenRouter image API error: ${res.status} ${detail}`.trim(), 'api');
  }

  const json = (await res.json()) as {
    choices?: Array<{ message?: { images?: Array<{ image_url?: { url?: string } }> } }>;
  };
  return json.choices?.[0]?.message?.images?.[0]?.image_url?.url ?? null;
}

/**
 * 夢のイメージ画像を生成し、Vercel Blob に保存して URL を返す。
 * 1) 夢を安全・象徴的なプロンプトへ書き換え → 2) 生成 → 3) 画像が出なければより抽象的にして1回リトライ。
 */
export async function generateAndStoreDreamImage(
  dream: DreamForImage,
  userId: string,
  style?: string
): Promise<string> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new DreamImageError('OPENROUTER_API_KEY is not configured', 'no_key');
  }
  const model = process.env.DREAM_IMAGE_MODEL || DEFAULT_IMAGE_MODEL;

  // 1) 安全・象徴的なプロンプトへ書き換え、選択された画風を付与
  const basePrompt = await buildSafeImagePrompt(dream, apiKey);
  const imagePrompt = `${basePrompt}\n\n画風: ${stylePromptByKey(style)}\n${NO_TEXT_RULE}`;

  // 2) 生成。画像が返らなければ、より抽象的にして1回だけリトライ。
  let dataUrl = await requestImage(apiKey, model, imagePrompt);
  if (!dataUrl) {
    const saferPrompt =
      imagePrompt +
      '\n\n※人物や具体的・過激な要素は描かず、さらに抽象度を上げて、象徴的な風景・光・自然・色彩のみで穏やかに表現してください。';
    dataUrl = await requestImage(apiKey, model, saferPrompt);
  }

  if (!dataUrl) {
    throw new DreamImageError(
      'この夢は画像にできませんでした（内容によっては安全ポリシーで生成されないことがあります）。もう一度試すか、別の夢でお試しください。',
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

  // 3) Vercel Blob に保存（BLOB_READ_WRITE_TOKEN は環境変数から自動取得）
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
