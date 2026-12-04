'use client';

import { useState } from 'react';
import { Loader2, Sparkles, Copy, Check, RefreshCw } from 'lucide-react';
import { useSettingsStore } from '@/store/settings-store';

interface DreamerOption {
  id: string;
  name: string;
  relationship?: string | null;
  analyzedDreams: number;
}

interface MotifCount {
  name: string;
  count: number;
}
interface DreamMotifs {
  dreamCount: number;
  symbols: MotifCount[];
  themes: MotifCount[];
  characters: MotifCount[];
  settings: MotifCount[];
}
interface Worldbook {
  worldName: string;
  overview: string;
  laws: string[];
  powers: { name: string; meaning: string }[];
  figures: { name: string; role: string }[];
  places: { name: string; description: string }[];
}

function worldbookToText(wb: Worldbook): string {
  const lines: string[] = [`# ${wb.worldName}`, '', wb.overview, ''];
  if (wb.laws.length) lines.push('## 世界の法則', '', ...wb.laws.map((l) => `- ${l}`), '');
  if (wb.powers.length)
    lines.push('## 存在と力', '', ...wb.powers.map((p) => `- **${p.name}** — ${p.meaning}`), '');
  if (wb.figures.length)
    lines.push('## 登場する者たち', '', ...wb.figures.map((f) => `- **${f.name}** — ${f.role}`), '');
  if (wb.places.length)
    lines.push('## 舞台', '', ...wb.places.map((p) => `- **${p.name}** — ${p.description}`), '');
  return lines.join('\n').trim() + '\n';
}

export function WorldbookClient({ dreamers }: { dreamers: DreamerOption[] }) {
  const { modelConfig } = useSettingsStore();
  const [selected, setSelected] = useState<string>(dreamers[0]?.id ?? '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [worldbook, setWorldbook] = useState<Worldbook | null>(null);
  const [motifs, setMotifs] = useState<DreamMotifs | null>(null);
  const [copied, setCopied] = useState(false);

  const current = dreamers.find((d) => d.id === selected);

  const generate = async () => {
    if (loading || !selected) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/worldbook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dreamerId: selected, provider: modelConfig.provider }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || '生成に失敗しました');
      setWorldbook(data.worldbook as Worldbook);
      setMotifs(data.motifs as DreamMotifs);
    } catch (e) {
      setError(e instanceof Error ? e.message : '生成に失敗しました');
    } finally {
      setLoading(false);
    }
  };

  const copy = async () => {
    if (!worldbook) return;
    try {
      await navigator.clipboard.writeText(worldbookToText(worldbook));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // クリップボード不可環境は無視
    }
  };

  if (dreamers.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
        まず「夢を見た人」を登録し、夢を分析してください。
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* ドリーマー選択 */}
      <div className="rounded-xl border border-border bg-card p-4 sm:p-6">
        <label className="mb-2 block text-sm font-medium">誰の夢世界を編む？</label>
        <div className="flex flex-wrap gap-2">
          {dreamers.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => {
                setSelected(d.id);
                setWorldbook(null);
                setMotifs(null);
                setError('');
              }}
              className={`rounded-full px-4 py-2 text-sm transition-colors ${
                selected === d.id
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-secondary hover:bg-accent'
              }`}
            >
              {d.name}
              <span className="ml-1.5 opacity-70">({d.analyzedDreams})</span>
            </button>
          ))}
        </div>

        <div className="mt-4 flex items-center gap-3">
          <button
            type="button"
            onClick={generate}
            disabled={loading || !current || current.analyzedDreams < 2}
            className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {worldbook ? '編み直す' : 'ワールドブックを編む'}
          </button>
          {current && current.analyzedDreams < 2 && (
            <span className="text-xs text-muted-foreground">分析済みの夢が2件以上必要です</span>
          )}
        </div>
      </div>

      {loading && (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-12 text-center">
          <Loader2 className="mb-3 h-7 w-7 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">夢の世界を編んでいます…</p>
        </div>
      )}

      {error && (
        <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
          {error}
        </p>
      )}

      {worldbook && !loading && (
        <article className="space-y-6 rounded-xl border border-border bg-card p-4 sm:p-6">
          <header className="flex items-start justify-between gap-3 border-b border-border pb-4">
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">{current?.name} の夢世界</p>
              <h2 className="text-2xl font-bold">{worldbook.worldName}</h2>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={copy}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-sm hover:bg-accent"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? 'コピー済み' : 'コピー'}
              </button>
              <button
                type="button"
                onClick={generate}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-sm hover:bg-accent"
              >
                <RefreshCw className="h-4 w-4" />
                編み直す
              </button>
            </div>
          </header>

          {worldbook.overview && (
            <p className="whitespace-pre-wrap leading-relaxed">{worldbook.overview}</p>
          )}

          {worldbook.laws.length > 0 && (
            <section>
              <h3 className="mb-2 text-lg font-semibold">⚖️ 世界の法則</h3>
              <ul className="space-y-1.5">
                {worldbook.laws.map((l, i) => (
                  <li key={i} className="flex gap-2 text-sm leading-relaxed">
                    <span className="text-primary">•</span>
                    <span>{l}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {worldbook.powers.length > 0 && (
            <section>
              <h3 className="mb-2 text-lg font-semibold">✨ 存在と力</h3>
              <div className="space-y-2">
                {worldbook.powers.map((p, i) => (
                  <div key={i} className="rounded-lg border border-border bg-background p-3">
                    <div className="font-medium">{p.name}</div>
                    <div className="text-sm text-muted-foreground">{p.meaning}</div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {worldbook.figures.length > 0 && (
            <section>
              <h3 className="mb-2 text-lg font-semibold">🎭 登場する者たち</h3>
              <div className="space-y-2">
                {worldbook.figures.map((f, i) => (
                  <div key={i} className="rounded-lg border border-border bg-background p-3">
                    <div className="font-medium">{f.name}</div>
                    <div className="text-sm text-muted-foreground">{f.role}</div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {worldbook.places.length > 0 && (
            <section>
              <h3 className="mb-2 text-lg font-semibold">🗺️ 舞台</h3>
              <div className="space-y-2">
                {worldbook.places.map((p, i) => (
                  <div key={i} className="rounded-lg border border-border bg-background p-3">
                    <div className="font-medium">{p.name}</div>
                    <div className="text-sm text-muted-foreground">{p.description}</div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {motifs && (
            <section className="border-t border-border pt-4">
              <h3 className="mb-2 text-sm font-semibold text-muted-foreground">
                素材にした繰り返しモチーフ（{motifs.dreamCount}件の夢から）
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {[...motifs.symbols, ...motifs.themes]
                  .filter((m) => m.count >= 2)
                  .slice(0, 24)
                  .map((m, i) => (
                    <span
                      key={i}
                      className="rounded-full bg-secondary px-2.5 py-1 text-xs text-secondary-foreground"
                    >
                      {m.name} ×{m.count}
                    </span>
                  ))}
              </div>
            </section>
          )}
        </article>
      )}
    </div>
  );
}
