import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { auth } from '@/auth';
import { generateAndStoreDreamSound, DreamSoundError } from '@/lib/dream-sound';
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
    if (e instanceof DreamSoundError && e.kind === 'no_key') {
      return NextResponse.json(
        { error: '環境音の生成が未設定です（STABILITY_API_KEY が必要です）。' },
        { status: 503 }
      );
    }
    const detail = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: '環境音の生成に失敗しました', detail }, { status: 500 });
  }
}
