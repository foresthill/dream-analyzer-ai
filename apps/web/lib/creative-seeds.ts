import Anthropic from '@anthropic-ai/sdk';
import { resolveProviderConfig } from './analyze-shared';
import { aiErrorFromResponse } from './ai-errors';

// 創作のタネは質がほしいので、そこそこ賢いモデルを使う（頻度は低い）。
const SEED_MODEL: Record<'anthropic' | 'openrouter', string> = {
  anthropic: 'claude-sonnet-5',
  openrouter: 'anthropic/claude-sonnet-4.5',
};

export interface CreativeSeeds {
  novel: string;
  music: string;
  game: string;
  visual: string;
}

const SYSTEM_PROMPT = `あなたは「夢」を創作のタネに変える発想のプロです。与えられた夢から、次の4方向のアイデアを日本語で簡潔に作ってください。説明や前置きは書かず、JSONのみを出力します。

- novel: 小説・物語のタネ。ログライン、または印象的な一場面（2〜3文）。
- music: 曲のタネ。**人が楽器や鼻歌で展開していける「種」**として、次の4つを改行で並べる（各見出しは【】付き、見出しは必ずこの順・この文言）:
  【キー/コード進行】キーと、ループできる4〜8小節のコード進行を1〜2案（例: Aマイナー / Am - F - C - G）。ダイアトニック中心で弾きやすく。
  【リフレイン（サビの種）】口ずさめる短いモチーフを言葉で描写（音の上下・リズム感）＋歌詞の一行案を1つ。鼻歌で再現できる具体性で。
  【テンポ・雰囲気・楽器】BPMの目安、ムード、主な楽器を一言ずつ。
  【Suno用プロンプト】作曲AI（Suno等）にそのまま貼れる英語スタイルタグ中心のプロンプト（ジャンル/ムード/テンポ/楽器/雰囲気）。
  ※あくまで発想の種。完成品ではなく、人が触って広げられる余白を残す。
- game: ゲームのタネ。世界観＋コアとなる遊び/仕掛け（2〜3文）。
- visual: 1枚絵・アートのディレクション。画風・構図・主なモチーフ（2〜3文）。

出力は必ず次の形のJSONのみ:
{"novel":"...","music":"...","game":"...","visual":"..."}`;

function buildUserPrompt(dream: { title: string; content: string; setting?: string | null }): string {
  return [
    `タイトル: ${dream.title}`,
    dream.setting ? `場所: ${dream.setting}` : '',
    `夢の内容: ${dream.content.slice(0, 1800)}`,
  ]
    .filter(Boolean)
    .join('\n');
}

function parseSeeds(raw: string): CreativeSeeds {
  let jsonText = raw.trim();
  const fenced = jsonText.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) jsonText = fenced[1];
  else {
    const start = jsonText.indexOf('{');
    const end = jsonText.lastIndexOf('}');
    if (start !== -1 && end !== -1 && end > start) jsonText = jsonText.slice(start, end + 1);
  }
  const obj = JSON.parse(jsonText) as Partial<CreativeSeeds>;
  return {
    novel: (obj.novel ?? '').trim(),
    music: (obj.music ?? '').trim(),
    game: (obj.game ?? '').trim(),
    visual: (obj.visual ?? '').trim(),
  };
}

/** 夢から創作のタネ（小説・曲(Suno用)・ゲーム・ビジュアル）を生成する。 */
export async function generateCreativeSeeds(
  dream: { title: string; content: string; setting?: string | null },
  userProvider?: string
): Promise<CreativeSeeds> {
  const { provider, apiKey } = resolveProviderConfig(userProvider);
  if (!apiKey) {
    throw new Error(
      `${provider === 'anthropic' ? 'ANTHROPIC_API_KEY' : 'OPENROUTER_API_KEY'} is not configured`
    );
  }
  const model = SEED_MODEL[provider];
  const userContent = buildUserPrompt(dream);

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
      .join('');
    return parseSeeds(out);
  }

  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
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
  return parseSeeds(json.choices?.[0]?.message?.content ?? '');
}
