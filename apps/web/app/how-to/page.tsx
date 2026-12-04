import Link from 'next/link';

export const metadata = {
  title: '使い方 - 夢分析AI',
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-card p-5 sm:p-6">
      <h2 className="mb-3 text-lg font-bold">{title}</h2>
      <div className="space-y-2 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </section>
  );
}

export default function HowToPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-3xl font-bold">使い方</h1>
        <p className="text-muted-foreground">このアプリでできることと、プライバシーの考え方。</p>
      </div>

      <Section title="1. 夢を記録する">
        <p>
          ホームの「新しい夢を記録」から、見た夢を書きとめます。マイクで<strong>音声入力</strong>もでき、
          入力後に<strong>「AIで整える」</strong>を押すと、句読点や明らかな言い間違いを、
          <strong>意味を変えずに</strong>読みやすく整えます（気に入らなければ「元に戻す」）。
        </p>
        <p>
          「詳細設定」で、夢を見た人・日付・気分・場所・登場人物・感じた感情などを任意で追加できます。
        </p>
      </Section>

      <Section title="2. AIが分析する">
        <p>
          保存と同時にAIが分析し、<strong>リアルタイムで文章が流れて</strong>表示されます。読み終えてから、
          自分のタイミングで詳細ページへ進めます（途中で勝手に画面が切り替わりません）。
        </p>
        <p>
          使うAIモデルは<Link href="/settings" className="text-primary underline underline-offset-2">設定</Link>
          で選べます。速いモデル（Sonnet系・Gemini Flash など）がおすすめです（重いモデルは時間切れで途中保存になることがあります）。
        </p>
        <p>
          分析結果は<strong>読み上げ</strong>もできます（声と速度は設定で選択可能。端末が持つ音声に依存します）。
        </p>
      </Section>

      <Section title="3. 夢を絵にする">
        <p>
          夢の詳細ページで<strong>「夢を絵にする」</strong>を押すと、夢の情景を1枚のイメージ画像にします。
          <strong>画風（幻想的／水彩／アニメ風／油絵）</strong>を選べ、「作り直す」で何度でも試せます。
        </p>
        <p>
          夢の内容によっては、安全ポリシーで画像化できないことがあります（その時はやさしく通知します）。
        </p>
      </Section>

      <Section title="4. 「夢を見た人」の使い分け">
        <p>
          家族など複数人の夢を、<strong>「夢を見た人」ごとに分けて</strong>記録・分析できます
          （<Link href="/dreamers" className="text-primary underline underline-offset-2">夢を見た人</Link> で管理）。
          例: 自分・妻・義母 など。
        </p>
      </Section>

      <Section title="5. プライバシーとコンテクスト（大切な点）">
        <p>
          分析はいつも、<strong>「夢を見た人」ごと・アカウントごとに分離</strong>されています。
        </p>
        <ul className="ml-5 list-disc space-y-1">
          <li>
            過去の夢を手がかりにする分析（繰り返すテーマやシンボルの参照）は、
            <strong>同じ人の過去の夢だけ</strong>を見ます。
          </li>
          <li>
            たとえば妻の夢を分析するとき、<strong>あなたや義母の夢は混ざりません</strong>。
          </li>
          <li>
            別のアカウントの夢を参照することは一切ありません。
          </li>
        </ul>
        <p>安心して、それぞれの夢を記録してください。</p>
      </Section>

      <Section title="6. その他の画面">
        <p>
          <Link href="/calendar" className="text-primary underline underline-offset-2">カレンダー</Link> で日々の夢を振り返り、
          <Link href="/analysis" className="text-primary underline underline-offset-2">分析履歴</Link> や
          <Link href="/insights" className="text-primary underline underline-offset-2">インサイト</Link> で傾向を見られます。
          <Link href="/shared" className="text-primary underline underline-offset-2">共有</Link> で特定の夢を他の人に見せることもできます。
        </p>
      </Section>
    </div>
  );
}
