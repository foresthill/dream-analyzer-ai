import { put } from '@vercel/blob';
import { stylePromptByKey } from './dream-image-styles';
import { fastComplete } from './ai/text';
import { recordAiLog } from './ai-log';

interface DreamForImage {
  id: string;
  title: string;
  content: string;
  setting?: string | null;
}

// OpenRouter 経由の画像生成モデル。既定は最安・現行の Gemini 2.5 Flash Image(Nano Banana)。
// 環境変数 DREAM_IMAGE_MODEL で差し替え可能（例: black-forest-labs/flux.2-pro 等）。
const DEFAULT_IMAGE_MODEL = 'google/gemini-2.5-flash-image';
// OpenAI 直結時の既定画像モデル（DREAM_IMAGE_MODEL_OPENAI で差し替え可）。
const DEFAULT_OPENAI_IMAGE_MODEL = 'gpt-image-1';

const NO_TEXT_RULE = '1枚のイラストとして描く。画像内に文字やロゴは入れない。';

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';

type ImageProvider = 'openai' | 'openrouter';

/**
 * 画像生成プロバイダーを解決する。
 * 既定: DREAM_IMAGE_PROVIDER の指定 > OPENAI_API_KEY があれば openai > openrouter。
 * （OpenRouter のクレジットが無く OpenAI にある、という状況にそのまま対応）
 */
function resolveImageProvider(): { provider: ImageProvider; model: string; apiKey?: string } {
  const explicit = process.env.DREAM_IMAGE_PROVIDER as ImageProvider | undefined;
  const useOpenAI = explicit === 'openai' || (!explicit && !!process.env.OPENAI_API_KEY);
  if (useOpenAI) {
    return {
      provider: 'openai',
      model: process.env.DREAM_IMAGE_MODEL_OPENAI || DEFAULT_OPENAI_IMAGE_MODEL,
      apiKey: process.env.OPENAI_API_KEY,
    };
  }
  return {
    provider: 'openrouter',
    model: process.env.DREAM_IMAGE_MODEL || DEFAULT_IMAGE_MODEL,
    apiKey: process.env.OPENROUTER_API_KEY,
  };
}

