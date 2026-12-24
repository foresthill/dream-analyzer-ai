import Anthropic from '@anthropic-ai/sdk';
import { resolveProviderConfig } from './analyze-shared';
import { aiErrorFromResponse } from './ai-errors';

// ゲームブック生成は構成力がほしいので賢めのモデルを使う（頻度は低い）。
const GAMEBOOK_MODEL: Record<'anthropic' | 'openrouter', string> = {
  anthropic: 'claude-sonnet-5',
  openrouter: 'anthropic/claude-sonnet-4.5',
};

export interface GamebookChoice {
  label: string;
  to: string;
}
export interface GamebookNode {
  id: string;
  text: string;
  choices: GamebookChoice[];
  ending?: string | null; // 結末ノードなら結末の種類（例: 希望の結末）
}
export interface Gamebook {
  title: string;
  intro: string;
  startId: string;
  nodes: GamebookNode[];
}

const SYSTEM_PROMPT = `あなたは、夢をもとに「選択肢で分岐するノベルゲーム（ゲームブック）」を作る作家です。
与えられた夢の世界観・雰囲気・モチーフを活かし、読者が選択しながら進む短い物語を設計してください。
説明や前置きは書かず、JSONのみを出力します。

設計ルール:
- ノード（場面）は 9〜13 個。id は "n1","n2",... の連番。開始は "n1"。
- 各ノードの text は 2〜4文の情景描写（二人称「あなた」で書くと没入しやすい）。
- 分岐ノードは choices を 2〜3 個持つ。各 choice は label（選択肢の文、15字前後）と to（遷移先ノードid）。
- 結末ノードは choices を空配列 [] にし、ending に結末の一言（例「静かな目覚め」「選ばれし者」）を入れる。
- 結末は 3〜4 個用意する。to は必ず実在するノードid を指すこと。ループしてもよいが、必ずどこかで結末に至れること。
- 夢の恐怖や不思議さを活かしてよいが、過度に残酷・露悪的にしない。

出力は必ず次の形のJSONのみ:
{
  "title": "物語のタイトル",
  "intro": "導入（1〜2文）",
  "startId": "n1",
  "nodes": [
    {"id":"n1","text":"...","choices":[{"label":"...","to":"n2"},{"label":"...","to":"n3"}]},
    {"id":"n9","text":"...","choices":[],"ending":"静かな目覚め"}
  ]
}`;

function buildUserPrompt(dream: { title: string; content: string; setting?: string | null }): string {
  return [
    `夢のタイトル: ${dream.title}`,
    dream.setting ? `場所: ${dream.setting}` : '',
    `夢の内容: ${dream.content.slice(0, 1800)}`,
  ]
    .filter(Boolean)
    .join('\n');
}

/** 生成されたゲームブックを検証し、壊れた参照を取り除いて遊べる形に整える。 */
export function sanitizeGamebook(gb: Gamebook): Gamebook {
  const nodes = (gb.nodes ?? []).filter((n) => n && typeof n.id === 'string' && n.id);
  const ids = new Set(nodes.map((n) => n.id));

  const cleaned: GamebookNode[] = nodes.map((n) => {
    const choices = (n.choices ?? [])
      .filter((c) => c && typeof c.label === 'string' && c.label.trim() && ids.has(c.to))
      .map((c) => ({ label: c.label.trim(), to: c.to }));
    const ending = (n.ending ?? '').toString().trim();
    return {
      id: n.id,
      text: (n.text ?? '').toString().trim(),
      choices,
      // 選択肢が無ければ結末扱い。ending 文言が無ければ既定を入れる。
      ending: choices.length === 0 ? ending || '夢のおわり' : ending || null,
    };
  });

  const startId = ids.has(gb.startId) ? gb.startId : cleaned[0]?.id ?? 'n1';
  return {
    title: (gb.title ?? '').toString().trim() || '夢のゲームブック',
    intro: (gb.intro ?? '').toString().trim(),
    startId,
    nodes: cleaned,
  };
}

function parseGamebook(raw: string): Gamebook {
  let jsonText = raw.trim();
  const fenced = jsonText.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) jsonText = fenced[1];
  else {
    const start = jsonText.indexOf('{');
    const end = jsonText.lastIndexOf('}');
    if (start !== -1 && end !== -1 && end > start) jsonText = jsonText.slice(start, end + 1);
  }
  const obj = JSON.parse(jsonText) as Gamebook;
  return sanitizeGamebook(obj);
}

/** 夢から選択肢分岐のノベルゲーム（ゲームブック）を生成する。 */
export async function generateGamebook(
  dream: { title: string; content: string; setting?: string | null },
  userProvider?: string
): Promise<Gamebook> {
  const { provider, apiKey } = resolveProviderConfig(userProvider);
  if (!apiKey) {
    throw new Error(
      `${provider === 'anthropic' ? 'ANTHROPIC_API_KEY' : 'OPENROUTER_API_KEY'} is not configured`
    );
  }
  const model = GAMEBOOK_MODEL[provider];
  const userContent = buildUserPrompt(dream);

  let out = '';
  if (provider === 'anthropic') {
    const client = new Anthropic({ apiKey });
    const res = await client.messages.create({
      model,
      max_tokens: 4000,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: userContent }],
    });
    out = res.content
      .filter((b): b is Anthropic.TextBlock => b.type === 'text')
      .map((b) => b.text)
      .join('');
  } else {
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        max_tokens: 4000,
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
    out = json.choices?.[0]?.message?.content ?? '';
  }

  const gb = parseGamebook(out);
  if (gb.nodes.length < 2) {
    throw new Error('物語の生成に失敗しました（構造が不完全）');
  }
  return gb;
}
