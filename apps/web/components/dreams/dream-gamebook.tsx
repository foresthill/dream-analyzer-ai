'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, Gamepad2, RefreshCw, RotateCcw, ChevronLeft } from 'lucide-react';
import { useSettingsStore } from '@/store/settings-store';

interface Choice {
  label: string;
  to: string;
}
interface GNode {
  id: string;
  text: string;
  choices: Choice[];
  ending?: string | null;
}
interface Gamebook {
  title: string;
  intro: string;
  startId: string;
  nodes: GNode[];
}

const cacheKey = (dreamId: string) => `dream-analyzer:gamebook:${dreamId}`;

export function DreamGamebook({ dreamId }: { dreamId: string }) {
  const { modelConfig } = useSettingsStore();
  const [gamebook, setGamebook] = useState<Gamebook | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [path, setPath] = useState<string[]>([]); // 訪れたノードid（末尾が現在地）

  // 初回マウント時にキャッシュがあれば復元
  useEffect(() => {
    try {
      const raw = localStorage.getItem(cacheKey(dreamId));
      if (raw) {
        const gb = JSON.parse(raw) as Gamebook;
        setGamebook(gb);
        setPath([gb.startId]);
      }
    } catch {
      // ignore
    }
  }, [dreamId]);

  const nodeMap = useMemo(() => {
    const m = new Map<string, GNode>();
    if (gamebook) for (const n of gamebook.nodes) m.set(n.id, n);
    return m;
  }, [gamebook]);

  const generate = useCallback(async () => {
    if (loading) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/dreams/${dreamId}/gamebook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: modelConfig.provider }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || '生成に失敗しました');
      const gb = data.gamebook as Gamebook;
      setGamebook(gb);
      setPath([gb.startId]);
      try {
        localStorage.setItem(cacheKey(dreamId), JSON.stringify(gb));
      } catch {
        // ignore
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '生成に失敗しました');
    } finally {
      setLoading(false);
    }
  }, [dreamId, loading, modelConfig.provider]);

  const current = path.length ? nodeMap.get(path[path.length - 1]) : null;

  const choose = (to: string) => setPath((p) => [...p, to]);
  const back = () => setPath((p) => (p.length > 1 ? p.slice(0, -1) : p));
  const restart = () => gamebook && setPath([gamebook.startId]);

  return (
    <section className="rounded-xl border border-border bg-card p-4 sm:p-6">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">夢を遊ぶ（選択肢ノベル）</h2>
        {gamebook && !loading && (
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

      {!gamebook && !loading && (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border py-8 text-center">
          <p className="mb-3 text-sm text-muted-foreground">
            この夢を、選択肢で分岐する短いノベルゲームにして遊べます。
          </p>
          <button
            type="button"
            onClick={generate}
            className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            <Gamepad2 className="h-4 w-4" />
            ゲームブックを作る
          </button>
        </div>
      )}

      {loading && (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border py-10 text-center">
          <Loader2 className="mb-3 h-7 w-7 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">物語を組み立てています…</p>
        </div>
      )}

      {error && !gamebook && (
        <p className="mt-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
          {error}
        </p>
      )}

      {gamebook && current && !loading && (
        <div>
          {/* タイトル・導入（開始地点のみ） */}
          {path.length === 1 && (
            <div className="mb-4">
              <h3 className="text-xl font-bold">{gamebook.title}</h3>
              {gamebook.intro && (
                <p className="mt-1 text-sm text-muted-foreground">{gamebook.intro}</p>
              )}
            </div>
          )}

          {/* 操作バー */}
          <div className="mb-3 flex items-center gap-2 text-xs text-muted-foreground">
            <button
              type="button"
              onClick={back}
              disabled={path.length <= 1}
              className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 hover:bg-accent disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              戻る
            </button>
            <button
              type="button"
              onClick={restart}
              className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 hover:bg-accent"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              最初から
            </button>
            <span className="ml-auto">第 {path.length} 場面</span>
          </div>

          {/* 本文 */}
          <div
            className="rounded-lg border border-border bg-background p-4 sm:p-5"
            style={{
              background:
                'linear-gradient(160deg, rgba(124,92,255,.05), rgba(57,183,201,.04))',
            }}
          >
            <p className="whitespace-pre-wrap leading-loose">{current.text}</p>

            {current.choices.length > 0 ? (
              <div className="mt-4 space-y-2">
                {current.choices.map((c, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => choose(c.to)}
                    className="block w-full rounded-lg border border-border bg-card px-4 py-3 text-left text-sm transition-colors hover:border-primary hover:bg-accent"
                  >
                    ▸ {c.label}
                  </button>
                ))}
              </div>
            ) : (
              <div className="mt-4 rounded-lg border border-primary/30 bg-primary/5 p-3 text-center">
                <p className="text-xs text-muted-foreground">― 結末 ―</p>
                <p className="text-base font-semibold">{current.ending || '夢のおわり'}</p>
                <button
                  type="button"
                  onClick={restart}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
                >
                  <RotateCcw className="h-4 w-4" />
                  もう一度あそぶ
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
