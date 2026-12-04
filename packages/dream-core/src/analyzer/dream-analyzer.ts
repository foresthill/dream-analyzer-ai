import Anthropic from '@anthropic-ai/sdk';
import type { AnalysisRequest, AnalysisResponse, SymbolEntry, DreamMood } from '@dream-analyzer/shared-types';
import { SYMBOL_DATABASE } from '../symbols/symbol-database';
import { getMoodLabel } from './mood-analyzer';

export type AIProvider = 'anthropic' | 'openrouter';

export interface DreamAnalyzerConfig {
  provider: AIProvider;
  apiKey: string;
  model?: string;
}

export interface TokenUsage {
  promptTokens?: number;
  completionTokens?: number;
}

// 動作ログ用に、解析結果に加えて生のやり取りを返す
export interface AnalysisRunResult {
  result: AnalysisResponse;
  prompt: string;       // AIに送信したプロンプト
  rawResponse: string;  // AIから返ってきた生レスポンス
  provider: AIProvider;
  model: string;
  usage: TokenUsage;
  latencyMs: number;
}

export class DreamAnalyzer {
  private provider: AIProvider;
  private apiKey: string;
  private model: string;
  private anthropicClient?: Anthropic;

  constructor(config: DreamAnalyzerConfig) {
    this.provider = config.provider;
    this.apiKey = config.apiKey;

    // Set default models based on provider
    if (config.model) {
      this.model = config.model;
    } else {
      this.model = config.provider === 'anthropic'
        ? 'claude-sonnet-5'
        : 'anthropic/claude-sonnet-4.5';
    }

    // Initialize Anthropic client if using anthropic provider
    if (this.provider === 'anthropic') {
      this.anthropicClient = new Anthropic({ apiKey: this.apiKey });
    }
  }

  async analyze(request: AnalysisRequest): Promise<AnalysisResponse> {
    const { result } = await this.run(request);
    return result;
  }

  // analyze() と同じ処理だが、動作ログ用に生のプロンプト／レスポンス／使用量も返す
  async run(request: AnalysisRequest): Promise<AnalysisRunResult> {
    const prompt = this.buildPrompt(request);
    const startedAt = Date.now();

    const { rawText, usage } = this.provider === 'anthropic'
      ? await this.callAnthropic(prompt)
      : await this.callOpenRouter(prompt);

    const latencyMs = Date.now() - startedAt;

    return {
      result: this.parseResponse(rawText),
      prompt,
      rawResponse: rawText,
      provider: this.provider,
      model: this.model,
      usage,
      latencyMs,
    };
  }

  // ストリーミング版。読みやすい解説文を先に生成させ、トークンを逐次 onText に渡す。
  // 最後に構造化JSONまで含めた全文をパースして結果を返す。
  async streamRun(
    request: AnalysisRequest,
    onText: (delta: string) => void,
    signal?: AbortSignal
  ): Promise<AnalysisRunResult> {
    const prompt = this.buildPrompt(request, { proseFirst: true });
    const startedAt = Date.now();
    let rawText = '';
    let usage: TokenUsage = {};

    if (this.provider === 'anthropic') {
      if (!this.anthropicClient) {
        throw new Error('Anthropic client not initialized');
      }
      const client = this.anthropicClient;

      // 1回のストリーム実行。disableThinking=true のとき thinking を無効化して送る。
      // 拡張思考(thinking)は Sonnet 5 / Opus 5 等で既定ON。思考中は可視テキストが出ず
      // 「無音で待たされ最後に一気」になるため、無効化して最初から逐次表示させる。
      // ※ SDK 0.32.1 の型には thinking が無いためボディへ直接載せる。
      const runOnce = async (disableThinking: boolean) => {
        const params: Record<string, unknown> = {
          model: this.model,
          max_tokens: 4000,
          messages: [{ role: 'user', content: prompt }],
        };
        if (disableThinking) params.thinking = { type: 'disabled' };
        const stream = client.messages.stream(
          params as unknown as Parameters<typeof client.messages.stream>[0],
          { signal }
        );
        stream.on('text', (delta: string) => {
          rawText += delta;
          onText(delta);
        });
        return stream.finalMessage();
      };

      let final;
      try {
        final = await runOnce(true);
      } catch (e) {
        // thinking 無効化が拒否される古いモデル等では、まだ何も出力していなければ
        // thinking なしで再試行する（分析自体を失敗させない）。
        if (rawText.length === 0 && this.isThinkingParamError(e)) {
          final = await runOnce(false);
        } else {
          throw e;
        }
      }

      usage = {
        promptTokens: final.usage?.input_tokens,
        completionTokens: final.usage?.output_tokens,
      };
      if (!rawText) {
        const tb = final.content.find((b) => b.type === 'text');
        rawText = tb && tb.type === 'text' ? tb.text : '';
      }
    } else {
      // OpenRouter も逐次ストリーミング（SSE）で配信する
      const res = await this.streamOpenRouter(prompt, onText, signal);
      rawText = res.rawText;
      usage = res.usage;
    }

    return {
      result: this.parseStreamResult(rawText),
      prompt,
      rawResponse: rawText,
      provider: this.provider,
      model: this.model,
      usage,
      latencyMs: Date.now() - startedAt,
    };
  }

