import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { auth } from '@/auth';
import Anthropic from '@anthropic-ai/sdk';
import { recordAiLog } from '@/lib/ai-log';
import { AiGenError, aiErrorFromResponse, aiErrorResponse } from '@/lib/ai-errors';

/**
 * 会話履歴を API に渡せる形に正規化する。
 * - 空（空白のみ）メッセージは除外（過去に保存された空返答で履歴が壊れるのを修復）。
 * - 同じロールが連続したら結合（Anthropic はロール交互を要求するため）。
 * - 先頭が user になるよう整える。
 */
function normalizeTurns(
  raw: { role: 'user' | 'assistant'; content: string }[]
): { role: 'user' | 'assistant'; content: string }[] {
  const out: { role: 'user' | 'assistant'; content: string }[] = [];
  for (const m of raw) {
    const content = (m.content || '').trim();
    if (!content) continue;
    const last = out[out.length - 1];
    if (last && last.role === m.role) {
      last.content += `\n\n${content}`;
    } else {
      out.push({ role: m.role, content });
    }
  }
  while (out.length && out[0].role !== 'user') out.shift();
  return out;
}

interface RouteParams {
  params: Promise<{ analysisId: string }>;
}

// Helper to verify analysis belongs to user
async function verifyAnalysisOwnership(analysisId: string, userId: string) {
  const analysis = await prisma.dreamAnalysis.findFirst({
    where: { id: analysisId },
    include: { dream: { select: { userId: true } } },
  });

  if (!analysis) {
    return { exists: false, owned: false, analysis: null };
  }

  const owned = analysis.dream.userId === userId;
  return { exists: true, owned, analysis: owned ? analysis : null };
}

// GET /api/analyze/[analysisId]/chat - Get conversation history
export async function GET(request: Request, { params }: RouteParams) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { analysisId } = await params;

    // Verify ownership
    const { exists, owned, analysis } = await verifyAnalysisOwnership(analysisId, session.user.id);
    if (!exists) {
      return NextResponse.json({ error: '分析が見つかりません' }, { status: 404 });
    }
    if (!owned) {
      return NextResponse.json({ error: 'この分析にアクセスする権限がありません' }, { status: 403 });
    }

    const conversations = await prisma.analysisConversation.findMany({
      where: { analysisId },
      orderBy: { createdAt: 'asc' },
    });

    return NextResponse.json(conversations);
  } catch (error) {
    console.error('Error fetching conversations:', error);
    return NextResponse.json(
      { error: 'Failed to fetch conversations' },
      { status: 500 }
    );
  }
}

