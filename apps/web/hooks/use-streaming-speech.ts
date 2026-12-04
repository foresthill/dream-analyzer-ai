'use client';

import { useCallback, useEffect, useRef } from 'react';
import { useVoiceSettings } from '@/store/voice-settings-store';

/**
 * ストリーミング表示に合わせて「新しく完成した文」だけを順に読み上げる。
 * speechSynthesis はキューに積めるので、文が届くたび enqueue すれば順番に話す。
 * 累積テキスト（これまで届いた全文）を feed に渡す使い方を想定。
 */
export function useStreamingSpeech() {
  const voiceURI = useVoiceSettings((s) => s.voiceURI);
  const rate = useVoiceSettings((s) => s.rate);
  const spokenLenRef = useRef(0);

  const pickVoice = useCallback(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return undefined;
    const voices = window.speechSynthesis.getVoices();
    return (
      (voiceURI && voices.find((v) => v.voiceURI === voiceURI)) ||
      voices.find((v) => v.lang.toLowerCase().startsWith('ja'))
    );
  }, [voiceURI]);

  const enqueue = useCallback(
    (text: string) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      const clean = text.replace(/\s+/g, ' ').trim();
      if (!clean) return;
      const u = new SpeechSynthesisUtterance(clean);
      u.lang = 'ja-JP';
      u.rate = rate || 1;
      const v = pickVoice();
      if (v) u.voice = v;
      window.speechSynthesis.speak(u);
    },
    [rate, pickVoice]
  );

  /** 累積テキストを受け取り、まだ読んでいない「完成した文」までを読み上げる */
  const feed = useCallback(
    (fullText: string) => {
      const pending = fullText.slice(spokenLenRef.current);
      // 末尾の文末記号（。．.!?！？ や改行）までをまとめて1回で読む
      const m = pending.match(/[\s\S]*[。．.!?！？\n]/);
      if (!m) return;
      enqueue(m[0]);
      spokenLenRef.current += m[0].length;
    },
    [enqueue]
  );

  /** 最後の句点が無い末尾も読み上げて締める */
  const flush = useCallback(
    (fullText: string) => {
      const rest = fullText.slice(spokenLenRef.current);
      if (rest.trim()) {
        enqueue(rest);
        spokenLenRef.current = fullText.length;
      }
    },
    [enqueue]
  );

  const stop = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    spokenLenRef.current = 0;
  }, []);

  const reset = useCallback(() => {
    spokenLenRef.current = 0;
  }, []);

  // アンマウント時は読み上げを止める（別ページへ遷移したら黙る）
  useEffect(
    () => () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    },
    []
  );

  return { feed, flush, stop, reset };
}
