import Anthropic from '@anthropic-ai/sdk';
import { resolveProviderConfig } from './analyze-shared';
import { aiErrorFromResponse } from './ai-errors';
import { aggregateMotifs, type DreamMotifs, type MotifCount } from './worldbook';

// 物語世界を編む作業。質がほしいので賢めのモデルを使う（頻度は低い）。
const SAGA_MODEL: Record<'anthropic' | 'openrouter', string> = {
  anthropic: 'claude-sonnet-5',
  openrouter: 'anthropic/claude-sonnet-4.5',
};

export interface DreamerBundle {
  name: string;
  relationship?: string | null;
  dreams: {
    title: string;
    content: string;
    setting?: string | null;
    characters?: string[];
    analyses?: { symbols: unknown; themes?: string[] }[];
  }[];
}

export interface SagaThread {
  dreamer: string;
  role: string; // この物語世界での役割・視点
  motifs: string; // その人の夢が持ち込むモチーフ
}

export interface FamilySaga {
  worldName: string;
  premise: string;
  threads: SagaThread[];
  convergence: string; // それぞれの夢がどう交わり一つの物語になるか
  openingScene: string; // 始まりの一場面（短い散文）
}

const SYSTEM_PROMPT = `あなたは、一つの家（アカウント）の複数の人が見た夢を束ねて、ひとつながりの「物語世界」を編む物語作家です。
それぞれの人の夢を別々の分析にするのではなく、互いに響き合う一つの saga（群像の物語）として織り上げてください。

ルール:
- これは心理分析でも占いでもありません。各人の夢を、同じ世界の別々の視点・登場人物・土地として扱います。
- 各人の夢が持ち込むモチーフ（シンボル/テーマ/場所）を必ず活かし、無理のない形でつなげること。
- 誰かの夢を他の人の分析に流用しているのではなく、持ち主が意図して一つの物語に編んでいる、という立場で書く。
- 日本語。説明や前置きは書かず、JSONのみを出力します。

出力は必ず次の形のJSONのみ:
{
  "worldName": "物語世界の名前（印象的な固有名詞）",
  "premise": "この物語世界の前提（3〜5文）。どんな世界で、何が起きているのか。",
  "threads": [{"dreamer":"その人の名前","role":"この世界での役割・視点（1文）","motifs":"その人の夢が持ち込むモチーフ（1〜2文）"}],
  "convergence": "それぞれの夢・登場人物がどう交わり、ひとつの物語になっていくか（3〜5文）",
  "openingScene": "物語の始まりの一場面（短い散文。4〜8文）"
}`;

function topMotifs(m: DreamMotifs): string {
  const top = (list: MotifCount[], n: number) =>
    list.slice(0, n).map((x) => x.name).join('、') || '（なし）';
  return [
    `シンボル: ${top(m.symbols, 8)}`,
    `テーマ: ${top(m.themes, 8)}`,
    `登場人物: ${top(m.characters, 6)}`,
    `場所: ${top(m.settings, 6)}`,
  ].join(' / ');
}

function buildUserPrompt(bundles: DreamerBundle[]): string {
  const lines: string[] = ['次の家族（同じアカウント内）の人たちの夢を、一つの物語世界に編んでください。', ''];
  for (const b of bundles) {
    const motifs = aggregateMotifs(b.dreams);
    const rel = b.relationship ? `（${b.relationship}）` : '';
    lines.push(`■ ${b.name}${rel} — 夢 ${b.dreams.length} 件`);
    lines.push(`  繰り返すモチーフ: ${topMotifs(motifs)}`);
    const titles = b.dreams.slice(0, 8).map((d) => d.title).join(' / ');
    if (titles) lines.push(`  夢のタイトル例: ${titles}`);
    lines.push('');
  }
  return lines.join('\n').trim();
}

function parseSaga(raw: string): FamilySaga {
  let jsonText = raw.trim();
  const fenced = jsonText.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) jsonText = fenced[1];
  else {
    const start = jsonText.indexOf('{');
    const end = jsonText.lastIndexOf('}');
    if (start !== -1 && end !== -1 && end > start) jsonText = jsonText.slice(start, end + 1);
  }
  const obj = JSON.parse(jsonText) as Partial<FamilySaga>;
  const threads = Array.isArray(obj.threads)
    ? obj.threads
        .map((t) => {
          const o = (t ?? {}) as unknown as Record<string, unknown>;
          return {
            dreamer: String(o.dreamer ?? '').trim(),
            role: String(o.role ?? '').trim(),
            motifs: String(o.motifs ?? '').trim(),
          };
        })
        .filter((t) => t.dreamer)
    : [];
  return {
    worldName: (obj.worldName ?? '').trim() || '名もなき物語世界',
    premise: (obj.premise ?? '').trim(),
    threads,
    convergence: (obj.convergence ?? '').trim(),
    openingScene: (obj.openingScene ?? '').trim(),
  };
}

/** 複数ドリーマーの夢束から、一つの物語世界をAIで編む。 */
export async function generateFamilySaga(
  bundles: DreamerBundle[],
  userProvider?: string
): Promise<FamilySaga> {
  const { provider, apiKey } = resolveProviderConfig(userProvider);
  if (!apiKey) {
    throw new Error(
      `${provider === 'anthropic' ? 'ANTHROPIC_API_KEY' : 'OPENROUTER_API_KEY'} is not configured`
    );
  }
  const model = SAGA_MODEL[provider];
  const userContent = buildUserPrompt(bundles);

  if (provider === 'anthropic') {
    const client = new Anthropic({ apiKey });
    const res = await client.messages.create({
      model,
      max_tokens: 3000,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: userContent }],
    });
    const out = res.content
      .filter((b): b is Anthropic.TextBlock => b.type === 'text')
      .map((b) => b.text)
      .join('');
    return parseSaga(out);
  }

  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      max_tokens: 3000,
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
  return parseSaga(json.choices?.[0]?.message?.content ?? '');
}
