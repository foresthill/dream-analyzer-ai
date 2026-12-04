import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { auth } from '@/auth';
import { generateAndStoreDreamImage, DreamImageError } from '@/lib/dream-image';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// POST /api/dreams/[id]/image - 夢のイメージ画像を生成して保存
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
  }
  const userId = session.user.id;
  const { id } = await params;

  const { style } = await request.json().catch(() => ({}));

  // 所有者チェック（他人の夢は触れない）
  const dream = await prisma.dream.findFirst({ where: { id, userId } });
  if (!dream) {
    return NextResponse.json({ error: 'Dream not found' }, { status: 404 });
  }

  try {
    const imageUrl = await generateAndStoreDreamImage(
      { id: dream.id, title: dream.title, content: dream.content, setting: dream.setting },
      userId,
      typeof style === 'string' ? style : undefined
    );
    await prisma.dream.update({ where: { id: dream.id }, data: { imageUrl } });
    return NextResponse.json({ imageUrl });
  } catch (e) {
    if (e instanceof DreamImageError) {
      const status = e.kind === 'moderation' ? 422 : 500;
      return NextResponse.json({ error: e.message, kind: e.kind }, { status });
    }
    const detail = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: '画像の生成に失敗しました', detail }, { status: 500 });
  }
}
