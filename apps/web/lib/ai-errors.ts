import { NextResponse } from 'next/server';

/**
 * AI/メディア生成系で共通に使うエラー種別とハンドリング。
 *
 * 目的: プロバイダ（OpenRouter / Stability 等）の生レスポンス（JSON や 402 の
 * 課金メッセージなど）を **ユーザー画面に出さない**。生の詳細はサーバーログだけに残し、
 * ユーザーには原因別の安全な日本語文言を返す。
 */
export type AiErrorKind = 'no_key' | 'moderation' | 'api' | 'billing' | 'rate_limit' | 'upload';

/** 原因が特定できる種別のユーザー向け文言（機能によらず共通で成立するもの）。 */
const SHARED_USER_MESSAGE: Partial<Record<AiErrorKind, string>> = {
  billing: 'ただいまAIによる生成を一時的にご利用いただけません。時間をおいて再度お試しください。',
  rate_limit: 'アクセスが集中しています。少し時間をおいてから再度お試しください。',
  no_key: 'AI機能が利用できない設定になっています。管理者にお問い合わせください。',
  // moderation / api / upload は機能側の文言（fallback）を使う
};

/**
 * 安全なAI生成エラー。
 * - `message`: 詳細（プロバイダの生レスポンス等）。サーバーログ専用。
 * - `kind`: 種別。HTTPステータスとUIの出し分けに使う。
 * - `userMessage`: ユーザーに表示してよい文言。未設定なら呼び出し側の fallback を使う。
 *   生のAPIレスポンスやJSONは **絶対に入れない**。
 */
export class AiGenError extends Error {
  constructor(
    message: string,
    public kind: AiErrorKind = 'api',
    public userMessage?: string
  ) {
    super(message);
    this.name = 'AiGenError';
  }
}

/** 上流HTTPステータス（と本文）から種別を判定する。 */
export function aiKindForStatus(status: number, detail = ''): AiErrorKind {
  if (status === 402 || /credit|balance|insufficient|payment required/i.test(detail)) {
    return 'billing';
  }
  if (status === 401 || status === 403) return 'no_key';
  if (status === 429) return 'rate_limit';
  return 'api';
}

/**
 * 上流APIのエラーレスポンスから安全な {@link AiGenError} を生成する。
 * `detail`（生レスポンス）は message に入れてログ専用にし、userMessage には入れない。
 */
export function aiErrorFromResponse(
  provider: string,
  status: number,
  detail: string,
  fallbackUserMessage?: string
): AiGenError {
  const kind = aiKindForStatus(status, detail);
  const userMessage = SHARED_USER_MESSAGE[kind] ?? fallbackUserMessage;
  return new AiGenError(`${provider} API error: ${status} ${detail}`.trim(), kind, userMessage);
}

/** 種別に対応するHTTPステータス。 */
export function httpStatusForAiError(kind: AiErrorKind): number {
  if (kind === 'moderation') return 422;
  // billing/rate_limit/no_key はいずれも「今は使えない（設定・残高・混雑）」= 503
  if (kind === 'billing' || kind === 'rate_limit' || kind === 'no_key') return 503;
  return 500;
}

/** `kind` を持つ投げられたエラー（AiGenError / DreamImageError / DreamSoundError 等）。 */
type KindedError = { kind?: unknown; userMessage?: unknown; message?: unknown };

/**
 * ルートの catch で使う共通ハンドラ。例外を **安全な** JSON レスポンスへ変換する。
 * - 生の詳細（message）は `console.error` でサーバーログにのみ出す。
 * - クライアントには原因別の安全文言（なければ `fallbackUserMessage`）だけを返す。
 *
 * `AiGenError` だけでなく、`kind`/`userMessage` を持つ既存のエラークラス
 * （DreamImageError / DreamSoundError）もダックタイピングで安全に扱う。
 */
export function aiErrorResponse(
  e: unknown,
  fallbackUserMessage: string,
  logTag: string
): NextResponse {
  const ke = e as KindedError;
  if (e instanceof Error && typeof ke.kind === 'string') {
    const kind = ke.kind as AiErrorKind;
    console.error(logTag, kind, e.message);
    const userMessage =
      (typeof ke.userMessage === 'string' && ke.userMessage) ||
      SHARED_USER_MESSAGE[kind] ||
      fallbackUserMessage;
    return NextResponse.json({ error: userMessage, kind }, { status: httpStatusForAiError(kind) });
  }
  console.error(logTag, 'unexpected', e instanceof Error ? e.stack || e.message : String(e));
  return NextResponse.json({ error: fallbackUserMessage }, { status: 500 });
}
