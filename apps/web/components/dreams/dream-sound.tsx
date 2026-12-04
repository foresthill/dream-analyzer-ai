'use client';

import { useEffect, useState } from 'react';
import { Loader2, Music, RefreshCw } from 'lucide-react';

interface Props {
  dreamId: string;
}

interface StoredSound {
  url: string;
  prompt?: string;
}

const cacheKey = (dreamId: string) => `dream-analyzer:sound:${dreamId}`;

export function DreamSound({ dreamId }: Props) {
  const [sound, setSound] = useState<StoredSound | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    try {
      const raw = localStorage.getItem(cacheKey(dreamId));
      if (raw) setSound(JSON.parse(raw) as StoredSound);
    } catch {
      // ignore
    }
  }, [dreamId]);

  const generate = async () => {
    if (loading) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/dreams/${dreamId}/sound`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || '生成に失敗しました');
      const s: StoredSound = { url: data.url, prompt: data.prompt };
      setSound(s);
      try {
        localStorage.setItem(cacheKey(dreamId), JSON.stringify(s));
      } catch {
        // ignore
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '生成に失敗しました');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="rounded-xl border border-border bg-card p-4 sm:p-6">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">夢の環境音</h2>
        {sound && !loading && (
          <button
            type="button"
            onClick={generate}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-sm hover:bg-accent"
          >
            <RefreshCw className="h-4 w-4" />
            作り直す
          </button>
        )}
      </div>

      {!sound && !loading && (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border py-8 text-center">
          <p className="mb-3 text-sm text-muted-foreground">
            この夢の雰囲気を、短いアンビエント（環境音）にします。作業用BGMや瞑想に。
          </p>
          <button
            type="button"
            onClick={generate}
            className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            <Music className="h-4 w-4" />
            環境音を作る
          </button>
        </div>
      )}

      {loading && (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border py-10 text-center">
          <Loader2 className="mb-3 h-7 w-7 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">音を生成しています…（少し時間がかかります）</p>
        </div>
      )}

      {sound && !loading && (
        <div className="space-y-2">
          {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
          <audio controls src={sound.url} className="w-full" preload="none" />
          {sound.prompt && (
            <details className="text-xs text-muted-foreground">
              <summary className="cursor-pointer">生成に使った雰囲気</summary>
              <p className="mt-1 whitespace-pre-wrap">{sound.prompt}</p>
            </details>
          )}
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
