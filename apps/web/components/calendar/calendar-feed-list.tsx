'use client';

import { useEffect, useState } from 'react';
import { Copy, Check, CalendarPlus, Eye, EyeOff } from 'lucide-react';

interface Feed {
  label: string;
  dreamerId: string | null;
  count: number;
}

function buildUrl(origin: string, token: string, dreamerId: string | null): string {
  const q = new URLSearchParams({ t: token });
  if (dreamerId) q.set('d', dreamerId);
  return `${origin}/api/calendar/dreams.ics?${q.toString()}`;
}

export function CalendarFeedList({ token, feeds }: { token: string; feeds: Feed[] }) {
  const [origin, setOrigin] = useState('');
  const [copied, setCopied] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<string | null>(null);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const copy = async (key: string, text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((c) => (c === key ? null : c)), 1500);
    } catch {
      // ignore
    }
  };

  return (
    <section className="rounded-xl border border-border bg-card p-4 sm:p-6">
      <div className="mb-2 flex items-center gap-2">
        <CalendarPlus className="h-5 w-5 text-primary" />
        <h2 className="text-lg font-bold">カレンダーに購読（書き出しのみ）</h2>
      </div>
      <p className="mb-4 text-sm text-muted-foreground">
        夢の記録を Google カレンダーや Obsidian などに「購読」できます。これは<strong>書き出し専用</strong>で、
        アプリがあなたのカレンダーの予定を読むことはありません。URL には秘密のトークンが含まれるので、むやみに共有しないでください。
      </p>

      <div className="space-y-2">
        {feeds.map((f) => {
          const key = f.dreamerId ?? '__all__';
          const url = origin ? buildUrl(origin, token, f.dreamerId) : '';
          const isRevealed = revealed === key;
          return (
            <div key={key} className="rounded-lg border border-border bg-background p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 text-sm font-semibold">
                  {f.dreamerId ? `${f.label} の夢` : 'すべての夢'}
                  <span className="ml-1.5 text-xs font-normal text-muted-foreground">({f.count}件)</span>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => copy(key, url)}
                    disabled={!url}
                    className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs hover:bg-accent disabled:opacity-50"
                  >
                    {copied === key ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied === key ? 'コピー済み' : 'URLをコピー'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRevealed((r) => (r === key ? null : key))}
                    className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent"
                    aria-label={isRevealed ? 'URLを隠す' : 'URLを表示'}
                  >
                    {isRevealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>
              {isRevealed && (
                <code className="mt-2 block w-full overflow-x-auto whitespace-nowrap rounded bg-secondary/60 px-2 py-1.5 font-mono text-[11px] text-muted-foreground">
                  {url}
                </code>
              )}
            </div>
          );
        })}
      </div>

      <details className="mt-4 text-sm">
        <summary className="cursor-pointer font-medium">使い方（Google カレンダー / Obsidian）</summary>
        <div className="mt-2 space-y-3 text-muted-foreground">
          <div>
            <p className="font-medium text-foreground">Google カレンダー（PC）</p>
            <ol className="ml-4 list-decimal space-y-0.5">
              <li>左の「他のカレンダー」＋ →「URL で追加」</li>
              <li>「URLをコピー」した URL を貼り付けて「カレンダーを追加」</li>
              <li>追加後、そのカレンダーの色を好きに変更（人ごとに分けると色分けできます）</li>
            </ol>
            <p className="mt-1 text-xs">
              ※ Google の購読更新は数時間おきです（即時反映ではありません）。
            </p>
          </div>
          <div>
            <p className="font-medium text-foreground">Obsidian</p>
            <p>Full Calendar などの ICS 購読に対応したプラグインで、同じ URL を登録できます。</p>
          </div>
        </div>
      </details>
    </section>
  );
}
