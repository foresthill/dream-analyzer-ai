import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { auth } from '@/auth';
import { generateCreativeSeeds } from '@/lib/creative-seeds';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// POST /api/dreams/[id]/creative-seeds - 夢から創作のタネを生成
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
    const seeds = await generateCreativeSeeds(
      { title: dream.title, content: dream.content, setting: dream.setting },
      typeof provider === 'string' ? provider : undefined
    );
    return NextResponse.json({ seeds });
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: '創作のタネの生成に失敗しました', detail }, { status: 500 });
  }
}
