'use client';

import { SymbolTag } from './symbol-tag';
import { TextToSpeechButton } from '@/components/voice/text-to-speech-button';
import { Markdown } from '@/components/ui/markdown';

interface AnalysisResultProps {
  analysis: {
    psychologicalInterpretation: string;
    symbols: unknown;
    themes: string[];
    emotionalAnalysis: unknown;
    underlyingMeanings: string[];
    insights: string[];
    analyzedAt: Date;
    provider?: string;
    model?: string;
  };
}

export function AnalysisResult({ analysis }: AnalysisResultProps) {
  const symbols = analysis.symbols as Array<{
    symbol: string;
    category: string;
    interpretation: string;
  }>;

  const emotionalAnalysis = analysis.emotionalAnalysis as {
    primary: string;
    secondary: string[];
    intensity: number;
  };

  // 全体を読み上げ用のテキストを生成
  const fullText = `
    心理学的解釈。${analysis.psychologicalInterpretation}。
    シンボル分析。${symbols.map(s => `${s.symbol}は${s.interpretation}`).join('。')}。
    テーマ。${analysis.themes.join('、')}。
    感情分析。主要な感情は${emotionalAnalysis.primary}です。${emotionalAnalysis.secondary.length > 0 ? `副次的な感情は${emotionalAnalysis.secondary.join('、')}です。` : ''}
    潜在的な意味。${analysis.underlyingMeanings.join('。')}。
    洞察とアドバイス。${analysis.insights.join('。')}。
  `.replace(/\s+/g, ' ').trim();

  return (
    <div className="space-y-8">
      {/* 全体読み上げ（軽い操作行。カードで囲わない） */}
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-muted-foreground">解析結果を音声で聴く</span>
        <TextToSpeechButton text={fullText} size="md" showLabel={true} />
      </div>

      {/* 心理学的解釈（主役。記事としてMarkdown描画） */}
      <section>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold">心理学的解釈</h2>
          <TextToSpeechButton
            text={analysis.psychologicalInterpretation}
            size="sm"
            showLabel={false}
          />
        </div>
        <Markdown>{analysis.psychologicalInterpretation}</Markdown>
      </section>

      {/* シンボル分析 */}
      {symbols.length > 0 && (
        <section className="border-t border-border pt-6">
          <h2 className="mb-3 text-lg font-bold">シンボル分析</h2>
          <div className="space-y-4">
            {symbols.map((symbol, index) => (
              <div key={index}>
                <SymbolTag symbol={symbol.symbol} category={symbol.category} />
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  {symbol.interpretation}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* テーマ */}
      {analysis.themes.length > 0 && (
        <section className="border-t border-border pt-6">
          <h2 className="mb-3 text-lg font-bold">テーマ</h2>
          <div className="flex flex-wrap gap-2">
            {analysis.themes.map((theme) => (
              <span
                key={theme}
                className="rounded-full bg-primary/10 px-3 py-1 text-sm text-primary"
              >
                {theme}
              </span>
            ))}
          </div>
        </section>
      )}

      {/* 感情分析 */}
      <section className="border-t border-border pt-6">
        <h2 className="mb-3 text-lg font-bold">感情分析</h2>
        <div className="space-y-2 text-sm">
          <p>
            <span className="text-muted-foreground">主要な感情:</span>{' '}
            <span className="font-medium">{emotionalAnalysis.primary}</span>
          </p>
          {emotionalAnalysis.secondary.length > 0 && (
            <p>
              <span className="text-muted-foreground">副次的な感情:</span>{' '}
              {emotionalAnalysis.secondary.join(', ')}
            </p>
          )}
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">強度:</span>
            <div className="h-2 w-32 max-w-[40%] rounded-full bg-secondary">
              <div
                className="h-2 rounded-full bg-primary"
                style={{ width: `${emotionalAnalysis.intensity * 10}%` }}
              />
            </div>
            <span>{emotionalAnalysis.intensity}/10</span>
          </div>
        </div>
      </section>

      {/* 潜在的な意味 */}
      {analysis.underlyingMeanings.length > 0 && (
        <section className="border-t border-border pt-6">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-lg font-bold">潜在的な意味</h2>
            <TextToSpeechButton
              text={analysis.underlyingMeanings.join('。')}
              size="sm"
              showLabel={false}
            />
          </div>
          <ul className="ml-5 list-disc space-y-1.5 text-sm leading-relaxed text-muted-foreground">
            {analysis.underlyingMeanings.map((meaning, index) => (
              <li key={index}>{meaning}</li>
            ))}
          </ul>
        </section>
      )}

      {/* 洞察・アドバイス */}
      {analysis.insights.length > 0 && (
        <section className="border-t border-border pt-6">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-lg font-bold">洞察・アドバイス</h2>
            <TextToSpeechButton
              text={analysis.insights.join('。')}
              size="sm"
              showLabel={false}
            />
          </div>
          <ul className="ml-5 list-disc space-y-1.5 text-sm leading-relaxed text-muted-foreground">
            {analysis.insights.map((insight, index) => (
              <li key={index}>{insight}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
