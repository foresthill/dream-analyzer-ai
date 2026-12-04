'use client';

import { useState } from 'react';
import { Loader2, Sparkles, Copy, Check, RefreshCw } from 'lucide-react';
import { useSettingsStore } from '@/store/settings-store';

interface Seeds {
  novel: string;
  music: string;
  game: string;
  visual: string;
}

const CARDS: { key: keyof Seeds; label: string; emoji: string; note?: string }[] = [
  { key: 'novel', label: '小説・物語のタネ', emoji: '📖' },
  { key: 'music', label: '曲のタネ', emoji: '🎵', note: 'キー/コード進行・リフレイン・Suno用プロンプト入り（ギターや鼻歌の種に）' },
  { key: 'game', label: 'ゲームのタネ', emoji: '🎮' },
  { key: 'visual', label: 'ビジュアルのタネ', emoji: '🎨' },
];

export function CreativeSeeds({ dreamId }: { dreamId: string }) {
  const { modelConfig } = useSettingsStore();
  const [seeds, setSeeds] = useState<Seeds | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState<string | null>(null);

  const generate = async () => {
    if (loading) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/dreams/${dreamId}/creative-seeds`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: modelConfig.provider }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || '生成に失敗しました');
      setSeeds(data.seeds as Seeds);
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
      // クリップボードが使えない環境は無視（テキストは選択してコピー可能）
    }
  };

  return (
    <section className="rounded-xl border border-border bg-card p-4 sm:p-6">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">創作のタネ</h2>
        {seeds && !loading && (
          <button
            type="button"
            onClick={generate}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-sm hover:bg-accent"
          >
            <RefreshCw className="h-4 w-4" />
            出し直す
          </button>
        )}
      </div>

      {!seeds && !loading && (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border py-8 text-center">
          <p className="mb-3 text-sm text-muted-foreground">
            この夢を、小説・曲・ゲーム・絵の「創作のタネ」に変換します。
          </p>
          <button
            type="button"
            onClick={generate}
            className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            <Sparkles className="h-4 w-4" />
            創作のタネを出す
          </button>
        </div>
      )}

      {loading && (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border py-10 text-center">
          <Loader2 className="mb-3 h-7 w-7 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">アイデアを広げています…</p>
        </div>
      )}

      {seeds && !loading && (
        <div className="space-y-3">
          {CARDS.map((c) => {
            const text = seeds[c.key];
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
                {c.note && <p className="mb-1.5 text-xs text-primary">{c.note}</p>}
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">{text}</p>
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
