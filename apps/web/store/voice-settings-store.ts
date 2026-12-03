import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface VoiceSettingsStore {
  /** 選択中の音声（SpeechSynthesisVoice.voiceURI）。null は自動選択。 */
  voiceURI: string | null;
  /** 読み上げ速度（0.5〜2） */
  rate: number;
  /** ストリーミング表示中も読み上げるか（任意ON） */
  readAloudWhileStreaming: boolean;
  setVoiceURI: (voiceURI: string | null) => void;
  setRate: (rate: number) => void;
  setReadAloudWhileStreaming: (on: boolean) => void;
}

export const useVoiceSettings = create<VoiceSettingsStore>()(
  persist(
    (set) => ({
      voiceURI: null,
      rate: 1,
      readAloudWhileStreaming: false,
      setVoiceURI: (voiceURI) => set({ voiceURI }),
      setRate: (rate) => set({ rate }),
      setReadAloudWhileStreaming: (readAloudWhileStreaming) => set({ readAloudWhileStreaming }),
    }),
    {
      name: 'dream-analyzer:voice-settings',
    }
  )
);
