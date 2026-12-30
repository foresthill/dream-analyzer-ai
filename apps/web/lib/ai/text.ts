/**
 * 共通の「速いテキスト補完」ヘルパ（プロバイダー非依存の土台）。
 *
 * 各機能が個別にプロバイダー接続のグルーを書くのをやめ、ここに集約する。
 * キーのあるプロバイダーを自動選択（既定の優先順: Anthropic > OpenAI > OpenRouter）。
 * AI_FAST_PROVIDER で明示指定も可。
 *
 * 用途: 画像プロンプトの安全化、環境音プロンプトの英語化など「軽いテキスト整形」。
 */

export type TextProvider = 'anthropic' | 'openai' | 'openrouter';

// 速さ・安さ優先の既定モデル（各機能で上書き不要な粒度）。
const DEFAULT_MODEL: Record<TextProvider, string> = {
  anthropic: 'claude-haiku-4-5',
  openai: 'gpt-4o-mini',
  openrouter: 'anthropic/claude-3.5-haiku',
};

function keyFor(provider: TextProvider): string | undefined {
  switch (provider) {
    case 'anthropic':
      return process.env.ANTHROPIC_API_KEY;
    case 'openai':
      return process.env.OPENAI_API_KEY;
    case 'openrouter':
      return process.env.OPENROUTER_API_KEY;
  }
}

/** キーのあるプロバイダーを選ぶ。AI_FAST_PROVIDER 指定を最優先。 */
export function resolveTextProvider(): { provider: TextProvider; apiKey: string } | null {
  const explicit = process.env.AI_FAST_PROVIDER as TextProvider | undefined;
  const order: TextProvider[] = explicit
    ? [explicit, 'anthropic', 'openai', 'openrouter']
    : ['anthropic', 'openai', 'openrouter'];
  for (const p of order) {
    const apiKey = keyFor(p);
    if (apiKey) return { provider: p, apiKey };
  }
  return null;
}

export interface FastCompleteOptions {
  system: string;
  user: string;
  maxTokens?: number;
  /** プロバイダーを固定したい場合（省略時は自動選択） */
  provider?: TextProvider;
  model?: string;
}

/**
 * 軽いテキスト補完を1回行い、本文テキストを返す。
 * キーが1つも無い／API失敗時は例外（呼び出し側はフォールバックを用意すること）。
 */
export async function fastComplete(opts: FastCompleteOptions): Promise<string> {
  const picked = opts.provider
    ? { provider: opts.provider, apiKey: keyFor(opts.provider) }
    : resolveTextProvider();
  if (!picked?.apiKey) {
    throw new Error('No AI provider API key configured (ANTHROPIC/OPENAI/OPENROUTER)');
  }
  const { provider, apiKey } = picked as { provider: TextProvider; apiKey: string };
  const model = opts.model || DEFAULT_MODEL[provider];
  const maxTokens = opts.maxTokens ?? 500;

  if (provider === 'anthropic') {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        system: opts.system,
        messages: [{ role: 'user', content: opts.user }],
      }),
    });
    if (!res.ok) {
      throw new Error(`Anthropic API error: ${res.status} ${await res.text().catch(() => '')}`.trim());
    }
    const json = (await res.json()) as { content?: Array<{ type: string; text?: string }> };
    return (json.content ?? [])
      .filter((b) => b.type === 'text')
      .map((b) => b.text ?? '')
      .join('')
      .trim();
  }

  // openai / openrouter は OpenAI互換の chat/completions
  const url =
    provider === 'openai'
      ? 'https://api.openai.com/v1/chat/completions'
      : 'https://openrouter.ai/api/v1/chat/completions';
  const body: Record<string, unknown> = {
    model,
    max_tokens: maxTokens,
    messages: [
      { role: 'system', content: opts.system },
      { role: 'user', content: opts.user },
    ],
  };
  if (provider === 'openrouter') body.reasoning = { enabled: false };

  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`${provider} API error: ${res.status} ${await res.text().catch(() => '')}`.trim());
  }
  const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return (json.choices?.[0]?.message?.content ?? '').trim();
}
