import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { auth } from '@/auth';
import { generatePoetry } from '@/lib/dream-poetry';
import { getMoodLabel } from '@dream-analyzer/dream-core';
import type { DreamMood } from '@dream-analyzer/shared-types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// POST /api/dreams/[id]/poetry - 夢から詩・短歌・俳句を生成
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

  const mood = dream.mood && dream.mood !== 'NEUTRAL' ? getMoodLabel(dream.mood.toLowerCase() as DreamMood) : null;

  try {
    const poetry = await generatePoetry(
      { title: dream.title, content: dream.content, mood },
      typeof provider === 'string' ? provider : undefined
    );
    return NextResponse.json({ poetry });
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: '詩の生成に失敗しました', detail }, { status: 500 });
  }
}
