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

interface SagaThread {
  dreamer: string;
  role: string;
  motifs: string;
}
interface FamilySaga {
  worldName: string;
  premise: string;
  threads: SagaThread[];
  convergence: string;
  openingScene: string;
}

function sagaToText(s: FamilySaga): string {
  const lines: string[] = [`# ${s.worldName}`, '', s.premise, ''];
  if (s.threads.length) {
    lines.push('## 登場する視点');
    for (const t of s.threads) lines.push(`- **${t.dreamer}** — ${t.role}（${t.motifs}）`);
    lines.push('');
  }
  if (s.convergence) lines.push('## 交わり', '', s.convergence, '');
  if (s.openingScene) lines.push('## 始まりの一場面', '', s.openingScene, '');
  return lines.join('\n').trim() + '\n';
}

export function FamilySagaClient({ dreamers }: { dreamers: DreamerOption[] }) {
  const { modelConfig } = useSettingsStore();
  const eligible = dreamers.filter((d) => d.analyzedDreams > 0);
  const [selected, setSelected] = useState<Set<string>>(new Set(eligible.map((d) => d.id)));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [saga, setSaga] = useState<FamilySaga | null>(null);
  const [copied, setCopied] = useState(false);

  const toggle = (id: string) => {
    setSaga(null);
    setError('');
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const generate = async () => {
    if (loading || selected.size < 2) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/family-saga', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dreamerIds: [...selected], provider: modelConfig.provider }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || '生成に失敗しました');
      setSaga(data.saga as FamilySaga);
    } catch (e) {
      setError(e instanceof Error ? e.message : '生成に失敗しました');
    } finally {
      setLoading(false);
    }
  };

  const copy = async () => {
    if (!saga) return;
    try {
      await navigator.clipboard.writeText(sagaToText(saga));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  if (eligible.length < 2) {
    return (
      <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
        物語世界を編むには、分析済みの夢がある「夢を見た人」が2人以上必要です。
        <br />
        「夢を見た人」を登録し、それぞれの夢を分析してください。
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-border bg-card p-4 sm:p-6">
        <label className="mb-2 block text-sm font-medium">誰の夢を束ねる？（2人以上）</label>
        <div className="flex flex-wrap gap-2">
          {dreamers.map((d) => {
            const disabled = d.analyzedDreams === 0;
            const on = selected.has(d.id);
            return (
              <button
                key={d.id}
                type="button"
                disabled={disabled}
                onClick={() => toggle(d.id)}
                className={`rounded-full px-4 py-2 text-sm transition-colors ${
                  disabled
                    ? 'cursor-not-allowed bg-secondary/50 text-muted-foreground opacity-60'
                    : on
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-secondary hover:bg-accent'
                }`}
              >
                {on && !disabled ? '✓ ' : ''}
                {d.name}
                <span className="ml-1.5 opacity-70">({d.analyzedDreams})</span>
              </button>
            );
          })}
        </div>

        <div className="mt-4 flex items-center gap-3">
          <button
            type="button"
            onClick={generate}
            disabled={loading || selected.size < 2}
            className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {saga ? '編み直す' : '物語世界を編む'}
          </button>
          {selected.size < 2 && (
            <span className="text-xs text-muted-foreground">2人以上を選んでください</span>
          )}
        </div>
      </div>

      {loading && (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-12 text-center">
          <Loader2 className="mb-3 h-7 w-7 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">みんなの夢を一つの物語に編んでいます…</p>
        </div>
      )}

      {error && (
        <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
          {error}
        </p>
      )}

      {saga && !loading && (
        <article className="space-y-6 rounded-xl border border-border bg-card p-4 sm:p-6">
          <header className="flex items-start justify-between gap-3 border-b border-border pb-4">
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">みんなの夢からの物語世界</p>
              <h2 className="text-2xl font-bold">{saga.worldName}</h2>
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

          {saga.premise && <p className="leading-relaxed">{saga.premise}</p>}

          {saga.threads.length > 0 && (
            <section>
              <h3 className="mb-2 text-lg font-semibold">🎭 登場する視点</h3>
              <div className="space-y-2">
                {saga.threads.map((t, i) => (
                  <div key={i} className="rounded-lg border border-border bg-background p-3">
                    <div className="font-medium">{t.dreamer}</div>
                    <div className="text-sm">{t.role}</div>
                    {t.motifs && <div className="mt-1 text-sm text-muted-foreground">{t.motifs}</div>}
                  </div>
                ))}
              </div>
            </section>
          )}

          {saga.convergence && (
            <section>
              <h3 className="mb-2 text-lg font-semibold">🔗 交わり</h3>
              <p className="leading-relaxed">{saga.convergence}</p>
            </section>
          )}

          {saga.openingScene && (
            <section>
              <h3 className="mb-2 text-lg font-semibold">📖 始まりの一場面</h3>
              <p className="whitespace-pre-wrap leading-loose">{saga.openingScene}</p>
            </section>
          )}
        </article>
      )}
    </div>
  );
}
