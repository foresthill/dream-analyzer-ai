import { put } from '@vercel/blob';
import { aiErrorFromResponse } from './ai-errors';

interface DreamForSound {
  id: string;
  title: string;
  content: string;
  setting?: string | null;
  mood?: string | null;
}

// Stability AI Stable Audio（環境音・アンビエント生成）。
const STABILITY_URL = 'https://api.stability.ai/v2beta/audio/stable-audio-2/text-to-audio';
const DEFAULT_SOUND_MODEL = process.env.DREAM_SOUND_MODEL || 'stable-audio-2';
// 夢→英語アンビエントプロンプトへの書き換えに使う軽量テキストモデル（OpenRouter）。
const PROMPT_MODEL = process.env.DREAM_SOUND_PROMPT_MODEL || 'google/gemini-2.5-flash';
const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';

// 既定の長さ（秒）。Vercel Hobby の関数タイムアウト(60s)に収まるよう控えめに。
const DEFAULT_DURATION = 45;

export class DreamSoundError extends Error {
  constructor(
    message: string,
    public kind: 'no_key' | 'api' | 'upload' = 'api'
  ) {
    super(message);
  }
}

function fallbackPrompt(dream: DreamForSound): string {
  const bits = [dream.title, dream.setting ?? '', dream.mood ?? ''].filter(Boolean).join(', ');
  return `Ambient dreamlike soundscape inspired by: ${bits}. Soft synth pads, gentle atmosphere, ethereal, calm, no vocals.`;
}

/**
 * 夢の内容を、Stable Audio 向けの英語アンビエント・サウンドプロンプトに書き換える。
 * 歌モノではなく「環境音／アンビエント」になるよう誘導する。失敗時はフォールバック。
 */
async function buildAmbientPrompt(dream: DreamForSound, openrouterKey?: string): Promise<string> {
  if (!openrouterKey) return fallbackPrompt(dream);
  const system =
    'You write concise prompts for the Stable Audio music/sound model. ' +
    'Turn the given dream into a short ENGLISH prompt for an AMBIENT SOUNDSCAPE (not a song with vocals). ' +
    'Capture the mood and setting as atmosphere: describe genre/mood tags, textures, instruments (e.g. soft synth pads, drones, field recordings, distant wind/water), tempo feel, and overall atmosphere. ' +
    'Keep it under 60 words. No vocals, no lyrics. Output ONLY the prompt text.';
  const user = [
    `Title: ${dream.title}`,
    dream.setting ? `Setting: ${dream.setting}` : '',
    dream.mood ? `Mood: ${dream.mood}` : '',
    `Dream: ${dream.content.slice(0, 1200)}`,
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const res = await fetch(OPENROUTER_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${openrouterKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: PROMPT_MODEL,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        max_tokens: 300,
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

/**
 * 夢から環境音（アンビエント）を生成し、Vercel Blob に保存して URL を返す。
 */
export async function generateAndStoreDreamSound(
  dream: DreamForSound,
  userId: string,
  durationSec = DEFAULT_DURATION
): Promise<{ url: string; prompt: string }> {
  const stabilityKey = process.env.STABILITY_API_KEY;
  if (!stabilityKey) {
    throw new DreamSoundError('STABILITY_API_KEY is not configured', 'no_key');
  }

  // 1) 夢 → 英語アンビエントプロンプト
  const prompt = await buildAmbientPrompt(dream, process.env.OPENROUTER_API_KEY);

  // 2) Stable Audio で生成（multipart/form-data、accept: audio/* で生バイトが返る）
  const duration = Math.min(Math.max(Math.round(durationSec), 10), 90);
  const form = new FormData();
  form.append('prompt', prompt);
  form.append('output_format', 'mp3');
  form.append('duration', String(duration));
  form.append('model', DEFAULT_SOUND_MODEL);

  const res = await fetch(STABILITY_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${stabilityKey}`, accept: 'audio/*' },
    body: form,
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    // 生レスポンス(detail)はログ専用。ユーザーには原因別の安全文言を返す。
    throw aiErrorFromResponse('Stable Audio', res.status, detail, '環境音の生成に失敗しました。しばらくしてから再度お試しください。');
  }

  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length === 0) {
    throw new DreamSoundError('音声データが空でした', 'api');
  }

  // 3) Vercel Blob に保存
  try {
    const { url } = await put(`dream-audio/${userId}/${dream.id}-${Date.now()}.mp3`, buffer, {
      access: 'public',
      contentType: 'audio/mpeg',
    });
    return { url, prompt };
  } catch (e) {
    throw new DreamSoundError(
      `音声の保存に失敗しました: ${e instanceof Error ? e.message : String(e)}`,
      'upload'
    );
  }
}