// POST /api/analyze/[analysisId]/chat - Send a message and get AI response
export async function POST(request: Request, { params }: RouteParams) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { analysisId } = await params;
    const { message } = await request.json();

    if (!message || typeof message !== 'string') {
      return NextResponse.json(
        { error: 'Message is required' },
        { status: 400 }
      );
    }

    // Get the analysis with dream data (verify ownership)
    const analysis = await prisma.dreamAnalysis.findFirst({
      where: { id: analysisId },
      include: {
        dream: true,
        conversations: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!analysis) {
      return NextResponse.json(
        { error: '分析が見つかりません' },
        { status: 404 }
      );
    }

    if (analysis.dream.userId !== session.user.id) {
      return NextResponse.json(
        { error: 'この分析にアクセスする権限がありません' },
        { status: 403 }
      );
    }

    // Save user message
    const userMessage = await prisma.analysisConversation.create({
      data: {
        analysisId,
        role: 'user',
        content: message,
        userName: session.user.name || '匿名ユーザー',
      },
    });

    // Build conversation context（空返答で壊れた履歴も正規化して修復）
    const existingConversations = normalizeTurns([
      ...analysis.conversations.map((c) => ({
        role: c.role as 'user' | 'assistant',
        content: c.content,
      })),
      { role: 'user' as const, content: message },
    ]);

    // Fetch past dreams for context (same dreamer, last 5)
    const pastDreams = await prisma.dream.findMany({
      where: {
        userId: session.user.id, // 念のためユーザー横断を防ぐ
        dreamerId: analysis.dream.dreamerId,
        id: { not: analysis.dream.id },
        analyzed: true,
      },
      include: {
        analyses: {
          take: 1,
          orderBy: { analyzedAt: 'desc' },
          select: { themes: true },
        },
      },
      orderBy: { date: 'desc' },
      take: 5,
    });

    let pastDreamContext = '';
    if (pastDreams.length > 0) {
      const summaries = pastDreams.map(
        (d) => `- [${d.date.toISOString().split('T')[0]}] ${d.title}: ${d.content.slice(0, 80)}`
      );
      pastDreamContext = `
この人の最近の他の夢:
${summaries.join('\n')}
`;
    }

    // Prepare analysis context
    const analysisContext = `
夢の内容:
タイトル: ${analysis.dream.title}
内容: ${analysis.dream.content}

既存の分析結果:
心理学的解釈: ${analysis.psychologicalInterpretation}

シンボル分析:
${(analysis.symbols as Array<{ symbol: string; category: string; interpretation: string }>)
  .map((s) => `- ${s.symbol} (${s.category}): ${s.interpretation}`)
  .join('\n')}

テーマ: ${analysis.themes.join(', ')}

潜在的な意味:
${analysis.underlyingMeanings.map((m) => `- ${m}`).join('\n')}

洞察・アドバイス:
${analysis.insights.map((i) => `- ${i}`).join('\n')}
${pastDreamContext}`;

    // Get AI provider configuration
    let provider = (analysis.provider || 'anthropic') as 'anthropic' | 'openrouter';
    // OpenRouter のキーが無ければ、クレジットのある Anthropic(Claude) にフォールバック。
    if (provider === 'openrouter' && !process.env.OPENROUTER_API_KEY && process.env.ANTHROPIC_API_KEY) {
      provider = 'anthropic';
    }
    const apiKey = provider === 'anthropic'
      ? process.env.ANTHROPIC_API_KEY
      : process.env.OPENROUTER_API_KEY;

    if (!apiKey) {
      throw new AiGenError('chat API key is not configured', 'no_key');
    }

    // システムプロンプト（anthropic / openrouter 共通）
    const systemPrompt = `あなたは夢分析の専門家です。以下の夢とその分析結果に基づいて、ユーザーの質問に答えたり、分析を深めたり、修正を提案したりしてください。

${analysisContext}

ユーザーからの質問や要望に対して、夢分析の観点から丁寧に、かつ洞察に富んだ回答を提供してください。必要に応じて、心理学的な視点や象徴的な解釈を加えてください。回答は最後まで完結させてください。`;

    // Anthropic にフォールバックした場合、保存モデルが OpenRouter スラッグ(例 anthropic/...)
    // のことがあるので、その時は安全な既定モデルを使う。
    const anthropicModelOk =
      !!analysis.model && analysis.model.startsWith('claude-') && !analysis.model.includes('/');
    const modelUsed = provider === 'anthropic'
      ? (anthropicModelOk ? analysis.model! : 'claude-sonnet-5')
      : (analysis.model || 'anthropic/claude-3.5-sonnet');

    let aiResponse: string;
    let promptTokens: number | undefined;
    let completionTokens: number | undefined;
    const aiStartedAt = Date.now();

    try {
      if (provider === 'anthropic') {
        const anthropic = new Anthropic({ apiKey });

        const response = await anthropic.messages.create({
          model: modelUsed,
          max_tokens: 4096,
          system: systemPrompt,
          messages: existingConversations.map((c) => ({
            role: c.role,
            content: c.content,
          })),
        });

        // テキストブロックを全て結合（先頭がテキスト以外でも空にならないように）
        aiResponse = response.content
          .filter((b): b is Anthropic.TextBlock => b.type === 'text')
          .map((b) => b.text)
          .join('');
        promptTokens = response.usage?.input_tokens;
        completionTokens = response.usage?.output_tokens;

        // 回答が途中で切れた場合の警告
        if (response.stop_reason === 'max_tokens') {
          aiResponse += '\n\n（※回答が長くなったため途中で切れています。「続きを教えて」と聞いてください）';
        }
      } else {
        // OpenRouter
        const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': process.env.NEXTAUTH_URL || 'http://localhost:3000',
          },
          body: JSON.stringify({
            model: modelUsed,
            messages: [
              {
                role: 'system',
                content: systemPrompt,
              },
              ...existingConversations.map((c) => ({
                role: c.role,
                content: c.content,
              })),
            ],
            max_tokens: 4096,
          }),
        });

        if (!response.ok) {
          // クレジット切れ(402)等でも choices が無く空返答になるため、ここで検知して投げる。
          const detail = await response.text().catch(() => '');
          throw aiErrorFromResponse('OpenRouter', response.status, detail, 'AIの応答を取得できませんでした。');
        }
        const data = await response.json();
        aiResponse = data.choices?.[0]?.message?.content || '';
        promptTokens = data.usage?.prompt_tokens;
        completionTokens = data.usage?.completion_tokens;

        // 回答が途中で切れた場合の警告
        if (data.choices?.[0]?.finish_reason === 'length') {
          aiResponse += '\n\n（※回答が長くなったため途中で切れています。「続きを教えて」と聞いてください）';
        }
      }
    } catch (aiError) {
      // AI呼び出し失敗も動作ログに残す
      await recordAiLog({
        userId: session.user.id,
        operation: 'CHAT',
        provider,
        model: modelUsed,
        systemPrompt,
        prompt: message,
        status: 'ERROR',
        errorMessage: aiError instanceof Error ? aiError.message : String(aiError),
        latencyMs: Date.now() - aiStartedAt,
        dreamId: analysis.dream.id,
        analysisId,
      });
      throw aiError;
    }

    // 空返答はDBに保存しない（保存すると以後の履歴が壊れ「無言の返事」が連鎖する）。
    if (!aiResponse.trim()) {
      await recordAiLog({
        userId: session.user.id,
        operation: 'CHAT',
        provider,
        model: modelUsed,
        systemPrompt,
        prompt: message,
        status: 'ERROR',
        errorMessage: 'empty AI response',
        latencyMs: Date.now() - aiStartedAt,
        dreamId: analysis.dream.id,
        analysisId,
      });
      throw new AiGenError('empty AI response', 'api', 'AIの返答が空でした。もう一度お試しください。');
    }

    // 送信プロンプト（システム＋ユーザーメッセージ）と生レスポンスを動作ログに記録
    await recordAiLog({
      userId: session.user.id,
      operation: 'CHAT',
      provider,
      model: modelUsed,
      systemPrompt,
      prompt: message,
      response: aiResponse,
      status: 'SUCCESS',
      promptTokens,
      completionTokens,
      latencyMs: Date.now() - aiStartedAt,
      dreamId: analysis.dream.id,
      analysisId,
    });
    const assistantMessage = await prisma.analysisConversation.create({
      data: {
        analysisId,
        role: 'assistant',
        content: aiResponse,
        modelName: modelUsed,
      },
    });

    return NextResponse.json({
      userMessage,
      assistantMessage,
    });
  } catch (error) {
    // kind を持つ安全なエラーは原因別の文言で、それ以外は汎用文言で返す。
    return aiErrorResponse(error, 'メッセージの処理に失敗しました。しばらくしてから再度お試しください。', '[chat]');
  }
}

// DELETE /api/analyze/[analysisId]/chat - Clear conversation history
export async function DELETE(request: Request, { params }: RouteParams) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { analysisId } = await params;

    // Verify ownership
    const { exists, owned } = await verifyAnalysisOwnership(analysisId, session.user.id);
    if (!exists) {
      return NextResponse.json({ error: '分析が見つかりません' }, { status: 404 });
    }
    if (!owned) {
      return NextResponse.json({ error: 'この分析にアクセスする権限がありません' }, { status: 403 });
    }

    await prisma.analysisConversation.deleteMany({
      where: { analysisId },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting conversations:', error);
    return NextResponse.json(
      { error: 'Failed to delete conversations' },
      { status: 500 }
    );
  }
}
