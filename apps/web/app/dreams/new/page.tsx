'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { DreamForm } from '@/components/dreams/dream-form';
import { AnalysisLoading } from '@/components/analysis/analysis-loading';
import { useSettingsStore } from '@/store/settings-store';
import { useVoiceSettings } from '@/store/voice-settings-store';
import { useAnalysisPref } from '@/store/analysis-pref-store';
import { useStreamingSpeech } from '@/hooks/use-streaming-speech';
import type { CreateDreamInput } from '@dream-analyzer/shared-types';
import { streamAnalysis } from '@/lib/analyze-stream-client';
import { Markdown } from '@/components/ui/markdown';

type Phase = 'form' | 'analyzing' | 'finishing' | 'done' | 'error';

export default function NewDreamPage() {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [phase, setPhase] = useState<Phase>('form');
  const [streamText, setStreamText] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [savedDreamId, setSavedDreamId] = useState<string | null>(null);
  const [isPartial, setIsPartial] = useState(false);
  const { modelConfig, fetchSettings } = useSettingsStore();
  const readAloudWhileStreaming = useVoiceSettings((s) => s.readAloudWhileStreaming);
  const setReadAloudWhileStreaming = useVoiceSettings((s) => s.setReadAloudWhileStreaming);
  const streamSpeech = useStreamingSpeech();
  const analysisDetail = useAnalysisPref((s) => s.detail);
  const lastTextRef = useRef('');

  // ページ読み込み時にサーバーから設定を取得
  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  const handleSubmit = async (dream: CreateDreamInput, startAnalysis: boolean) => {
    setIsSubmitting(true);
    try {
      // 1. 夢を保存
      const response = await fetch('/api/dreams', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dream),
      });

      if (!response.ok) {
        throw new Error('Failed to create dream');
      }

      const data = await response.json();
      setSavedDreamId(data.id);

      // 2. AI解析を開始する場合（ストリーミングで逐次表示）
      if (startAnalysis) {
        setPhase('analyzing');
        setStreamText('');
        streamSpeech.reset();
        lastTextRef.current = '';
        const result = await streamAnalysis(
          {
            dreamId: data.id,
            provider: modelConfig.provider,
            model: modelConfig.model,
            detail: analysisDetail,
          },
          (text) => {
            setStreamText(text);
            lastTextRef.current = text;
            // 設定で「ストリーミング中も読み上げる」がONなら、流れてきた文を順に読む
            if (useVoiceSettings.getState().readAloudWhileStreaming) {
              streamSpeech.feed(text);
            }
          }
        );

        // 分析が最後まで完了しなかった場合は、黙って遷移せずに知らせる。
        // 夢そのものは保存済みなので、詳細ページから分析だけやり直せる。
        if (!result.ok) {
          streamSpeech.stop();
          setIsPartial(false);
          setErrorMessage(
            result.error ||
              '分析が時間内に完了しませんでした。朝など久しぶりの最初の1回目は時間がかかることがあります。'
          );
          setPhase('error');
          setIsSubmitting(false);
          return;
        }

        // 時間切れで途中保存された場合。本文は途中まで・メタ情報（シンボル等）は
        // 空のことが多いので、黙って遷移せず「途中保存」であることを知らせる。
        if (result.partial) {
          streamSpeech.stop();
          setIsPartial(true);
          setErrorMessage(
            '時間内に生成が終わらず、途中までの内容で保存しました（シンボルやテーマなどが欠けていることがあります）。より速いモデル（例: Sonnet系）でやり直すと、最後まで入ることが多いです。'
          );
          setPhase('error');
          setIsSubmitting(false);
          return;
        }
        // 読み上げON時は、最後の句点が無い末尾も読んで締める
        if (useVoiceSettings.getState().readAloudWhileStreaming) {
          streamSpeech.flush(lastTextRef.current);
        }

        // 分析成功。自動では遷移せず、リアルタイム表示をそのまま“完成版”として残す。
        // 読んでいる途中で勝手にページが切り替わって体験が途切れるのを防ぐ。
        // 続きは本人の意思で「詳しく見る／ホームへ」。
        setPhase('done');
        setIsSubmitting(false);
        return;
      }

      // 「保存のみ」など分析しない場合はそのまま詳細ページへ。
      setPhase('finishing');
      router.push(`/dreams/${data.id}`);
    } catch (error) {
      console.error('Error creating dream:', error);
      // 夢の保存自体は済んでいる可能性があるため、保存済みなら詳細への導線を出す。
      if (savedDreamId) {
        setErrorMessage('分析の呼び出しでエラーが発生しました。夢は保存済みです。');
        setPhase('error');
      } else {
        alert('夢の記録に失敗しました');
        setPhase('form');
      }
      setIsSubmitting(false);
    }
  };

  // 分析が完了しなかった場合。夢は保存済みなので、やり直し導線を出す。
  if (phase === 'error') {
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <div>
          <h1 className="text-3xl font-bold">夢を記録しました</h1>
          <p className="text-muted-foreground">
            {isPartial ? '分析は途中までの内容で保存されています。' : '分析だけが完了しませんでした。'}
          </p>
        </div>
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
          <p className="font-medium">夢は保存されています（消えていません）。</p>
          <p className="mt-1 whitespace-pre-wrap">{errorMessage}</p>
          <p className="mt-2 text-amber-800 dark:text-amber-300/80">
            詳細ページから、もう一度分析を実行できます。2回目以降は速くなることが多いです。
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          {savedDreamId && (
            <button
              type="button"
              onClick={() => {
                setPhase('finishing');
                router.push(`/dreams/${savedDreamId}`);
              }}
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
            >
              {isPartial ? '途中までの結果を見る（やり直しも可）' : '記録した夢を開いて分析をやり直す'}
            </button>
          )}
          <button
            type="button"
            onClick={() => router.push('/dreams')}
            className="rounded-md border border-border px-4 py-2 text-sm font-medium hover:bg-muted"
          >
            夢の一覧へ
          </button>
        </div>
      </div>
    );
  }

  // 分析完了。自動遷移せず、読み終えてから本人の意思で次へ進める。
  if (phase === 'done') {
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <div>
          <h1 className="text-3xl font-bold">分析が完了しました 🌙</h1>
          <p className="text-muted-foreground">ゆっくり読んでください。続きは下のボタンから。</p>
        </div>
        <div className="rounded-lg border border-border bg-background p-4">
          <div className="mb-2 text-xs font-medium text-muted-foreground">分析結果</div>
          <Markdown>{streamText}</Markdown>
        </div>
        <div className="flex flex-wrap gap-3">
          {savedDreamId && (
            <button
              type="button"
              onClick={() => {
                setPhase('finishing');
                router.push(`/dreams/${savedDreamId}`);
              }}
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
            >
              詳しく見る（シンボル・テーマ・チャット）
            </button>
          )}
          <button
            type="button"
            onClick={() => router.push('/')}
            className="rounded-md border border-border px-4 py-2 text-sm font-medium hover:bg-muted"
          >
            ホームへ
          </button>
        </div>
      </div>
    );
  }

  // 分析中・遷移中はオーバーレイ表示を保ち、フォームへは戻さない（ちらつき防止）
  if (phase === 'analyzing' || phase === 'finishing') {
    const finishing = phase === 'finishing';
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="space-y-3">
          <div>
            <h1 className="text-3xl font-bold">夢を記録</h1>
            <p className="text-muted-foreground">
              {finishing ? '分析が完了しました。結果を表示します…' : '夢が保存されました。AIが分析しています…'}
            </p>
          </div>
          {!finishing && (
            <button
              type="button"
              onClick={() => {
                const next = !readAloudWhileStreaming;
                setReadAloudWhileStreaming(next);
                // ONにした瞬間（ユーザー操作内）に無音を1度流して iOS の自動再生を解禁する
                if (next) streamSpeech.prime();
                else streamSpeech.stop();
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted"
            >
              {readAloudWhileStreaming ? '🔊 読み上げながら: ON' : '🔇 読み上げながら: OFF'}
            </button>
          )}
        </div>
        {streamText ? (
          <div className="rounded-lg border border-border bg-background p-4">
            <div className="mb-2 text-xs font-medium text-muted-foreground">
              {finishing ? '分析結果' : '分析中（リアルタイム表示）…'}
            </div>
            <Markdown>{streamText}</Markdown>
            {!finishing && (
              <span className="mt-1 inline-block h-4 w-1.5 animate-pulse bg-primary align-text-bottom" />
            )}
          </div>
        ) : (
          <AnalysisLoading />
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold">夢を記録</h1>
      <DreamForm onSubmit={handleSubmit} isSubmitting={isSubmitting} />
    </div>
  );
}
