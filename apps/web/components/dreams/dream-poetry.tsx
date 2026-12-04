'use client';

import { useState } from 'react';
import { Loader2, Feather, Copy, Check, RefreshCw } from 'lucide-react';
import { useSettingsStore } from '@/store/settings-store';

interface Poetry {
  poem: string;
  tanka: string;
  haiku: string;
}

const CARDS: { key: keyof Poetry; label: string; emoji: string }[] = [
  { key: 'haiku', label: '俳句', emoji: '🍃' },
  { key: 'tanka', label: '短歌', emoji: '🌙' },
  { key: 'poem', label: '詩', emoji: '📜' },
];

export function DreamPoetry({ dreamId }: { dreamId: string }) {
  const { modelConfig } = useSettingsStore();
  const [poetry, setPoetry] = useState<Poetry | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState<string | null>(null);

  const generate = async () => {
    if (loading) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/dreams/${dreamId}/poetry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: modelConfig.provider }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || '生成に失敗しました');
      setPoetry(data.poetry as Poetry);
    } catch (e) {
      setError(e instanceof Error ? e.message : '生成に失敗しました');
    } finally {
      setLoading(false);
    }
  };

  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((c) => (c === key ? null : c)), 1500);
    } catch {
      // クリップボードが使えない環境は無視
    }
  };

  return (
    <section className="rounded-xl border border-border bg-card p-4 sm:p-6">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">詩歌にする</h2>
        {poetry && !loading && (
          <button
            type="button"
            onClick={generate}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-sm hover:bg-accent"
          >
            <RefreshCw className="h-4 w-4" />
            詠み直す
          </button>
        )}
      </div>

      {!poetry && !loading && (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border py-8 text-center">
          <p className="mb-3 text-sm text-muted-foreground">
            この夢を、俳句・短歌・自由詩に詠みます。
          </p>
          <button
            type="button"
            onClick={generate}
            className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            <Feather className="h-4 w-4" />
            詩歌にする
          </button>
        </div>
      )}

      {loading && (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border py-10 text-center">
          <Loader2 className="mb-3 h-7 w-7 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">言葉を選んでいます…</p>
        </div>
      )}

      {poetry && !loading && (
        <div className="space-y-3">
          {CARDS.map((c) => {
            const text = poetry[c.key];
            if (!text) return null;
            return (
              <div key={c.key} className="rounded-lg border border-border bg-background p-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">
                    {c.emoji} {c.label}
                  </h3>
                  <button
                    type="button"
                    onClick={() => copy(c.key, text)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border px-2 py-1 text-xs text-muted-foreground hover:bg-accent"
                  >
                    {copied === c.key ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied === c.key ? 'コピー済み' : 'コピー'}
                  </button>
                </div>
                <p className="whitespace-pre-wrap text-center text-base leading-loose tracking-wide">
                  {text}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {error && (
        <p className="mt-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
          {error}
        </p>
      )}
    </section>
  );
}
