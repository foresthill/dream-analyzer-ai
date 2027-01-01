# CLAUDE.md - 開発メモ

このドキュメントは、Claudeとの会話で決定した技術的な事項やTODOを記録します。

## ⚠️ 開発ルール（最初に必ず確認）

### データベースマイグレーションは `migrate dev` を使う
- **ルール**: スキーマ変更時は必ず以下で行う。
  ```bash
  cd apps/web
  npx prisma migrate dev --name <migration_name>
  ```
- **理由**: `migrate dev` はマイグレーション履歴（`prisma/migrations/` と `_prisma_migrations` テーブル）を正しく作成・記録し、Prisma Client も再生成する。手書きSQLや `migrate deploy` だけで済ませると**履歴が残らず**、後からスキーマの差分追跡・チーム同期ができなくなる。
- **`migrate deploy` の用途**: 本番DBへ「既存の」マイグレーションを適用するときだけ使う（履歴の新規作成はしない）。
- **やってはいけないこと**: 開発DBに対して `db push` や手書きSQLでスキーマだけ変えて履歴を残さない、というやり方。
- **日付**: 2026-06-25

## 技術的決定事項

### パッケージマネージャー
- **選択**: npm（pnpm → npmに変更）
- **理由**: Vercelビルド環境でpnpmの`ERR_INVALID_THIS`エラーが解決できなかった
- **日付**: 2025-11-25

### AIプロバイダー対応
- **実装**: Anthropic Direct + OpenRouter
- **切り替え**: 環境変数 `AI_PROVIDER` で制御
- **モデル選択**: Settings画面で選択可能
- **日付**: 2025-11-26

## Vercel 運用メモ

### Blob ストア（夢の画像保存）
- **保存先**: Vercel Blob。コードは `BLOB_READ_WRITE_TOKEN` を読む（@vercel/blob の既定）。
- **ストアの削除場所**: Vercel → Storage → 対象ストア → **Settings** → 最下部の Danger Zone にある **Delete Store**（同じ並びに Transfer Store / Rotate Credentials）。
- **アクセス種別は作成時に固定**（public / private は後から変更不可）。公開・共有したい画像は **public ストア**を使う。
- **接続時の Env Variable Prefix**: public ストアは既定の `BLOB` のまま接続する（カスタムにすると `○○_BLOB_READ_WRITE_TOKEN` になりコードが読めない）。将来、非公開ストアを併用する場合は別プレフィックス（例: `PRIVATE_BLOB`）にする。
- **env 変更の反映**: 環境変数は**次のデプロイから有効**。main への push / マージで自動再デプロイされるので、それがそのまま反映のトリガーになる。
- **画像生成プロバイダー**: 既定は **`OPENAI_API_KEY` があれば OpenAI 直結**（`api.openai.com/v1/images/generations`、既定 `gpt-image-1`、`DREAM_IMAGE_MODEL_OPENAI` で差替）。無ければ **OpenRouter**（`OPENROUTER_API_KEY`、既定 `google/gemini-2.5-flash-image`、`DREAM_IMAGE_MODEL` で差替）。`DREAM_IMAGE_PROVIDER=openai|openrouter` で明示切替可（`apps/web/lib/dream-image.ts` の `resolveImageProvider()`）。
  - **gpt-image-1 は OpenAI の組織認証(Verify Organization)が必須**。未認証だと `400 The model 'gpt-image-1' does not exist.` になる。→ 認証するか、`DREAM_IMAGE_MODEL_OPENAI=dall-e-3` を使う。
  - **自動フォールバック**: 指定モデルが「使えない(does not exist/no access/must be verified)」時は自動で **`dall-e-3`** に切替（`DREAM_IMAGE_FALLBACK_MODEL` で変更可）。なので未認証でも dall-e-3 で画像は出る。
  - 画像生成の呼び出しは `/logs`(AIログ)に `operation=ANALYZE` / `provider=openai` / `model=...` で記録される（失敗時は生エラーを errorMessage に保存）。
- **テキスト整形の共通基盤**: `apps/web/lib/ai/text.ts` の `fastComplete()` が、キーのあるプロバイダーを自動選択（優先 Anthropic > OpenAI > OpenRouter、`AI_FAST_PROVIDER` で明示可）。画像/環境音のプロンプト整形はこれ経由にして OpenRouter 依存を解消済み。将来は Vercel AI SDK へ移行予定（`TASKS.md`）。
- **環境音(アンビエント)生成**: Stability AI **Stable Audio**（`STABILITY_API_KEY` が必要）。エンドポイント `POST /v2beta/audio/stable-audio-2/text-to-audio`（multipart、`accept: audio/*` で mp3 生バイト応答）。既定 `stable-audio-2`、`DREAM_SOUND_MODEL` で差し替え可。生成音声は画像と同じ public Blob ストアに `dream-audio/<userId>/...mp3` で保存。コスト概算 ≈ $0.08〜0.26/生成。長さ既定45秒（Hobbyの関数60s制限内に収める）。**歌モノ(曲)は作らず**、Suno用プロンプト（創作のタネ）に任せる方針。
- **日付**: 2026-12-04

### レンダリング戦略
- **データベース接続ページ**: 動的レンダリング (`force-dynamic`)
- **理由**: ビルド時にDATABASE_URL不要にするため
- **日付**: 2025-11-25

