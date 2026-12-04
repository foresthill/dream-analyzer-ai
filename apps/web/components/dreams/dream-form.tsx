'use client';

import { useState, useEffect } from 'react';
import type { DreamMood, CreateDreamInput } from '@dream-analyzer/shared-types';
import Link from 'next/link';
import { VoiceInputButton } from '@/components/voice/voice-input-button';
import { useSettingsStore } from '@/store/settings-store';
import { ChevronDown, ChevronUp, Sparkles, Save, Wand2, Undo2, Loader2 } from 'lucide-react';

// 前回選んだ「夢を見た人」を記憶するlocalStorageキー（ユーザー間で共有しない前提のクライアント端末単位）
const LAST_DREAMER_KEY = 'dream-analyzer:last-dreamer-id';

const MOOD_OPTIONS: { value: DreamMood; label: string }[] = [
  { value: 'joyful', label: '喜び' },
  { value: 'peaceful', label: '穏やか' },
  { value: 'anxious', label: '不安' },
  { value: 'fearful', label: '恐怖' },
  { value: 'sad', label: '悲しみ' },
  { value: 'angry', label: '怒り' },
  { value: 'confused', label: '混乱' },
  { value: 'excited', label: '興奮' },
  { value: 'neutral', label: '中立' },
];

interface Dreamer {
  id: string;
  name: string;
  relationship?: string;
}

export interface DreamFormInitialData {
  dreamerId: string;
  title: string;
  content: string;
  date: string;
  mood: DreamMood;
  lucidity: number;
  vividness: number;
  emotionalIntensity: number;
  setting: string;
  characters: string;
  emotions: string;
}

interface DreamFormProps {
  onSubmit: (dream: CreateDreamInput & { dreamerId: string }, startAnalysis: boolean) => void;
  isSubmitting?: boolean;
  initialData?: DreamFormInitialData;
  mode?: 'create' | 'edit';
}

