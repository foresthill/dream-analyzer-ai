import { getMoodLabel } from '@dream-analyzer/dream-core';
import type { DreamMood } from '@dream-analyzer/shared-types';

interface AnalysisForMd {
  psychologicalInterpretation: string;
  symbols: unknown;
  themes: string[];
  underlyingMeanings: string[];
  insights: string[];
  provider?: string;
  model?: string;
}

interface DreamForMd {
  title: string;
  content: string;
  date: Date;
  mood: string;
  setting?: string | null;
  characters?: string[];
  emotions?: string[];
}

function jstDate(d: Date): string {
  const jst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  return jst.toISOString().split('T')[0];
}

/** Obsidian で使いやすいファイル名（禁則文字を除去） */
export function dreamMarkdownFilename(dream: { title: string; date: Date }): string {
  const base = `${jstDate(dream.date)} ${dream.title}`.replace(/[\\/:*?"<>|#^[\]]/g, ' ').trim();
  return `${base || 'dream'}.md`;
}

/**
 * 夢（＋最新の分析）を Obsidian 向け Markdown に変換する。
 * frontmatter 付き。シンボル/テーマは [[wikilink]] 化して知識グラフに編み込む。
 */
export function dreamToMarkdown(dream: DreamForMd, analysis?: AnalysisForMd | null): string {
  const mood = dream.mood?.toLowerCase();
  const moodLabel = mood && mood !== 'neutral' ? getMoodLabel(mood as DreamMood) : '';

  const symbols = (analysis?.symbols as Array<{ symbol: string; interpretation?: string }> | undefined) ?? [];
  const themes = analysis?.themes ?? [];

  // --- frontmatter ---
  const fm: string[] = ['---', `title: ${JSON.stringify(dream.title)}`, `date: ${jstDate(dream.date)}`];
  if (moodLabel) fm.push(`mood: ${moodLabel}`);
  const tags = ['夢', ...themes.map((t) => t.replace(/\s+/g, ''))];
  fm.push(`tags: [${tags.join(', ')}]`);
  if (analysis?.model) fm.push(`model: ${analysis.provider === 'openrouter' ? 'OpenRouter/' : ''}${analysis.model}`);
  fm.push('source: dream-analyzer');
  fm.push('---', '');

  const body: string[] = [`# ${dream.title}`, ''];

  body.push('## 夢の内容', '', dream.content.trim(), '');

  const meta: string[] = [];
  if (dream.setting) meta.push(`- 場所: ${dream.setting}`);
  if (dream.characters?.length) meta.push(`- 登場人物: ${dream.characters.join(', ')}`);
  if (dream.emotions?.length) meta.push(`- 感じた感情: ${dream.emotions.join(', ')}`);
  if (meta.length) body.push(...meta, '');

  if (analysis) {
    if (analysis.psychologicalInterpretation?.trim()) {
      body.push('## 心理学的解釈', '', analysis.psychologicalInterpretation.trim(), '');
    }
    if (symbols.length) {
      body.push('## シンボル', '');
      for (const s of symbols) {
        if (!s?.symbol) continue;
        body.push(`- [[${s.symbol}]]${s.interpretation ? ` — ${s.interpretation}` : ''}`);
      }
      body.push('');
    }
    if (themes.length) {
      body.push('## テーマ', '', themes.map((t) => `[[${t}]]`).join(' / '), '');
    }
    if (analysis.underlyingMeanings?.length) {
      body.push('## 潜在的な意味', '', ...analysis.underlyingMeanings.map((m) => `- ${m}`), '');
    }
    if (analysis.insights?.length) {
      body.push('## 洞察・アドバイス', '', ...analysis.insights.map((m) => `- ${m}`), '');
    }
  }

  return fm.join('\n') + body.join('\n').trimEnd() + '\n';
}
