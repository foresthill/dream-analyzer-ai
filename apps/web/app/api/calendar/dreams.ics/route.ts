import { prisma } from '@/lib/db';
import { verifyCalendarToken, buildDreamsIcs, type IcsDream } from '@/lib/calendar-feed';
import { getMoodLabel } from '@dream-analyzer/dream-core';
import type { DreamMood } from '@dream-analyzer/shared-types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// GET /api/calendar/dreams.ics?t=<token>[&d=<dreamerId>]
// 購読用のエクスポート専用フィード。認証はURL内のHMACトークンのみ（セッション不要）。
export async function GET(request: Request) {
  const url = new URL(request.url);
  const token = url.searchParams.get('t');
  const dreamerId = url.searchParams.get('d');

  const userId = verifyCalendarToken(token);
  if (!userId) {
    return new Response('Invalid or missing token', { status: 401 });
  }

  // ドリーマー指定があれば本人のものか検証（プライバシー: userId で必ず絞る）
  let dreamerName: string | null = null;
  if (dreamerId) {
    const dreamer = await prisma.dreamer.findFirst({
      where: { id: dreamerId, userId },
      select: { name: true },
    });
    if (!dreamer) {
      return new Response('Dreamer not found', { status: 404 });
    }
    dreamerName = dreamer.name;
  }

  const dreams = await prisma.dream.findMany({
    where: { userId, ...(dreamerId ? { dreamerId } : {}) },
    orderBy: { date: 'desc' },
    take: 1000,
    select: {
      id: true,
      title: true,
      date: true,
      mood: true,
      dreamer: { select: { name: true } },
    },
  });

  const origin =
    process.env.NEXTAUTH_URL || process.env.AUTH_URL || url.origin;

  const icsDreams: IcsDream[] = dreams.map((d) => ({
    id: d.id,
    title: d.title,
    date: d.date,
    moodLabel: d.mood && d.mood !== 'NEUTRAL' ? getMoodLabel(d.mood.toLowerCase() as DreamMood) : null,
    dreamerName: dreamerId ? null : d.dreamer?.name ?? null,
  }));

  const ics = buildDreamsIcs({
    calendarName: dreamerName ? `夢の記録 - ${dreamerName}` : '夢の記録',
    origin,
    dreams: icsDreams,
  });

  return new Response(ics, {
    status: 200,
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="dreams.ics"',
      // 購読側がキャッシュしすぎない程度に。
      'Cache-Control': 'public, max-age=1800',
    },
  });
}