  // thinking パラメータ非対応モデル等による 400 エラーかどうかの判定（フォールバック用）
  private isThinkingParamError(e: unknown): boolean {
    const msg = (e instanceof Error ? e.message : String(e)).toLowerCase();
    return msg.includes('thinking');
  }

  private async callAnthropic(prompt: string): Promise<{ rawText: string; usage: TokenUsage }> {
    if (!this.anthropicClient) {
      throw new Error('Anthropic client not initialized');
    }
    const client = this.anthropicClient;

    // 拡張思考(thinking)を無効化（応答までの待ちを短縮）。型に無いためボディへ直接付与。
    const callOnce = async (disableThinking: boolean) => {
      const params: Record<string, unknown> = {
        model: this.model,
        max_tokens: 4096,
        messages: [{ role: 'user', content: prompt }],
      };
      if (disableThinking) params.thinking = { type: 'disabled' };
      return client.messages.create(
        params as unknown as Anthropic.MessageCreateParamsNonStreaming
      );
    };

    let message;
    try {
      message = await callOnce(true);
    } catch (e) {
      if (this.isThinkingParamError(e)) {
        message = await callOnce(false);
      } else {
        throw e;
      }
    }

    const textBlock = message.content[0];
    if (textBlock.type !== 'text') {
      throw new Error('Unexpected response type');
    }

    return {
      rawText: textBlock.text,
      usage: {
        promptTokens: message.usage?.input_tokens,
        completionTokens: message.usage?.output_tokens,
      },
    };
  }

  private async callOpenRouter(prompt: string): Promise<{ rawText: string; usage: TokenUsage }> {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://github.com/foresthill/dream-analyzer-ai',
        'X-Title': 'Dream Analyzer',
      },
      body: JSON.stringify({
        model: this.model,
        messages: [
          {
            role: 'user',
            content: prompt,
          },
        ],
        max_tokens: 4096,
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`OpenRouter API error: ${response.status} - ${error}`);
    }

    const data = await response.json() as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const text = data.choices?.[0]?.message?.content;

    if (!text) {
      throw new Error('No response from OpenRouter API');
    }

