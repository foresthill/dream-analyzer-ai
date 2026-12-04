import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type AnalysisDetail = 'short' | 'normal' | 'detailed';

export const ANALYSIS_DETAIL_OPTIONS: { value: AnalysisDetail; label: string; hint: string }[] = [
  { value: 'short', label: '簡潔', hint: '短く・やさしく。要点だけ読みたい人向け' },
  { value: 'normal', label: '標準', hint: 'バランスの良い長さ（おすすめ）' },
  { value: 'detailed', label: '詳しい', hint: 'じっくり深掘り。背景や別解釈も' },
];

interface AnalysisPrefStore {
  detail: AnalysisDetail;
  setDetail: (detail: AnalysisDetail) => void;
}

export const useAnalysisPref = create<AnalysisPrefStore>()(
  persist(
    (set) => ({
      detail: 'normal',
      setDetail: (detail) => set({ detail }),
    }),
    { name: 'dream-analyzer:analysis-pref' }
  )
);
