# TASKS / TODO

このファイルは「本格対応フェーズ」に回す大きめの技術タスクを記録する。
日々の細かいTODOや設計決定は `docs/CLAUDE.md` を参照。

## AI プロバイダー共通基盤

### [ ] Vercel AI SDK（`ai` パッケージ）への移行 ＜本格対応フェーズ＞
- **背景**: 各機能が個別にプロバイダー接続のグルー（fetch, ヘッダ, モデル名, JSON整形）を書いており、
  プロバイダー追加・切り替えのたびに重複が増える。
- **方針**: Next.js/Vercel の事実上の標準である **Vercel AI SDK** を導入し、
  `generateText` / `generateObject` / 画像生成を**プロバイダー非依存の1 API**に統一する。
  Anthropic / OpenAI / Google / OpenRouter はプロバイダーパッケージで差し替え可能にする。
- **現状の土台（済）**: `apps/web/lib/ai/text.ts`（`fastComplete`）で軽いテキスト整形を共通化済み。
  画像は `lib/dream-image.ts` の `resolveImageProvider()` で OpenAI 直結 / OpenRouter を切替。
  AI SDK 移行時は、この薄い自前ヘルパ群を AI SDK ベースに**置き換える**形で進める。
- **対象の移行候補**:
  - `lib/ai/text.ts`（fastComplete）→ AI SDK `generateText`
  - `lib/analyze-shared.ts`（resolveProviderConfig）/ `packages/dream-core` の分析呼び出し
  - `lib/creative-seeds.ts` / `lib/worldbook.ts` / `lib/family-saga.ts` / `lib/dream-poetry.ts` /
    `lib/morning-prompt.ts` / `lib/transcript-cleanup.ts`（JSON生成は `generateObject` が有力）
  - 画像生成（`experimental_generateImage` 等の採否を検討）
- **留意**: 既存の環境変数（`ANTHROPIC_API_KEY` / `OPENAI_API_KEY` / `OPENROUTER_API_KEY` /
  `AI_PROVIDER` / `AI_MODEL` 等）との互換、ストリーミング（`/api/analyze/stream`）の移行方法。