    return {
      rawText: text,
      usage: {
        promptTokens: data.usage?.prompt_tokens,
        completionTokens: data.usage?.completion_tokens,
      },
    };
  }

  // OpenRouter の逐次ストリーミング（OpenAI互換SSE）。トークンを逐次 onText に渡す。
  // reasoning:{enabled:false} で推論モデルの隠れ思考を抑制し、最初からテキストを流す。
  // reasoning 非対応モデル等で最初のリクエストが失敗した場合は、reasoning を外して再試行する。
  private async streamOpenRouter(
    prompt: string,
    onText: (delta: string) => void,
    signal?: AbortSignal
  ): Promise<{ rawText: string; usage: TokenUsage }> {
    const doFetch = (disableReasoning: boolean) =>
      fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        signal,
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'https://github.com/foresthill/dream-analyzer-ai',
          'X-Title': 'Dream Analyzer',
        },
        body: JSON.stringify({
          model: this.model,
          messages: [{ role: 'user', content: prompt }],
          max_tokens: 4000,
          stream: true,
          stream_options: { include_usage: true },
          ...(disableReasoning ? { reasoning: { enabled: false } } : {}),
        }),
      });

    let response = await doFetch(true);
    if (!response.ok) {
      // reasoning 等が原因で弾かれた可能性 → 外して再試行
      response = await doFetch(false);
      if (!response.ok) {
        const error = await response.text();
        throw new Error(`OpenRouter API error: ${response.status} - ${error}`);
      }
    }
    if (!response.body) {
      throw new Error('No response body from OpenRouter API');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let rawText = '';
    let usage: TokenUsage = {};

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let nl: number;
      while ((nl = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') continue;

        let json: {
          choices?: Array<{ delta?: { content?: string } }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number };
        };
        try {
          json = JSON.parse(data);
        } catch {
          continue;
        }
        const delta = json.choices?.[0]?.delta?.content;
        if (delta) {
          rawText += delta;
          onText(delta);
        }
        if (json.usage) {
          usage = {
            promptTokens: json.usage.prompt_tokens,
            completionTokens: json.usage.completion_tokens,
          };
        }
      }
    }

    if (!rawText) {
      throw new Error('No response from OpenRouter API');
    }
    return { rawText, usage };
  }

  // 夢の内容に関連するシンボル辞典のエントリを抽出する（最大 limit 件）。
  // シンボル名・関連シンボル・キーワードのいずれかが夢テキストに含まれれば該当とみなす。
  private findRelevantSymbols(request: AnalysisRequest, limit = 8): SymbolEntry[] {
    const haystack = [
      request.dream.title,
      request.dream.content,
      request.dream.setting || '',
      ...(request.dream.characters || []),
      ...(request.dream.emotions || []),
    ]
      .join(' ')
      .toLowerCase();

    const matches: SymbolEntry[] = [];
    for (const entry of SYMBOL_DATABASE) {
      const terms = [entry.symbol, ...(entry.relatedSymbols || []), ...(entry.keywords || [])];
      if (terms.some((t) => t && haystack.includes(t.toLowerCase()))) {
        matches.push(entry);
      }
      if (matches.length >= limit) break;
    }
    return matches;
  }

  private buildSymbolReference(symbols: SymbolEntry[]): string {
    if (symbols.length === 0) return '';
    const lines = symbols.map((s) => {
      const i = s.interpretations;
      const parts = [i.general, i.positive && `肯定:${i.positive}`, i.negative && `否定:${i.negative}`]
        .filter(Boolean)
        .join(' / ');
      return `- ${s.symbol}（${s.category}）: ${parts}`;
    });
    return `
【参考: シンボル辞典（この夢に関連しそうな項目）】
以下はキュレーションされた参考情報です。妥当な範囲で解釈の裏付けに使い、当てはまらない場合は無理に使わないでください。
${lines.join('\n')}
`;
  }

  private buildPrompt(request: AnalysisRequest, opts?: { proseFirst?: boolean }): string {
    const proseFirst = opts?.proseFirst ?? false;
    const hasHistory = request.userContext?.recentDreams && request.userContext.recentDreams.length > 0;

    // 気分は既定が「中立(neutral)」で、ほとんどのユーザーが入力しない“実質未入力”の値。
    // そのままAIに渡すと「入力していないのに気分は中立」と矛盾した言及が出るため、
    // 中立のときは渡さない。ユーザーが意図的に中立以外を選んだ時だけ手がかりにする。
    const mood = request.dream.mood as DreamMood;
    const moodLine = mood && mood !== 'neutral' ? `気分: ${getMoodLabel(mood)}\n` : '';

    let historySection = '';
    if (hasHistory) {
      historySection = `
【この人の最近の夢の履歴】
${request.userContext!.recentDreams!.join('\n')}
`;
      if (request.userContext!.recurringThemes?.length) {
        historySection += `
繰り返し出現するテーマ: ${request.userContext!.recurringThemes.join(', ')}`;
      }
      if (request.userContext!.recurringSymbols?.length) {
        historySection += `
繰り返し出現するシンボル: ${request.userContext!.recurringSymbols.join(', ')}`;
      }
      historySection += `

上記の履歴・パターンを踏まえて、今回の夢が過去の夢とどう関連するか、繰り返し現れるテーマやシンボルに変化や発展があるかにも言及してください。
`;
    }

    const symbolReference = this.buildSymbolReference(this.findRelevantSymbols(request));

    // メタ情報のJSON（proseFirst時は本文=psychologicalInterpretationを重複させない）
    const metaJson = `\`\`\`json
{
  "symbols": [
    {
      "symbol": "シンボル名",
      "category": "people|animals|places|objects|actions|emotions|nature|colors|numbers|abstract",
      "interpretation": "このシンボルの意味（簡潔に・両面に触れる）"
    }
  ],
  "themes": ["テーマ1", "テーマ2", "テーマ3"],
  "emotionalAnalysis": {
    "primary": "主要な感情",
    "secondary": ["副次的な感情1", "副次的な感情2"],
    "intensity": 7
  },
  "underlyingMeanings": ["潜在的な意味1", "潜在的な意味2"],
  "insights": ["洞察・アドバイス1", "洞察・アドバイス2"]
}
\`\`\``;

    const fullJson = `\`\`\`json
{
  "psychologicalInterpretation": "統合的な心理学的解釈（300-400文字、具体的に）",
  "symbols": [
    {
      "symbol": "シンボル名",
      "category": "people|animals|places|objects|actions|emotions|nature|colors|numbers|abstract",
      "interpretation": "このシンボルの意味（両面の可能性に触れる）"
    }
  ],
  "themes": ["テーマ1", "テーマ2", "テーマ3"],
  "emotionalAnalysis": {
    "primary": "主要な感情",
    "secondary": ["副次的な感情1", "副次的な感情2"],
    "intensity": 7
  },
  "underlyingMeanings": ["潜在的な意味1", "潜在的な意味2", "潜在的な意味3"],
  "insights": ["洞察・アドバイス1", "洞察・アドバイス2", "洞察・アドバイス3"]
}
\`\`\``;

    // 分析の詳しさ/文体（ユーザー設定）。未指定は標準。
    const detailInstruction =
      request.detailLevel === 'short'
        ? '\n- **全体を短めに**。小見出しは2〜3個まで、各段落は2〜3文で簡潔に。むずかしい言葉は避け、だれでも読める平易さを最優先にする。'
        : request.detailLevel === 'detailed'
          ? '\n- **じっくり詳しく**。各テーマを深掘りし、背景・具体例・別の解釈にも丁寧に触れる。小見出しは4〜6個でもよい。'
          : '';

    const outputSection = proseFirst
      ? `まず、この夢の解釈を【読みやすい記事】として Markdown で書いてください。次の構成と書式を必ず守ること:

- **最初に結論から**。冒頭2〜3文で「この夢が全体として何を示しているか」を述べる（見出しは付けず、本文から始める）。
- そのあと、場面やテーマごとに \`## 小見出し\` を付けて解説する（3〜5個程度）。
- 各段落は **3〜4文で短く**。段落と段落の間は必ず **空行** で区切る（文字の壁にしない）。
- 読み手が拾いやすいよう、キーワードや要点は **太字** にする。
- 最後に \`## まとめ\` を置き、日常で活かせる優しい一言で締める。
- 一番上に「心理学的解釈」などのタイトル見出し（\`#\`）は付けないこと（アプリ側で見出しを表示します）。
- 専門用語は噛み砕き、断定しすぎず、この人に寄り添う語り口で。冗長にしない。${detailInstruction}

**この本文がそのまま「心理学的解釈」として保存・表示されます**（別途あらすじを繰り返さないこと）。
そのうえで最後に、本文を補完する構造化メタ情報だけを次のJSONで出力してください（本文＝解釈はJSONに入れない）。

${metaJson}

JSONの値は必ず日本語で、intensity は1〜10の整数にしてください。`
      : `まず頭の中で上記に沿って分析を組み立て、そのうえで**最終結果を必ず次のJSON形式のコードブロックで**出力してください（コードブロックの前に思考を書いても構いません。最終的な機械可読の答えはJSONブロックのみとします）。

${fullJson}

JSONの値は必ず日本語で、intensity は1〜10の整数にしてください。`;

    return `あなたは臨床心理学と夢分析に精通した専門家です。ユング心理学（元型・影・アニマ/アニムス・集合的無意識）、フロイト的視点（願望充足・抑圧）、および現代の認知・感情理論を統合し、決めつけを避けながら、この人にとっての意味を丁寧に読み解いてください。

【夢の内容】
タイトル: ${request.dream.title}
詳細: ${request.dream.content}
${moodLine}${request.dream.emotions ? `感情: ${request.dream.emotions.join(', ')}` : ''}
${request.dream.setting ? `場所: ${request.dream.setting}` : ''}
${request.dream.characters ? `登場人物: ${request.dream.characters.join(', ')}` : ''}
${historySection}${symbolReference}
【分析の指針】
1. 夢の情景・登場人物・感情の流れを丁寧に追い、表面的な出来事の奥にある心理を読む。
2. 主要なシンボルを特定し、複数の解釈の可能性（肯定的・否定的の両面）を示す。断定しすぎない。
3. この人の気分・感情・状況（および履歴があればそのパターン）と結びつけ、その人固有の文脈で解釈する。
4. 最後に、日常で活かせる具体的で優しい洞察・アドバイスを添える。

${outputSection}`;
  }

  // ストリーミング（proseFirst）用のパース。
  // 本文（コードフェンスより前のテキスト）を psychologicalInterpretation とし、
  // JSON部はメタ情報として統合する。流れた本文＝最終結果の本文になる。
  // 時間切れ時に「その時点までのテキスト」から部分的な結果を組み立てる用途でも使う（public）。
  parseStreamResult(rawText: string): AnalysisResponse {
    const fence = rawText.indexOf('```');
    const narrative = (fence === -1 ? rawText : rawText.slice(0, fence)).trim();

    let meta: Partial<AnalysisResponse> = {};
    try {
      meta = this.parseResponse(rawText) as Partial<AnalysisResponse>;
    } catch {
      // JSONが取れなくても本文だけは活かす
      meta = {};
    }

    const emotional = meta.emotionalAnalysis as AnalysisResponse['emotionalAnalysis'] | undefined;
    return {
      psychologicalInterpretation: narrative || meta.psychologicalInterpretation || '',
      symbols: (meta.symbols as AnalysisResponse['symbols']) ?? [],
      themes: meta.themes ?? [],
      emotionalAnalysis: emotional ?? { primary: '', secondary: [], intensity: 5 },
      underlyingMeanings: meta.underlyingMeanings ?? [],
      insights: meta.insights ?? [],
    };
  }

  private parseResponse(response: string): AnalysisResponse {
    // 思考→JSON の順で返ってくる場合や、コードフェンスの有無に強くする。
    let jsonText: string | undefined;

    const fenced = response.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) {
      jsonText = fenced[1];
    } else {
      // フェンスが無い場合は最初の { から最後の } までを抽出
      const start = response.indexOf('{');
      const end = response.lastIndexOf('}');
      if (start !== -1 && end !== -1 && end > start) {
        jsonText = response.slice(start, end + 1);
      }
    }

    if (!jsonText) {
      throw new Error('Failed to parse analysis response');
    }

    try {
      return JSON.parse(jsonText.trim());
    } catch {
      throw new Error('Failed to parse analysis response');
    }
  }
}
