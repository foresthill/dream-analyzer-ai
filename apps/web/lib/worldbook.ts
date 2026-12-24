import Anthropic from '@anthropic-ai/sdk';
import { resolveProviderConfig } from './analyze-shared';
import { aiErrorFromResponse } from './ai-errors';

// ワールドブックは世界観をまとめる作業。質がほしいので賢めのモデルを使う（頻度は低い）。
const WORLDBOOK_MODEL: Record<'anthropic' | 'openrouter', string> = {
  anthropic: 'claude-sonnet-5',
  openrouter: 'anthropic/claude-sonnet-4.5',
};

export interface MotifCount {
  name: string;
  count: number;
}

export interface DreamMotifs {
  dreamCount: number;
  symbols: MotifCount[];
  themes: MotifCount[];
  characters: MotifCount[];
  settings: MotifCount[];
}

export interface Worldbook {
  worldName: string;
  overview: string;
  laws: string[];
  powers: { name: string; meaning: string }[];
  figures: { name: string; role: string }[];
  places: { name: string; description: string }[];
}

interface DreamForMotifs {
  title: string;
  content: string;
  setting?: string | null;
  characters?: string[];
  analyses?: { symbols: unknown; themes?: string[] }[];
}

function tally(values: Iterable<string>): MotifCount[] {
  const map = new Map<string, number>();
  for (const raw of values) {
    const v = raw?.trim();
    if (!v) continue;
    map.set(v, (map.get(v) ?? 0) + 1);
  }
  return [...map.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** 1人のドリーマーの夢（＋分析）から、繰り返し現れるモチーフを集計する。 */
export function aggregateMotifs(dreams: DreamForMotifs[]): DreamMotifs {
  const symbolVals: string[] = [];
  const themeVals: string[] = [];
  const characterVals: string[] = [];
  const settingVals: string[] = [];

  for (const dream of dreams) {
    const latest = dream.analyses?.[0];
    if (latest?.symbols) {
      const symbols = latest.symbols as Array<{ symbol?: string }>;
      for (const s of symbols) if (s?.symbol) symbolVals.push(s.symbol);
    }
    if (latest?.themes) for (const t of latest.themes) themeVals.push(t);
    if (dream.characters) for (const c of dream.characters) characterVals.push(c);
    if (dream.setting) settingVals.push(dream.setting);
  }

  return {
    dreamCount: dreams.length,
    symbols: tally(symbolVals),
    themes: tally(themeVals),
    characters: tally(characterVals),
    settings: tally(settingVals),
  };
}

const SYSTEM_PROMPT = `あなたは、ある人が見た夢の数々を一つの「神話的な世界設定（ワールドブック）」として編む世界観デザイナーです。
繰り返し現れるモチーフを、創作（小説・ゲーム・TRPGなど）にそのまま使える"設定資料"へと昇華してください。

ルール:
- これは心理分析でも占いでもありません。夢に現れた要素を、架空世界の神話・法則・存在・場所として詩的かつ具体的に描きます。
- 与えられたモチーフ（繰り返し出てくるシンボル・テーマ・登場人物・場所）を素材として必ず活かすこと。
- 日本語。説明や前置きは書かず、JSONのみを出力します。

出力は必ず次の形のJSONのみ:
{
  "worldName": "この夢世界の名前（印象的な固有名詞）",
  "overview": "世界全体の概観（3〜5文）。どんな空気・理（ことわり）の世界か。",
  "laws": ["この世界を貫く法則やテーマ（繰り返すテーマから。3〜5個、各1文）"],
  "powers": [{"name":"シンボルを神話化した存在・力の名","meaning":"それが世界で果たす役割（1〜2文）"}],
  "figures": [{"name":"登場する者の呼び名","role":"その者が担う役割（1文）"}],
  "places": [{"name":"場所の名","description":"その土地の姿（1〜2文）"}]
}`;

function buildUserPrompt(dreamerName: string, motifs: DreamMotifs, sampleTitles: string[]): string {
  const top = (list: MotifCount[], n: number) =>
    list.slice(0, n).map((m) => `${m.name}（${m.count}回）`).join('、') || '（なし）';
  return [
    `ドリーマー: ${dreamerName}（この人が見た ${motifs.dreamCount} 件の夢をもとに編む）`,
    `繰り返すシンボル: ${top(motifs.symbols, 10)}`,
    `繰り返すテーマ: ${top(motifs.themes, 10)}`,
    `繰り返す登場人物: ${top(motifs.characters, 8)}`,
    `繰り返す場所: ${top(motifs.settings, 8)}`,
    sampleTitles.length ? `夢のタイトル例: ${sampleTitles.slice(0, 12).join(' / ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function parseWorldbook(raw: string): Worldbook {
  let jsonText = raw.trim();
  const fenced = jsonText.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) jsonText = fenced[1];
  else {
    const start = jsonText.indexOf('{');
    const end = jsonText.lastIndexOf('}');
    if (start !== -1 && end !== -1 && end > start) jsonText = jsonText.slice(start, end + 1);
  }
  const obj = JSON.parse(jsonText) as Partial<Worldbook>;
  const strArr = (v: unknown): string[] =>
    Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean) : [];
  const pairArr = <K extends string>(v: unknown, a: K, b: K) =>
    Array.isArray(v)
      ? v
          .map((x) => {
            const o = (x ?? {}) as Record<string, unknown>;
            return { [a]: String(o[a] ?? '').trim(), [b]: String(o[b] ?? '').trim() };
          })
          .filter((o) => o[a])
      : [];
  return {
    worldName: (obj.worldName ?? '').trim() || '名もなき夢の世界',
    overview: (obj.overview ?? '').trim(),
    laws: strArr(obj.laws),
    powers: pairArr(obj.powers, 'name', 'meaning') as Worldbook['powers'],
    figures: pairArr(obj.figures, 'name', 'role') as Worldbook['figures'],
    places: pairArr(obj.places, 'name', 'description') as Worldbook['places'],
  };
}

/** 集計済みモチーフから、神話的ワールドブックをAIで生成する。 */
export async function generateWorldbook(
  dreamerName: string,
  motifs: DreamMotifs,
  sampleTitles: string[],
  userProvider?: string
): Promise<Worldbook> {
  const { provider, apiKey } = resolveProviderConfig(userProvider);
  if (!apiKey) {
    throw new Error(
      `${provider === 'anthropic' ? 'ANTHROPIC_API_KEY' : 'OPENROUTER_API_KEY'} is not configured`
    );
  }
  const model = WORLDBOOK_MODEL[provider];
  const userContent = buildUserPrompt(dreamerName, motifs, sampleTitles);

  if (provider === 'anthropic') {
    const client = new Anthropic({ apiKey });
    const res = await client.messages.create({
      model,
      max_tokens: 2500,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: userContent }],
    });
    const out = res.content
      .filter((b): b is Anthropic.TextBlock => b.type === 'text')
      .map((b) => b.text)
      .join('');
    return parseWorldbook(out);
  }

  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      max_tokens: 2500,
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
  return parseWorldbook(json.choices?.[0]?.message?.content ?? '');
}
