import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { cleanupTranscript } from '@/lib/transcript-cleanup';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// POST /api/transcript/cleanup - 音声入力テキストを意味を変えずに整える
export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
  }

  const { text, provider } = await request.json().catch(() => ({}));
  if (typeof text !== 'string' || !text.trim()) {
    return NextResponse.json({ error: 'テキストが空です' }, { status: 400 });
  }
  if (text.length > 8000) {
    return NextResponse.json({ error: 'テキストが長すぎます（8000文字まで）' }, { status: 400 });
  }

  try {
    const cleaned = await cleanupTranscript(text, provider);
    return NextResponse.json({ text: cleaned });
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    return NextResponse.json(
      { error: 'テキストの整形に失敗しました', detail },
      { status: 500 }
    );
  }
}
