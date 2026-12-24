import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { auth } from '@/auth';
import { aiErrorResponse } from '@/lib/ai-errors';
import { generateAndStoreDreamSound } from '@/lib/dream-sound';
import { getMoodLabel } from '@dream-analyzer/dream-core';
import type { DreamMood } from '@dream-analyzer/shared-types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// POST /api/dreams/[id]/sound - 夢から環境音（アンビエント）を生成して Blob に保存
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
  }
  const userId = session.user.id;
  const { id } = await params;

  const dream = await prisma.dream.findFirst({ where: { id, userId } });
  if (!dream) {
    return NextResponse.json({ error: 'Dream not found' }, { status: 404 });
  }

  const mood =
    dream.mood && dream.mood !== 'NEUTRAL'
      ? getMoodLabel(dream.mood.toLowerCase() as DreamMood)
      : null;

  try {
    const { url, prompt } = await generateAndStoreDreamSound(
      { id: dream.id, title: dream.title, content: dream.content, setting: dream.setting, mood },
      userId
    );
    return NextResponse.json({ url, prompt });
  } catch (e) {
    return aiErrorResponse(e, '環境音の生成に失敗しました。しばらくしてから再度お試しください。', '[sound]');
  }
}
