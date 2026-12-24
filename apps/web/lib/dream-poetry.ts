import Anthropic from '@anthropic-ai/sdk';
import { resolveProviderConfig } from './analyze-shared';
import { aiErrorFromResponse } from './ai-errors';

// 詩は言葉のセンスがほしいので、そこそこ賢いモデルを使う（頻度は低い）。
const POETRY_MODEL: Record<'anthropic' | 'openrouter', string> = {
  anthropic: 'claude-sonnet-5',
  openrouter: 'anthropic/claude-sonnet-4.5',
};

export interface DreamPoetry {
  poem: string;
  tanka: string;
  haiku: string;
}

const SYSTEM_PROMPT = `あなたは、夢を日本語の詩歌に変える詩人です。与えられた夢から、次の3つを作ってください。説明や前置きは書かず、JSONのみを出力します。

- poem: 自由詩。夢の情景や余韻を4〜8行で。改行は \\n で表現する。
- tanka: 短歌を一首。五・七・五・七・七のリズムを守る。句の区切りで半角スペースを入れる。
- haiku: 俳句を一句。五・七・五のリズムを守る。できれば季語を入れる。句の区切りで半角スペースを入れる。

いずれも夢の雰囲気・感情・象徴を生かし、説明的になりすぎないこと。

出力は必ず次の形のJSONのみ:
{"poem":"...","tanka":"...","haiku":"..."}`;

function buildUserPrompt(dream: { title: string; content: string; mood?: string | null }): string {
  return [
    `タイトル: ${dream.title}`,
    dream.mood ? `雰囲気: ${dream.mood}` : '',
    `夢の内容: ${dream.content.slice(0, 1800)}`,
  ]
    .filter(Boolean)
    .join('\n');
}

function parsePoetry(raw: string): DreamPoetry {
  let jsonText = raw.trim();
  const fenced = jsonText.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) jsonText = fenced[1];
  else {
    const start = jsonText.indexOf('{');
    const end = jsonText.lastIndexOf('}');
    if (start !== -1 && end !== -1 && end > start) jsonText = jsonText.slice(start, end + 1);
  }
  const obj = JSON.parse(jsonText) as Partial<DreamPoetry>;
  return {
    poem: (obj.poem ?? '').trim(),
    tanka: (obj.tanka ?? '').trim(),
    haiku: (obj.haiku ?? '').trim(),
  };
}

/** 夢から詩・短歌・俳句を生成する。 */
export async function generatePoetry(
  dream: { title: string; content: string; mood?: string | null },
  userProvider?: string
): Promise<DreamPoetry> {
  const { provider, apiKey } = resolveProviderConfig(userProvider);
  if (!apiKey) {
    throw new Error(
      `${provider === 'anthropic' ? 'ANTHROPIC_API_KEY' : 'OPENROUTER_API_KEY'} is not configured`
    );
  }
  const model = POETRY_MODEL[provider];
  const userContent = buildUserPrompt(dream);

  if (provider === 'anthropic') {
    const client = new Anthropic({ apiKey });
    const res = await client.messages.create({
      model,
      max_tokens: 1200,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: userContent }],
    });
    const out = res.content
      .filter((b): b is Anthropic.TextBlock => b.type === 'text')
      .map((b) => b.text)
      .join('');
    return parsePoetry(out);
  }

  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      max_tokens: 1200,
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
  return parsePoetry(json.choices?.[0]?.message?.content ?? '');
}
