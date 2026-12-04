/**
 * 読み上げ(TTS)用に、Markdown の記号を取り除いて「話して自然な地の文」にする。
 * 見出しの # や強調の **・*、箇条書き記号、リンク記法などを除去する。
 */
export function stripMarkdown(md: string): string {
  return md
    // コードブロック・インラインコード
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    // 画像・リンク記法: ![alt](url) / [text](url) -> alt/text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    // 見出しの先頭 #
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    // 引用の先頭 >
    .replace(/^\s{0,3}>\s?/gm, '')
    // 箇条書き・番号リストの先頭記号
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    // 水平線
    .replace(/^\s*([-*_]\s*){3,}$/gm, ' ')
    // 強調 **text** / *text* / __text__ / _text_
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    // 取り消し線 ~~text~~
    .replace(/~~([^~]+)~~/g, '$1')
    // 残った装飾記号
    .replace(/[*_`#>~]/g, '')
    // 空白の整理
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
