import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { auth } from '@/auth';
import { generateGamebook } from '@/lib/dream-gamebook';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 90;

// POST /api/dreams/[id]/gamebook - 夢から選択肢ノベル（ゲームブック）を生成
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
  }
  const userId = session.user.id;
  const { id } = await params;

  const { provider } = await request.json().catch(() => ({}));

  const dream = await prisma.dream.findFirst({ where: { id, userId } });
  if (!dream) {
    return NextResponse.json({ error: 'Dream not found' }, { status: 404 });
  }

  try {
    const gamebook = await generateGamebook(
      { title: dream.title, content: dream.content, setting: dream.setting },
      typeof provider === 'string' ? provider : undefined
    );
    return NextResponse.json({ gamebook });
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: 'ゲームブックの生成に失敗しました', detail }, { status: 500 });
  }
}
