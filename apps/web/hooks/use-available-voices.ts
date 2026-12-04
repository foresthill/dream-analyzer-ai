'use client';

import { useEffect, useState } from 'react';

/**
 * ブラウザが提供する日本語音声の一覧を返す。
 * getVoices() は初回に空のことがあり voiceschanged で後から入るため、両方を見る。
 */
export function useAvailableVoices(): SpeechSynthesisVoice[] {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    const load = () => {
      const all = window.speechSynthesis.getVoices();
      const ja = all.filter((v) => v.lang.toLowerCase().startsWith('ja'));
      // 日本語が1つも無い環境では全件返す（選べないよりマシ）
      setVoices(ja.length > 0 ? ja : all);
    };

    load();
    window.speechSynthesis.addEventListener('voiceschanged', load);
    return () => window.speechSynthesis.removeEventListener('voiceschanged', load);
  }, []);

  return voices;
}
