import Anthropic from '@anthropic-ai/sdk';
import { resolveProviderConfig } from './analyze-shared';
import { aiErrorFromResponse } from './ai-errors';

// 音声入力テキストの校正は軽い処理なので、速くて安いモデルを固定で使う。
const FAST_MODEL: Record<'anthropic' | 'openrouter', string> = {
  anthropic: 'claude-haiku-4-5',
  openrouter: 'anthropic/claude-3.5-haiku',
};

const SYSTEM_PROMPT = `あなたは日本語の「音声入力テキスト」を整える校正者です。次のルールを厳守してください。
- 句読点・改行・スペースを補い、読みやすい段落に整える。
- 文脈から明らかな誤変換（同音異義語の変換ミス、助詞の崩れ、言い間違いの重複など）だけを自然に直す。
- **意味・内容・語り口・一人称は変えない**。要約・脚色・情報の追加や削除はしない。
- 夢の記録なので、非現実的な内容でもそのまま尊重する。
- 出力は整えた本文のみ。前置き・説明・引用符・コードブロックは付けない。`;

/**
 * 音声入力された夢テキストを、意味を変えずに読みやすく整える。
 * 失敗時は例外を投げる（呼び出し側で握る）。
 */
export async function cleanupTranscript(text: string, userProvider?: string): Promise<string> {
  const { provider, apiKey } = resolveProviderConfig(userProvider);
  if (!apiKey) {
    throw new Error(
      `${provider === 'anthropic' ? 'ANTHROPIC_API_KEY' : 'OPENROUTER_API_KEY'} is not configured`
    );
  }
  const model = FAST_MODEL[provider];
  const userContent = `次の音声入力テキストを、ルールに従って整えてください。\n\n---\n${text}\n---`;

  if (provider === 'anthropic') {
    const client = new Anthropic({ apiKey });
    const res = await client.messages.create({
      model,
      max_tokens: 2000,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: userContent }],
    });
    const out = res.content
      .filter((b): b is Anthropic.TextBlock => b.type === 'text')
      .map((b) => b.text)
      .join('')
      .trim();
    if (!out) throw new Error('整形結果が空でした');
    return out;
  }

  // OpenRouter
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      max_tokens: 2000,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userContent },
      ],
      reasoning: { enabled: false },
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw aiErrorFromResponse('OpenRouter', res.status, detail);
  }
  const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const out = (json.choices?.[0]?.message?.content ?? '').trim();
  if (!out) throw new Error('整形結果が空でした');
  return out;
}
