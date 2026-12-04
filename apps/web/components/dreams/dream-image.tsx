'use client';

import { useState, useEffect } from 'react';
import { Loader2, Sparkles, RefreshCw } from 'lucide-react';
import { DREAM_IMAGE_STYLES, DEFAULT_STYLE_KEY } from '@/lib/dream-image-styles';

interface DreamImageProps {
  dreamId: string;
  initialUrl: string | null;
}

const STYLE_LS_KEY = 'dream-analyzer:image-style';

export function DreamImage({ dreamId, initialUrl }: DreamImageProps) {
  const [url, setUrl] = useState<string | null>(initialUrl);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [style, setStyle] = useState<string>(DEFAULT_STYLE_KEY);

  // 前回選んだ画風を記憶
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STYLE_LS_KEY);
      if (saved) setStyle(saved);
    } catch {
      // localStorage 不可環境は既定のまま
    }
  }, []);

  const chooseStyle = (key: string) => {
    setStyle(key);
    try {
      localStorage.setItem(STYLE_LS_KEY, key);
    } catch {
      // 無視
    }
  };

  const generate = async () => {
    if (loading) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/dreams/${dreamId}/image`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ style }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || '画像の生成に失敗しました');
      setUrl(data.imageUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : '画像の生成に失敗しました');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="rounded-xl border border-border bg-card p-4 sm:p-6">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">夢のイメージ</h2>
        {url && !loading && (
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

      {/* 画風プリセット選択 */}
      {!loading && (
        <div className="mb-4">
          <p className="mb-1.5 text-xs text-muted-foreground">画風</p>
          <div className="flex flex-wrap gap-2">
            {DREAM_IMAGE_STYLES.map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={() => chooseStyle(s.key)}
                className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                  style === s.key
                    ? 'border-primary bg-primary/10 font-medium text-primary'
                    : 'border-border hover:bg-accent'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {url ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={url}
            alt="夢のイメージ画像"
            className={`w-full rounded-lg border border-border ${loading ? 'opacity-50' : ''}`}
          />
          {loading && (
            <p className="mt-3 flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              作り直しています…（30秒ほどかかることがあります）
            </p>
          )}
        </>
      ) : loading ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border py-12 text-center">
          <Loader2 className="mb-3 h-8 w-8 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">
            夢を絵にしています…（30秒ほどかかることがあります）
          </p>
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border py-10 text-center">
          <p className="mb-3 text-sm text-muted-foreground">
            この夢の情景を、AIが1枚のイメージ画像にします。
          </p>
          <button
            type="button"
            onClick={generate}
            className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            <Sparkles className="h-4 w-4" />
            夢を絵にする
          </button>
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
