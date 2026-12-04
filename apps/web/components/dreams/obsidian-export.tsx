'use client';

import { useState } from 'react';
import { Copy, Check, Download } from 'lucide-react';

interface ObsidianExportProps {
  markdown: string;
  filename: string;
}

export function ObsidianExport({ markdown, filename }: ObsidianExportProps) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // クリップボード不可環境は無視
    }
  };

  const download = () => {
    try {
      const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      // 失敗時は無視
    }
  };

  return (
    <section className="rounded-xl border border-border bg-card p-4 sm:p-6">
      <h2 className="mb-1 text-lg font-bold">Obsidian へエクスポート</h2>
      <p className="mb-3 text-sm text-muted-foreground">
        この夢と分析を Markdown で書き出します。シンボルやテーマは <code className="rounded bg-secondary px-1">[[リンク]]</code>
        になり、Vault に入れると知識グラフにつながります。
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={copy}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-2 text-sm hover:bg-accent"
        >
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          {copied ? 'コピーしました' : 'Markdownをコピー'}
        </button>
        <button
          type="button"
          onClick={download}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-2 text-sm hover:bg-accent"
        >
          <Download className="h-4 w-4" />
          .md をダウンロード
        </button>
      </div>
    </section>
  );
}
