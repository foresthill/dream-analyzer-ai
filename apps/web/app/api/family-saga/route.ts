import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { auth } from '@/auth';
import { generateFamilySaga, type DreamerBundle } from '@/lib/family-saga';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 90;

// POST /api/family-saga - アカウント内の複数ドリーマーの夢を一つの物語世界に編む
export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
  }
  const userId = session.user.id;

  const body = await request.json().catch(() => ({}));
  const provider = typeof body.provider === 'string' ? body.provider : undefined;
  const requestedIds: string[] | undefined = Array.isArray(body.dreamerIds)
    ? body.dreamerIds.filter((x: unknown): x is string => typeof x === 'string')
    : undefined;

  // 本人のドリーマーのみ（userId で必ず絞る）。指定があればその中から。
  const dreamers = await prisma.dreamer.findMany({
    where: { userId, ...(requestedIds?.length ? { id: { in: requestedIds } } : {}) },
    orderBy: { createdAt: 'asc' },
    select: { id: true, name: true, relationship: true },
  });

  if (dreamers.length < 2) {
    return NextResponse.json(
      { error: '物語世界を編むには、2人以上の「夢を見た人」が必要です。' },
      { status: 422 }
    );
  }

  // 各ドリーマーの分析済みの夢を集める（userId + dreamerId の両方で必ず絞る）。
  const bundles: DreamerBundle[] = [];
  for (const d of dreamers) {
    const dreams = await prisma.dream.findMany({
      where: { userId, dreamerId: d.id, analyzed: true },
      orderBy: { date: 'desc' },
      take: 60,
      select: {
        title: true,
        content: true,
        setting: true,
        characters: true,
        analyses: {
          orderBy: { analyzedAt: 'desc' },
          take: 1,
          select: { symbols: true, themes: true },
        },
      },
    });
    if (dreams.length > 0) {
      bundles.push({ name: d.name, relationship: d.relationship, dreams });
    }
  }

  if (bundles.length < 2) {
    return NextResponse.json(
      { error: '分析済みの夢がある「夢を見た人」が2人以上必要です。' },
      { status: 422 }
    );
  }

  try {
    const saga = await generateFamilySaga(bundles, provider);
    const participants = bundles.map((b) => ({ name: b.name, dreamCount: b.dreams.length }));
    return NextResponse.json({ saga, participants });
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: '物語世界の生成に失敗しました', detail }, { status: 500 });
  }
}