## 創作連携ロードマップ（夢 → 創造）
夢日記を創作（小説・音楽・ゲーム・絵など）につなげるための実装バックログ。小さい順に実装していく。
- [x] 画風プリセット（幻想的/水彩/アニメ風/油絵）
- [x] 使い方ページ（コンテクスト分離＝夢を見た人ごと・アカウントごとの分離を明記）
- [x] 分析の文体・詳しさ選択（簡潔/標準/詳しい）
- [x] 創作のタネ（夢 → 小説/曲/ゲーム/絵 のタネを生成）※曲はキー・コード進行・リフレイン（サビの種）・Suno用プロンプトを含む。人がギター/ピアノ/鼻歌で展開できる「種」重視
- [x] Obsidian エクスポート（Markdown＋wikilink）※(a)夢ごとのコピー/.mdダウンロードを実装。(c)MCP経由取得は今後
- [x] 夢の神話化ワールドブック（繰り返しモチーフを集約した設定資料）※/worldbook。ドリーマーごとに集計→AIで世界設定化。userId+dreamerIdで厳密分離
- [x] 夢 → 詩/短歌/俳句 ※詳細ページ「詩歌にする」。俳句/短歌/自由詩をAI生成
- [x] 毎朝の創作お題（前夜の夢から）※ホームに「今朝のお題」。直近の夢からhaikuモデルで5分お題を生成、夢ごとにlocalStorageキャッシュ
- [x] 家族の夢で一つの物語世界（アカウント内の複数ドリーマー）※/family-saga。複数ドリーマーを選び一つのsagaに編む。全てuserIdで絞る（分析の文脈分離とは別の、持ち主による明示的合成）
- [x] 夢 → 環境音 ※詳細ページ「夢の環境音」。Stability AI Stable Audio で生成しBlob保存。要 STABILITY_API_KEY。歌モノはSuno用プロンプト出力に任せる
- [x] 夢 → 遊べる（選択肢ノベル）※詳細ページ「夢を遊ぶ」。分岐ノード(9-13)をAI生成→壊れた参照を除去して検証→ブラウザ内でプレイ。localStorageキャッシュ
- [x] カレンダー購読（エクスポート専用ICSフィード）※/calendar に購読URL。`/api/calendar/dreams.ics?t=<HMACトークン>[&d=<dreamerId>]`。書き出しのみ（相手の予定は読まない）。ドリーマー別フィードで色分け可。Google/Obsidian 共通。トークンはAUTH_SECRETでHMAC（dcal_名前空間、マイグレーション不要）。双方向同期(Google OAuth)は採用せず
- **日付**: 2026-12-04

## TODO

### Phase 1: モデル選択機能 ✅ (完了 2025-11-26)
- [x] Prismaスキーマに`provider`と`model`フィールド追加
- [x] Zustandストアで設定管理
- [x] Settings画面でモデル選択UI
- [x] 分析時に選択モデルを使用
- [x] 分析結果にモデル名を表示

### Phase 2: モデル比較・フィルタリング機能 (未実装)

#### モデルごとの分析結果フィルタリング
- [ ] 分析履歴ページにモデルフィルター追加
- [ ] プロバイダー・モデル別の集計表示
- [ ] 特定モデルでの分析結果のみ表示

#### 分析結果評価機能
- [ ] Prismaスキーマに`userRating`フィールド追加（1-5星）
- [ ] 分析結果に評価ボタン追加
- [ ] ユーザーコメント機能（オプション）

#### モデル統計・比較画面
- [ ] `/models` ページ作成
- [ ] モデルごとの使用回数集計
- [ ] モデルごとの平均評価表示
- [ ] 評価分布グラフ（Recharts使用）
- [ ] 最も評価が高いモデルのハイライト

### Phase 3: 高度な分析・蓄積機能 (未実装)

#### 夢パターン分析とモデル精度
- [ ] 夢のカテゴリ別モデル精度分析
  - 例: 悪夢、予知夢、明晰夢など
- [ ] シンボル検出精度の比較
- [ ] テーマ抽出精度の比較

#### モデル推奨機能
- [ ] ユーザーの評価履歴から最適モデルを推奨
- [ ] 夢のタイプに応じた推奨モデル表示

#### データエクスポート
- [ ] モデル比較レポートのPDFエクスポート
- [ ] 分析データのCSVエクスポート

### その他の機能改善

#### 認証
- [ ] NextAuth.js v5 実装
- [ ] ユーザー登録・ログイン
- [ ] ソーシャルログイン（Google, GitHub）

#### データ管理
- [ ] 夢の編集・削除機能
- [ ] 夢のエクスポート（JSON, PDF）
- [ ] データバックアップ機能

#### UI/UX
- [ ] PWA対応（オフライン機能）
- [ ] 夢の検索機能
- [ ] タグ管理機能
- [ ] ダークモード対応

#### モバイルアプリ
- [ ] Expoプロジェクトセットアップ
- [ ] 共有コンポーネントの実装
- [ ] プッシュ通知（就寝リマインダー）

## 既知の問題

### Vercel Postgres制限
- **問題**: Hobbyプランの無料枠が小さい（256MB）
- **推奨**: Neon Postgres（512MB無料）への移行を検討

### セキュリティ
- [ ] npm audit で1 critical severity vulnerability
  - 対応検討中

## パフォーマンス

### ビルド時間
- Vercel: 約1分30秒

### 最適化候補
- [ ] 画像最適化（next/image使用）
- [ ] バンドルサイズ削減
- [ ] コード分割

## メモ

### モデル選択機能について
ユーザーが異なるAIモデルを試して比較できるようにすることで：
1. どのモデルが夢分析に適しているかを検証できる
2. ユーザー自身のデータで精度を蓄積できる
3. 将来的にはコミュニティで最適モデルを共有できる可能性

Phase 1で基本機能を実装済み。Phase 2以降は段階的に実装予定。