export function DreamForm({ onSubmit, isSubmitting, initialData, mode = 'create' }: DreamFormProps) {
  const [dreamers, setDreamers] = useState<Dreamer[]>([]);
  const [dreamerId, setDreamerId] = useState(initialData?.dreamerId ?? '');
  const [loading, setLoading] = useState(true);

  const [title, setTitle] = useState(initialData?.title ?? '');
  const [content, setContent] = useState(initialData?.content ?? '');
  const [date, setDate] = useState(() => {
    if (initialData?.date) return initialData.date;
    const now = new Date();
    const jstOffset = 9 * 60 * 60 * 1000;
    const jstTime = new Date(now.getTime() + jstOffset);
    return jstTime.toISOString().split('T')[0];
  });
  const [mood, setMood] = useState<DreamMood>(initialData?.mood ?? 'neutral');
  const [lucidity, setLucidity] = useState(initialData?.lucidity ?? 5);
  const [vividness, setVividness] = useState(initialData?.vividness ?? 5);
  const [emotionalIntensity, setEmotionalIntensity] = useState(initialData?.emotionalIntensity ?? 5);
  const [setting, setSetting] = useState(initialData?.setting ?? '');
  const [characters, setCharacters] = useState(initialData?.characters ?? '');
  const [emotions, setEmotions] = useState(initialData?.emotions ?? '');

  // オプション項目の開閉状態
  const [showOptions, setShowOptions] = useState(false);

  // 音声入力テキストを「AIで整える」
  const { modelConfig } = useSettingsStore();
  const [isCleaning, setIsCleaning] = useState(false);
  const [preCleanup, setPreCleanup] = useState<string | null>(null);

  const handleCleanup = async () => {
    if (!content.trim() || isCleaning) return;
    setIsCleaning(true);
    try {
      const res = await fetch('/api/transcript/cleanup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: content, provider: modelConfig.provider }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || '整形に失敗しました');
      setPreCleanup(content); // 直前の状態を保持して「元に戻す」を可能にする
      setContent(data.text);
    } catch (e) {
      alert(e instanceof Error ? e.message : '整形に失敗しました');
    } finally {
      setIsCleaning(false);
    }
  };

  useEffect(() => {
    const fetchDreamers = async () => {
      try {
        const response = await fetch('/api/dreamers');
        const data = await response.json();
        setDreamers(data);
        if (!initialData?.dreamerId && data.length > 0) {
          // 前回選んだ「夢を見た人」を既定にする（毎回選び直す手間をなくす）。
          // 記憶が無い/該当者が居ない場合は先頭（作成順で最初＝多くの場合は自分）。
          let defaultId = data[0].id;
          try {
            const lastUsed = localStorage.getItem(LAST_DREAMER_KEY);
            if (lastUsed && data.some((d: Dreamer) => d.id === lastUsed)) {
              defaultId = lastUsed;
            }
          } catch {
            // localStorage が使えない環境では先頭にフォールバック
          }
          setDreamerId(defaultId);
        }
      } catch (error) {
        console.error('Failed to fetch dreamers:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchDreamers();
  }, [initialData?.dreamerId]);

  const generateTitle = () => {
    // 内容の最初の20文字をタイトルにする
    if (content.trim()) {
      const firstLine = content.trim().split('\n')[0];
      return firstLine.slice(0, 20) + (firstLine.length > 20 ? '...' : '');
    }
    // 日付ベースのタイトル
    return `${date}の夢`;
  };

  const handleSubmit = (e: React.FormEvent, startAnalysis: boolean) => {
    e.preventDefault();

    if (!dreamerId) {
      alert('夢を見た人を選択してください');
      return;
    }

    if (!content.trim()) {
      alert('夢の内容を入力してください');
      return;
    }

    // 次回の既定にするため、選んだ「夢を見た人」を記憶する
    try {
      localStorage.setItem(LAST_DREAMER_KEY, dreamerId);
    } catch {
      // localStorage が使えない環境では無視
    }

    // タイトルが空の場合は自動生成
    const finalTitle = title.trim() || generateTitle();

    onSubmit({
      dreamerId,
      title: finalTitle,
      content,
      date: new Date(date),
      mood,
      lucidity,
      vividness,
      emotionalIntensity,
      setting: setting || undefined,
      characters: characters ? characters.split(',').map((s) => s.trim()) : undefined,
      emotions: emotions ? emotions.split(',').map((s) => s.trim()) : undefined,
    }, startAnalysis);
  };

  if (loading) {
    return <div className="text-center text-muted-foreground">読み込み中...</div>;
  }

  if (dreamers.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-card p-6 text-center">
        <p className="mb-4 text-muted-foreground">
          まず、夢を見た人を登録してください。
        </p>
        <Link
          href="/dreamers"
          className="inline-block rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          夢を見た人を登録する
        </Link>
      </div>
    );
  }

  return (
    <form className="space-y-6">
      {/* 夢の内容 */}
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-end gap-2">
          {preCleanup !== null && (
            <button
              type="button"
              onClick={() => {
                setContent(preCleanup);
                setPreCleanup(null);
              }}
              disabled={isSubmitting || isCleaning}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-sm hover:bg-accent disabled:opacity-50"
            >
              <Undo2 className="h-4 w-4" />
              元に戻す
            </button>
          )}
          <button
            type="button"
            onClick={handleCleanup}
            disabled={isSubmitting || isCleaning || !content.trim()}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-sm hover:bg-accent disabled:opacity-50"
            title="音声入力の誤変換・句読点・改行をAIが整えます（意味は変えません）"
          >
            {isCleaning ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Wand2 className="h-4 w-4" />
            )}
            {isCleaning ? '整えています…' : 'AIで整える'}
          </button>
          <VoiceInputButton
            value={content}
            onValueChange={setContent}
            disabled={isSubmitting}
          />
        </div>
        <textarea
          id="content"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="夢の内容を話すか入力してください..."
          rows={8}
          required
          className="w-full rounded-md border border-border bg-background px-3 py-2"
        />
      </div>

      {/* オプション項目（すべて収納） */}
      <div className="rounded-lg border border-border">
        <button
          type="button"
          onClick={() => setShowOptions(!showOptions)}
          className="flex w-full items-center justify-between p-4 text-left hover:bg-accent/50"
        >
          <span className="text-sm font-medium text-muted-foreground">
            詳細設定（夢を見た人、日付、気分など）
          </span>
          {showOptions ? (
            <ChevronUp className="h-4 w-4 text-muted-foreground" />
          ) : (
            <ChevronDown className="h-4 w-4 text-muted-foreground" />
          )}
        </button>

        {showOptions && (
          <div className="space-y-4 border-t border-border p-4">
            {/* 夢を見た人 */}
            <div>
              <label htmlFor="dreamer" className="mb-1 block text-sm font-medium">
                夢を見た人
              </label>
              <div className="flex gap-2">
                <select
                  id="dreamer"
                  value={dreamerId}
                  onChange={(e) => setDreamerId(e.target.value)}
                  required
                  className="flex-1 rounded-md border border-border bg-background px-3 py-2"
                >
                  {dreamers.map((dreamer) => (
                    <option key={dreamer.id} value={dreamer.id}>
                      {dreamer.name}
                      {dreamer.relationship && ` (${dreamer.relationship})`}
                    </option>
                  ))}
                </select>
                <Link
                  href="/dreamers"
                  className="whitespace-nowrap rounded-md border border-border bg-background px-3 py-2 text-sm hover:bg-accent"
                >
                  管理
                </Link>
              </div>
            </div>

            {/* 日付 */}
            <div>
              <label htmlFor="date" className="mb-1 block text-sm font-medium">
                日付
              </label>
              <input
                id="date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-md border border-border bg-background px-3 py-2"
              />
            </div>

            {/* タイトル（任意） */}
            <div>
              <label htmlFor="title" className="mb-1 block text-sm font-medium">
                タイトル（任意）
              </label>
              <input
                id="title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="空欄の場合は自動で生成されます"
                className="w-full rounded-md border border-border bg-background px-3 py-2"
              />
            </div>

            {/* 気分 */}
            <div>
              <label htmlFor="mood" className="mb-1 block text-sm font-medium">
                全体的な気分
              </label>
              <select
                id="mood"
                value={mood}
                onChange={(e) => setMood(e.target.value as DreamMood)}
                className="w-full rounded-md border border-border bg-background px-3 py-2"
              >
                {MOOD_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            {/* スライダー */}
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-sm font-medium">
                  明晰度: {lucidity}
                </label>
                <input
                  type="range"
                  min={0}
                  max={10}
                  value={lucidity}
                  onChange={(e) => setLucidity(Number(e.target.value))}
                  className="w-full"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium">
                  鮮明度: {vividness}
                </label>
                <input
                  type="range"
                  min={0}
                  max={10}
                  value={vividness}
                  onChange={(e) => setVividness(Number(e.target.value))}
                  className="w-full"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium">
                  感情の強さ: {emotionalIntensity}
                </label>
                <input
                  type="range"
                  min={0}
                  max={10}
                  value={emotionalIntensity}
                  onChange={(e) => setEmotionalIntensity(Number(e.target.value))}
                  className="w-full"
                />
              </div>
            </div>

            {/* テキスト項目 */}
            <div>
              <label htmlFor="setting" className="mb-1 block text-sm font-medium">
                場所・環境
              </label>
              <input
                id="setting"
                type="text"
                value={setting}
                onChange={(e) => setSetting(e.target.value)}
                placeholder="例: 森の中、海辺"
                className="w-full rounded-md border border-border bg-background px-3 py-2"
              />
            </div>

            <div>
              <label htmlFor="characters" className="mb-1 block text-sm font-medium">
                登場人物（カンマ区切り）
              </label>
              <input
                id="characters"
                type="text"
                value={characters}
                onChange={(e) => setCharacters(e.target.value)}
                placeholder="例: 母親, 友人, 見知らぬ人"
                className="w-full rounded-md border border-border bg-background px-3 py-2"
              />
            </div>

            <div>
              <label htmlFor="emotions" className="mb-1 block text-sm font-medium">
                感じた感情（カンマ区切り）
              </label>
              <input
                id="emotions"
                type="text"
                value={emotions}
                onChange={(e) => setEmotions(e.target.value)}
                placeholder="例: 驚き, 安心, 緊張"
                className="w-full rounded-md border border-border bg-background px-3 py-2"
              />
            </div>
          </div>
        )}
      </div>

      {/* ボタン */}
      <div className="space-y-3">
        {/* メインボタン: 保存してAI解析 */}
        <button
          type="button"
          onClick={(e) => handleSubmit(e, true)}
          disabled={isSubmitting}
          className="flex w-full items-center justify-center gap-2 rounded-md bg-primary px-4 py-3 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          <Sparkles className="h-4 w-4" />
          {isSubmitting
            ? '処理中...'
            : mode === 'edit'
            ? '保存してAI再解析を開始'
            : '保存してAI解析を開始'}
        </button>

        {/* サブボタン: 保存のみ */}
        <button
          type="button"
          onClick={(e) => handleSubmit(e, false)}
          disabled={isSubmitting}
          className="flex w-full items-center justify-center gap-2 rounded-md border border-border bg-background px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-accent disabled:opacity-50"
        >
          <Save className="h-4 w-4" />
          保存のみ
        </button>
      </div>
    </form>
  );
}
