'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2, Sparkles, RefreshCw } from 'lucide-react';
import { useSettingsStore } from '@/store/settings-store';

interface MorningPrompt {
  kind: string;
  title: string;
  prompt: string;
}

interface Props {
  dreamId: string;
  dreamTitle: string;
  dreamDateKey: string; // YYYY-MM-DD（キャッシュキー用）
}

const cacheKey = (dreamId: string) => `dream-analyzer:morning-prompt:${dreamId}`;

export function MorningPromptCard({ dreamId, dreamTitle }: Props) {
  const { modelConfig } = useSettingsStore();
  const [prompt, setPrompt] = useState<MorningPrompt | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const generate = useCallback(
    async (force = false) => {
      setLoading(true);
      setError('');
      try {
        const res = await fetch('/api/morning-prompt', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dreamId, provider: modelConfig.provider }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || '生成に失敗しました');
        const p = data.prompt as MorningPrompt;
        setPrompt(p);
        try {
          localStorage.setItem(cacheKey(dreamId), JSON.stringify(p));
        } catch {
          // localStorage 不可は無視
        }
      } catch (e) {
        if (force) setError(e instanceof Error ? e.message : '生成に失敗しました');
      } finally {
        setLoading(false);
      }
    },
    [dreamId, modelConfig.provider]
  );

  // 同じ夢に対しては1度だけ自動生成。キャッシュがあればそれを使う。
  useEffect(() => {
    let cached: MorningPrompt | null = null;
    try {
      const raw = localStorage.getItem(cacheKey(dreamId));
      if (raw) cached = JSON.parse(raw) as MorningPrompt;
    } catch {
      // ignore
    }
    if (cached) {
      setPrompt(cached);
    } else {
      void generate(false);
    }
  }, [dreamId, generate]);

  return (
    <section
      className="relative overflow-hidden rounded-2xl border border-border p-5 sm:p-6"
      style={{
        background:
          'radial-gradient(90% 120% at 100% 0%, rgba(255,214,140,.18), transparent 55%),' +
          'linear-gradient(135deg, rgba(124,92,255,.10), rgba(57,183,201,.08))',
      }}
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-xl">🌅</span>
          <h2 className="text-lg font-bold">今朝のお題</h2>
        </div>
        <button
          type="button"
          onClick={() => generate(true)}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background/70 px-2.5 py-1.5 text-xs hover:bg-accent disabled:opacity-50"
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          別のお題
        </button>
      </div>

      <p className="mb-3 text-xs text-muted-foreground">
        前夜の夢「
        <Link href={`/dreams/${dreamId}`} className="underline underline-offset-2 hover:text-foreground">
          {dreamTitle}
        </Link>
        」から
      </p>

      {loading && !prompt && (
        <div className="flex items-center gap-2 py-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          今朝のお題を考えています…
        </div>
      )}

      {prompt && (
        <div>
          <div className="mb-1 flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-xs font-medium text-primary">
              <Sparkles className="h-3 w-3" />
              {prompt.kind}
            </span>
            <h3 className="text-base font-semibold">{prompt.title}</h3>
          </div>
          <p className="leading-relaxed">{prompt.prompt}</p>
        </div>
      )}

      {error && !prompt && (
        <p className="py-1 text-sm text-muted-foreground">お題を出せませんでした。「別のお題」でもう一度お試しください。</p>
      )}
    </section>
  );
}
