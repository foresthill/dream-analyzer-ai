import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { auth } from '@/auth';
import { generateMorningPrompt } from '@/lib/morning-prompt';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// POST /api/morning-prompt - 直近の夢から今朝の創作お題を生成
export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
  }
  const userId = session.user.id;

  const { dreamId, provider } = await request.json().catch(() => ({}));

  // dreamId 指定があればそれを（本人の夢に限る）、なければ直近の夢。userId で必ず絞る。
  const dream = dreamId
    ? await prisma.dream.findFirst({ where: { id: String(dreamId), userId } })
    : await prisma.dream.findFirst({ where: { userId }, orderBy: { date: 'desc' } });

  if (!dream) {
    return NextResponse.json({ error: 'まだ夢が記録されていません' }, { status: 404 });
  }

  try {
    const prompt = await generateMorningPrompt(
      { title: dream.title, content: dream.content },
      typeof provider === 'string' ? provider : undefined
    );
    return NextResponse.json({ prompt, dream: { id: dream.id, title: dream.title } });
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: 'お題の生成に失敗しました', detail }, { status: 500 });
  }
}
