import { redirect } from 'next/navigation';
import { prisma } from '@/lib/db';
import { auth } from '@/auth';
import { WorldbookClient } from '@/components/worldbook/worldbook-client';

export const dynamic = 'force-dynamic';

export default async function WorldbookPage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect('/login');
  }

  // 本人のドリーマーのみ（userId で絞る）。分析済みの夢の数も渡す。
  const dreamers = await prisma.dreamer.findMany({
    where: { userId: session.user.id },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      name: true,
      relationship: true,
      _count: { select: { dreams: { where: { analyzed: true } } } },
    },
  });

  const list = dreamers.map((d) => ({
    id: d.id,
    name: d.name,
    relationship: d.relationship,
    analyzedDreams: d._count.dreams,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">夢の神話ワールドブック</h1>
        <p className="text-muted-foreground">
          繰り返し現れるモチーフを集め、その人の夢を一つの「世界設定」として編みます。小説やゲームの設定資料にどうぞ。
        </p>
      </div>
      <WorldbookClient dreamers={list} />
    </div>
  );
}
