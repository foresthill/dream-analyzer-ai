// 画風プリセット（クライアント/サーバー両方から参照する純データ。サーバー専用importは入れない）

export interface DreamImageStyle {
  key: string;
  label: string;
  /** 画像プロンプトに付与する画風指定 */
  prompt: string;
}

export const DREAM_IMAGE_STYLES: DreamImageStyle[] = [
  { key: 'dreamy', label: '幻想的', prompt: 'やわらかく幻想的な絵画調。淡い光とにじむ色彩で、少し神秘的に。' },
  { key: 'watercolor', label: '水彩', prompt: '透明水彩画。やさしいにじみとぼかし、軽やかで澄んだ色。' },
  { key: 'anime', label: 'アニメ風', prompt: '日本のアニメ/セル画のようなイラスト。くっきりした線と鮮やかな彩色。' },
  { key: 'oil', label: '油絵', prompt: '油彩画。厚みのある筆致と豊かな質感、絵画的で深みのある陰影。' },
];

export const DEFAULT_STYLE_KEY = 'dreamy';

export function stylePromptByKey(key?: string | null): string {
  const found = DREAM_IMAGE_STYLES.find((s) => s.key === key);
  return (found ?? DREAM_IMAGE_STYLES[0]).prompt;
}
