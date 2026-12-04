'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { AVAILABLE_MODELS, useSettingsStore, type AIProvider } from '@/store/settings-store';
import { AnalysisLoading } from '@/components/analysis/analysis-loading';
import { streamAnalysis } from '@/lib/analyze-stream-client';
import { useAvailableModels } from '@/lib/use-available-models';
import { useAnalysisPref } from '@/store/analysis-pref-store';
import { Markdown } from '@/components/ui/markdown';

interface Analysis {
  id: string;
  provider: string;
  model: string;
  analyzedAt: Date;
}

interface AnalyzeButtonProps {
  dreamId: string;
  existingAnalyses: Analysis[];
}

export function AnalyzeButton({ dreamId, existingAnalyses }: AnalyzeButtonProps) {
  const router = useRouter();
  const { modelConfig } = useSettingsStore();
  const { models } = useAvailableModels();
  const analysisDetail = useAnalysisPref((s) => s.detail);
  const [selectedProvider, setSelectedProvider] = useState<AIProvider>('anthropic');
  const [selectedModel, setSelectedModel] = useState<string>(AVAILABLE_MODELS.anthropic[0].value);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [streamText, setStreamText] = useState('');
  const [isInitialized, setIsInitialized] = useState(false);

  // 設定ストアからデフォルト値を初期化（ハイドレーション対策）
  useEffect(() => {
    if (!isInitialized) {
      setSelectedProvider(modelConfig.provider);
      setSelectedModel(modelConfig.model);
      setIsInitialized(true);
    }
  }, [modelConfig, isInitialized]);

  // Check if current model combination already exists
  const alreadyAnalyzed = existingAnalyses.some(
    (a) => a.provider === selectedProvider && a.model === selectedModel
  );

  const handleProviderChange = (provider: AIProvider) => {
    setSelectedProvider(provider);
    setSelectedModel(models[provider][0]?.value ?? '');
  };

  const handleAnalyze = async () => {
    if (alreadyAnalyzed) {
      if (!confirm('このモデルで既に分析済みです。再分析しますか？')) {
        return;
      }
    }

    setIsAnalyzing(true);
    setError(null);
    setNotice(null);
    setStreamText('');

    try {
      const { ok, error: streamErr, partial } = await streamAnalysis(
        { dreamId, provider: selectedProvider, model: selectedModel, detail: analysisDetail },
        (text) => setStreamText(text)
      );
      if (!ok) {
        throw new Error(streamErr || '分析に失敗しました（原因不明）');
      }
      if (partial) {
        setNotice('時間制限のため、簡易版（本文中心）で保存しました。全項目が必要なら、速いモデルで再分析してください。');
      }
      // 保存済みの構造化分析を表示するためにページを更新
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : '分析に失敗しました（原因不明）');
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Existing analyses */}
      {existingAnalyses.length > 0 && (
        <div>
          <h3 className="mb-2 text-sm font-medium">既存の分析:</h3>
          <div className="space-y-2">
            {existingAnalyses.map((analysis) => (
              <div
                key={analysis.id}
                className="flex items-center justify-between rounded-lg border border-border bg-secondary/50 px-4 py-2 text-sm"
              >
                <div className="font-mono">
                  {analysis.provider === 'openrouter' ? 'OpenRouter / ' : ''}
                  {analysis.model}
                </div>
                <div className="text-xs text-muted-foreground">
                  {new Date(analysis.analyzedAt).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Model selection */}
      <div className="rounded-lg border border-border bg-background p-4">
        <h3 className="mb-3 text-sm font-medium">分析に使用するモデルを選択:</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="provider" className="mb-1 block text-xs font-medium text-muted-foreground">
              プロバイダー
            </label>
            <select
              id="provider"
              value={selectedProvider}
              onChange={(e) => handleProviderChange(e.target.value as AIProvider)}
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
            >
              <option value="anthropic">Anthropic (Claude)</option>
              <option value="openrouter">OpenRouter</option>
            </select>
          </div>
          <div>
            <label htmlFor="model" className="mb-1 block text-xs font-medium text-muted-foreground">
              モデル
            </label>
            <select
              id="model"
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
            >
              {(() => {
                const list = models[selectedProvider];
                const hasCurrent = list.some((m) => m.value === selectedModel);
                const options = hasCurrent || !selectedModel
                  ? list
                  : [...list, { value: selectedModel, label: `${selectedModel}（現在の設定）` }];
                return options.map((model) => (
                  <option key={model.value} value={model.value}>
                    {model.label}
                  </option>
                ));
              })()}
            </select>
          </div>
        </div>
      </div>

      {/* Analyze button */}
      <div>
        <button
          onClick={handleAnalyze}
          disabled={isAnalyzing}
          className={`w-full rounded-lg px-6 py-3 font-semibold transition-colors ${
            isAnalyzing
              ? 'cursor-not-allowed bg-gray-300 text-gray-500'
              : alreadyAnalyzed
              ? 'bg-yellow-500 text-white hover:bg-yellow-600'
              : 'bg-primary text-primary-foreground hover:bg-primary/90'
          }`}
        >
          {isAnalyzing ? (
            <span className="flex items-center justify-center gap-2">
              <svg
                className="h-5 w-5 animate-spin"
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
              >
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                ></circle>
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                ></path>
              </svg>
              分析中...
            </span>
          ) : alreadyAnalyzed ? (
            '再分析する'
          ) : existingAnalyses.length > 0 ? (
            '別モデルで分析'
          ) : (
            '夢を分析する'
          )}
        </button>
      </div>

      {error && (
        <div className="whitespace-pre-line rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-600">
          <strong>エラー:</strong> {error}
        </div>
      )}

      {notice && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-700">
          {notice}
        </div>
      )}

      {isAnalyzing && (
        streamText ? (
          <div className="rounded-lg border border-border bg-background p-4">
            <div className="mb-2 text-xs font-medium text-muted-foreground">分析中（リアルタイム表示）…</div>
            <Markdown>{streamText}</Markdown>
            <span className="mt-1 inline-block h-4 w-1.5 animate-pulse bg-primary align-text-bottom" />
          </div>
        ) : (
          <AnalysisLoading />
        )
      )}
    </div>
  );
}