export class DreamImageError extends Error {
  /**
   * @param message      詳細メッセージ。サーバーログ専用（プロバイダの生レスポンス等を含みうる）。
   * @param kind         エラー種別。API ルートのステータス決定とUIの出し分けに使う。
   * @param userMessage  エンドユーザーに表示してよい安全な文言。生のAPIレスポンスやJSONは絶対に含めない。
   */
  constructor(
    message: string,
    public kind: 'no_key' | 'moderation' | 'api' | 'billing' | 'rate_limit' | 'upload' = 'api',
    public userMessage: string = '画像の生成に失敗しました。しばらくしてから再度お試しください。'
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
async function buildSafeImagePrompt(dream: DreamForImage): Promise<string> {
  const system =
    'あなたは画像生成用プロンプトの専門家です。与えられた「夢の記録」を、画像生成の安全ポリシーに抵触しない' +
    '幻想的・象徴的なイラスト用プロンプトに書き換えてください。暴力・流血・性的表現・ヌード・残虐・実在の人物や' +
    '極端に不快な要素は、直接描写せず、象徴的・抽象的なモチーフ（光、影、自然、色、形など）に置き換えること。' +
    '穏やかで美しい、絵画的な情景にする。日本語で、画像プロンプトの本文のみを出力（説明や前置きは不要）。';
  const user = fallbackPrompt(dream);

  try {
    // 共通テキストヘルパ（キーのあるプロバイダーを自動選択、Claude優先）。
    const out = await fastComplete({ system, user, maxTokens: 600 });
    return out || fallbackPrompt(dream);
  } catch {
    return fallbackPrompt(dream);
  }
}

const MODERATION_RE = /safety|moderation|content policy|blocked|prohibited|rejected|not allowed/i;

/**
 * 画像APIのエラーを分類して DreamImageError にする（OpenRouter/OpenAI 共通）。
 * detail（プロバイダの生レスポンス）は message に残してサーバーログ専用にし、
 * userMessage にはユーザー向けの安全な文言だけを入れる（生JSONを画面に出さない）。
 */
function imageApiError(providerLabel: string, status: number, detail: string): DreamImageError {
  const logMessage = `${providerLabel} image API error: ${status} ${detail}`.trim();
  // OpenAI の gpt-image-1 は組織認証(Verify Organization)が必要。未認証だと専用メッセージで案内。
  if (/verif/i.test(detail)) {
    return new DreamImageError(
      logMessage,
      'no_key',
      '画像生成の有効化が必要です（OpenAIの組織認証: platform.openai.com → Settings → Organization → General の「Verify Organization」）。認証後に再度お試しください。'
    );
  }
  const isCredits = /credit|balance|insufficient|payment required|quota/i.test(detail);
  if (status === 402 || isCredits) {
    return new DreamImageError(
      logMessage,
      'billing',
      'ただいま画像生成を一時的にご利用いただけません。時間をおいて再度お試しください。'
    );
  }
  if (status === 401 || status === 403) {
    return new DreamImageError(
      logMessage,
      'no_key',
      '画像生成が利用できない設定になっています。管理者にお問い合わせください。'
    );
  }
  if (status === 429) {
    return new DreamImageError(
      logMessage,
      'rate_limit',
      'アクセスが集中しています。少し時間をおいてから再度お試しください。'
    );
  }
  return new DreamImageError(logMessage, 'api');
}

/** OpenRouter(チャット補完＋modalities)で画像を1回生成。安全フィルタ等で出なければ null。 */
async function requestImageOpenRouter(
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
    if (res.status === 400 && MODERATION_RE.test(detail)) return null;
    // プロバイダの生レスポンス(detail)は message に残してサーバーログ専用にし、
    // userMessage にはユーザー向けの安全な文言だけを入れる（生JSONを画面に出さない）。
    throw imageApiError('OpenRouter', res.status, detail);
  }

  const json = (await res.json()) as {
    choices?: Array<{ message?: { images?: Array<{ image_url?: { url?: string } }> } }>;
  };
  return json.choices?.[0]?.message?.images?.[0]?.image_url?.url ?? null;
}

// モデルが使えない（未開放/組織未認証 等）ことを示すエラー本文のパターン。
const MODEL_UNAVAILABLE_RE = /does not exist|do not have access|must be verified|model_not_found|no access/i;
// gpt-image-1 が使えない時のフォールバック先（認証不要で使えることが多い）。
const OPENAI_FALLBACK_MODEL = process.env.DREAM_IMAGE_FALLBACK_MODEL || 'dall-e-3';

/** OpenAI の画像専用API(images/generations)で画像を1回生成（内部用・フォールバック無し）。 */
async function requestImageOpenAIOnce(
  apiKey: string,
  model: string,
  prompt: string
): Promise<string | null> {
  // gpt-image-1 は quality(low/medium/high/auto)で速度・コストを調整できる。
  // 既定は low（Vercel Hobby の関数60s制限内に収める＋低コスト）。DREAM_IMAGE_QUALITY で変更可。
  const body: Record<string, unknown> = { model, prompt, size: '1024x1024', n: 1 };
  if (model.startsWith('gpt-image')) {
    body.quality = process.env.DREAM_IMAGE_QUALITY || 'low';
  }
  const res = await fetch('https://api.openai.com/v1/images/generations', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    if ((res.status === 400 || res.status === 422) && MODERATION_RE.test(detail)) return null;
    throw imageApiError('OpenAI', res.status, detail);
  }

  const json = (await res.json()) as { data?: Array<{ b64_json?: string; url?: string }> };
  const b64 = json.data?.[0]?.b64_json;
  if (b64) return `data:image/png;base64,${b64}`;
  // 一部モデルは URL を返すので取得して base64 化
  const url = json.data?.[0]?.url;
  if (url) {
    const img = await fetch(url);
    if (!img.ok) return null;
    const buf = Buffer.from(await img.arrayBuffer());
    return `data:image/png;base64,${buf.toString('base64')}`;
  }
  return null;
}

/**
 * OpenAI 画像生成。指定モデルが使えない（未開放/組織未認証 等）場合は
 * 自動で dall-e-3 にフォールバックする。安全フィルタ等で出なければ null。
 */
async function requestImageOpenAI(
  apiKey: string,
  model: string,
  prompt: string
): Promise<string | null> {
  try {
    return await requestImageOpenAIOnce(apiKey, model, prompt);
  } catch (e) {
    if (
      e instanceof DreamImageError &&
      model !== OPENAI_FALLBACK_MODEL &&
      MODEL_UNAVAILABLE_RE.test(e.message)
    ) {
      console.warn(`[dream-image] ${model} 未開放のため ${OPENAI_FALLBACK_MODEL} にフォールバック`);
      return await requestImageOpenAIOnce(apiKey, OPENAI_FALLBACK_MODEL, prompt);
    }
    throw e;
  }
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
  const { provider, model, apiKey } = resolveImageProvider();
  const startedAt = Date.now();
  // 画像生成の呼び出しも動作ログ(/logs)に残す。専用の operation が無いので ANALYZE 枠に、
  // provider/model（openai / gpt-image-1 等）で画像生成と判別できるようにする。
  const logBase = {
    userId,
    operation: 'ANALYZE' as const,
    provider,
    model,
    prompt: `[IMAGE] ${dream.title}`,
    dreamId: dream.id,
  };

  try {
    if (!apiKey) {
      throw new DreamImageError(
        `${provider === 'openai' ? 'OPENAI_API_KEY' : 'OPENROUTER_API_KEY'} is not configured`,
        'no_key',
        '画像生成が利用できない設定になっています。管理者にお問い合わせください。'
      );
    }
    const requestImage = provider === 'openai' ? requestImageOpenAI : requestImageOpenRouter;

    // 1) 安全・象徴的なプロンプトへ書き換え、選択された画風を付与
    const basePrompt = await buildSafeImagePrompt(dream);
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
      const moderationMsg =
        'この夢は画像にできませんでした（内容によっては安全ポリシーで生成されないことがあります）。もう一度試すか、別の夢でお試しください。';
      throw new DreamImageError(moderationMsg, 'moderation', moderationMsg);
    }

    const m = dataUrl.match(/^data:(image\/[\w.+-]+);base64,(.+)$/s);
    if (!m) {
      throw new DreamImageError(
        'image data URL could not be parsed',
        'api',
        '画像の生成に失敗しました。しばらくしてから再度お試しください。'
      );
    }
    const mime = m[1].toLowerCase();
    const buffer = Buffer.from(m[2], 'base64');
    const ext = EXT_BY_MIME[mime] ?? 'png';

    // 3) Vercel Blob に保存（BLOB_READ_WRITE_TOKEN は環境変数から自動取得）
    let url: string;
    try {
      ({ url } = await put(`dream-images/${userId}/${dream.id}-${Date.now()}.${ext}`, buffer, {
        access: 'public',
        contentType: mime,
      }));
    } catch (e) {
      throw new DreamImageError(
        `blob upload failed: ${e instanceof Error ? e.message : String(e)}`,
        'upload',
        '画像の保存に失敗しました。しばらくしてから再度お試しください。'
      );
    }

    await recordAiLog({ ...logBase, status: 'SUCCESS', response: url, latencyMs: Date.now() - startedAt });
    return url;
  } catch (e) {
    // 失敗時はOpenAI等の生エラー本文を errorMessage に残す（/logs で原因を確認できる）。
    await recordAiLog({
      ...logBase,
      status: 'ERROR',
      errorMessage: e instanceof Error ? e.message : String(e),
      latencyMs: Date.now() - startedAt,
    });
    throw e;
  }
}
