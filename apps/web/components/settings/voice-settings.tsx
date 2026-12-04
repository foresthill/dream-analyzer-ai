'use client';

import { useVoiceSettings } from '@/store/voice-settings-store';
import { useAvailableVoices } from '@/hooks/use-available-voices';
import { useTextToSpeech } from '@/hooks/use-text-to-speech';

const SAMPLE_TEXT = 'これはテスト音声です。あなたの夢を、やさしく読み解いていきますね。';

export function VoiceSettings() {
  const { voiceURI, rate, readAloudWhileStreaming, setVoiceURI, setRate, setReadAloudWhileStreaming } =
    useVoiceSettings();
  const voices = useAvailableVoices();
  const { isSupported, isSpeaking, speak, stop } = useTextToSpeech();

  if (!isSupported) {
    return (
      <div className="rounded-lg border border-border bg-background p-6">
        <h2 className="mb-2 text-lg font-semibold">読み上げ音声</h2>
        <p className="text-sm text-muted-foreground">
          このブラウザは音声読み上げに対応していません。
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-border bg-background p-6">
      <h2 className="mb-1 text-lg font-semibold">読み上げ音声</h2>
      <p className="mb-4 text-sm text-muted-foreground">
        分析結果を読み上げる声と速さを選べます（端末が対応している声の中から選択します）。
      </p>

      <div className="space-y-4">
        {/* 声の選択 */}
        <div>
          <label htmlFor="voice" className="mb-1 block text-sm font-medium">
            声
          </label>
          <select
            id="voice"
            value={voiceURI ?? ''}
            onChange={(e) => setVoiceURI(e.target.value || null)}
            className="w-full rounded-md border border-border bg-background px-3 py-2"
          >
            <option value="">自動（おすすめ）</option>
            {voices.map((v) => (
              <option key={v.voiceURI} value={v.voiceURI}>
                {v.name}
                {v.lang ? ` (${v.lang})` : ''}
              </option>
            ))}
          </select>
          {voices.length === 0 && (
            <p className="mt-1 text-xs text-muted-foreground">
              利用可能な声を読み込み中です。表示されない場合は、端末の設定で日本語の音声を追加すると増えることがあります。
            </p>
          )}
        </div>

        {/* 速度 */}
        <div>
          <label htmlFor="rate" className="mb-1 block text-sm font-medium">
            読み上げ速度: {rate.toFixed(1)}x
          </label>
          <input
            id="rate"
            type="range"
            min={0.5}
            max={2}
            step={0.1}
            value={rate}
            onChange={(e) => setRate(Number(e.target.value))}
            className="w-full"
          />
        </div>

        {/* 試聴 */}
        <div>
          <button
            type="button"
            onClick={() => (isSpeaking ? stop() : speak(SAMPLE_TEXT))}
            className="rounded-md border border-border bg-secondary px-4 py-2 text-sm font-medium hover:bg-secondary/80"
          >
            {isSpeaking ? '停止' : '🔊 試聴する'}
          </button>
        </div>

        {/* ストリーミング中の読み上げトグル */}
        <label className="flex cursor-pointer items-start gap-3 rounded-md border border-border p-3">
          <input
            type="checkbox"
            checked={readAloudWhileStreaming}
            onChange={(e) => setReadAloudWhileStreaming(e.target.checked)}
            className="mt-0.5 h-4 w-4"
          />
          <span className="text-sm">
            <span className="font-medium">分析中（リアルタイム表示中）も読み上げる</span>
            <span className="mt-0.5 block text-xs text-muted-foreground">
              文章が流れてくるのに合わせて、文ごとに読み上げます。静かに読みたいときはオフに。
            </span>
          </span>
        </label>
      </div>
    </div>
  );
}
