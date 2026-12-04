import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { auth } from '@/auth';
import { aggregateMotifs, generateWorldbook } from '@/lib/worldbook';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// POST /api/worldbook - あるドリーマーの夢から神話ワールドブックを生成
export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
  }
  const userId = session.user.id;

  const { dreamerId, provider } = await request.json().catch(() => ({}));
  if (typeof dreamerId !== 'string' || !dreamerId) {
    return NextResponse.json({ error: 'dreamerId が必要です' }, { status: 400 });
  }

  // ドリーマーが本人のものか確認（プライバシー: userId で必ず絞る）
  const dreamer = await prisma.dreamer.findFirst({
    where: { id: dreamerId, userId },
    select: { id: true, name: true },
  });
  if (!dreamer) {
    return NextResponse.json({ error: 'Dreamer not found' }, { status: 404 });
  }

  // この人の分析済みの夢だけ。userId と dreamerId の両方で必ず絞る（文脈の分離）。
  const dreams = await prisma.dream.findMany({
    where: { userId, dreamerId: dreamer.id, analyzed: true },
    orderBy: { date: 'desc' },
    take: 150,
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

  if (dreams.length < 2) {
    return NextResponse.json(
      { error: 'ワールドブックを編むには、分析済みの夢が2件以上必要です。' },
      { status: 422 }
    );
  }

  const motifs = aggregateMotifs(dreams);
  const sampleTitles = dreams.map((d) => d.title);

  try {
    const worldbook = await generateWorldbook(
      dreamer.name,
      motifs,
      sampleTitles,
      typeof provider === 'string' ? provider : undefined
    );
    return NextResponse.json({ worldbook, motifs, dreamerName: dreamer.name });
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: 'ワールドブックの生成に失敗しました', detail }, { status: 500 });
  }
}
