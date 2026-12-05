import { prisma } from '@/lib/db';
import { auth } from '@/auth';
import { createCalendarToken, isCalendarFeedConfigured } from '@/lib/calendar-feed';
import { CalendarFeedList } from './calendar-feed-list';

/** カレンダー購読フィード（エクスポート専用）の案内。トークンはサーバ側で生成。 */
export async function CalendarFeeds() {
  const session = await auth();
  if (!session?.user?.id) return null;
  if (!isCalendarFeedConfigured()) return null;

  const token = createCalendarToken(session.user.id);
  if (!token) return null;

  const dreamers = await prisma.dreamer.findMany({
    where: { userId: session.user.id },
    orderBy: { createdAt: 'asc' },
    select: { id: true, name: true, _count: { select: { dreams: true } } },
  });

  const feeds = [
    { label: '全員', dreamerId: null as string | null, count: dreamers.reduce((s, d) => s + d._count.dreams, 0) },
    ...dreamers.map((d) => ({ label: d.name, dreamerId: d.id as string | null, count: d._count.dreams })),
  ];

  return <CalendarFeedList token={token} feeds={feeds} />;
}
