import { redirect } from 'next/navigation';
import { prisma } from '@/lib/db';
import { auth } from '@/auth';
import { FamilySagaClient } from '@/components/saga/family-saga-client';

export const dynamic = 'force-dynamic';

export default async function FamilySagaPage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect('/login');
  }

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
        <h1 className="text-3xl font-bold">家族の物語世界</h1>
        <p className="text-muted-foreground">
          アカウント内の複数の人が見た夢を束ねて、ひとつながりの物語世界に編みます。それぞれの夢が別々の視点・登場人物・土地になります。
        </p>
      </div>
      <FamilySagaClient dreamers={list} />
    </div>
  );
}
