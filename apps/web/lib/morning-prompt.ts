import Anthropic from '@anthropic-ai/sdk';
import { resolveProviderConfig } from './analyze-shared';
import { aiErrorFromResponse } from './ai-errors';

// お題は短く・毎朝気軽に。速いモデルで十分。
const PROMPT_MODEL: Record<'anthropic' | 'openrouter', string> = {
  anthropic: 'claude-haiku-4-5',
  openrouter: 'anthropic/claude-3.5-haiku',
};

export interface MorningPrompt {
  kind: string; // 書く / 描く / 口ずさむ / つくる など
  title: string; // お題の見出し（短く）
  prompt: string; // 具体的なお題（1〜2文、5分でできる）
}

const SYSTEM_PROMPT = `あなたは、前の晩に見た夢から「今朝の小さな創作のお題」を一つ出す人です。
朝、5分ほどで気軽にできる創作のきっかけを作ってください。説明や前置きは書かず、JSONのみを出力します。

ルール:
- お題は一つだけ。短く、具体的に、やさしく。
- 分析・解釈ではなく「手を動かす」お題にする（書く・描く・口ずさむ・写真を撮る・一行物語 など）。
- 夢の雰囲気やモチーフを一つ拾って活かす。
- kind は「書く」「描く」「口ずさむ」「つくる」などの短い動詞。

出力は必ず次の形のJSONのみ:
{"kind":"書く","title":"お題の見出し（10字前後）","prompt":"具体的なお題（1〜2文）"}`;

function buildUserPrompt(dream: { title: string; content: string }): string {
  return [`夢のタイトル: ${dream.title}`, `夢の内容: ${dream.content.slice(0, 1200)}`].join('\n');
}

function parsePrompt(raw: string): MorningPrompt {
  let jsonText = raw.trim();
  const fenced = jsonText.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) jsonText = fenced[1];
  else {
    const start = jsonText.indexOf('{');
    const end = jsonText.lastIndexOf('}');
    if (start !== -1 && end !== -1 && end > start) jsonText = jsonText.slice(start, end + 1);
  }
  const obj = JSON.parse(jsonText) as Partial<MorningPrompt>;
  return {
    kind: (obj.kind ?? '').trim() || 'つくる',
    title: (obj.title ?? '').trim() || '今朝のお題',
    prompt: (obj.prompt ?? '').trim(),
  };
}

/** 前夜の夢から、今朝の小さな創作のお題を生成する。 */
export async function generateMorningPrompt(
  dream: { title: string; content: string },
  userProvider?: string
): Promise<MorningPrompt> {
  const { provider, apiKey } = resolveProviderConfig(userProvider);
  if (!apiKey) {
    throw new Error(
      `${provider === 'anthropic' ? 'ANTHROPIC_API_KEY' : 'OPENROUTER_API_KEY'} is not configured`
    );
  }
  const model = PROMPT_MODEL[provider];
  const userContent = buildUserPrompt(dream);

  if (provider === 'anthropic') {
    const client = new Anthropic({ apiKey });
    const res = await client.messages.create({
      model,
      max_tokens: 600,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: userContent }],
    });
    const out = res.content
      .filter((b): b is Anthropic.TextBlock => b.type === 'text')
      .map((b) => b.text)
      .join('');
    return parsePrompt(out);
  }

  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      max_tokens: 600,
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
  return parsePrompt(json.choices?.[0]?.message?.content ?? '');
}
