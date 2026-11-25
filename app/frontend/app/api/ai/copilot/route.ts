import { pool } from "@/lib/db";
import { runHybridCopilot } from "@/lib/rag/copilot";
import { getProviderAvailability } from "@/lib/rag/llm-router";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      question?: string;
      contextHint?: string;
    };

    const question = body.question?.trim();
    if (!question || question.length < 3) {
      return Response.json(
        { error: "Please provide a question (at least 3 characters)." },
        { status: 400 },
      );
    }

    if (question.length > 600) {
      return Response.json(
        { error: "Question is too long (max 600 characters)." },
        { status: 400 },
      );
    }

    const result = await runHybridCopilot(question, body.contextHint);
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[AI Copilot] Error:", error);
    return Response.json(
      { error: "AI Copilot could not process your request right now." },
      { status: 500 },
    );
  }
}

export async function GET() {
  try {
    const [docsCountRes, recentLogsRes] = await Promise.all([
      pool
        .query<{ total: number }>(`SELECT COUNT(*)::int AS total FROM marts.knowledge_documents;`)
        .catch(() => ({ rows: [{ total: 0 }] })),
      pool
        .query<{
          id: number;
          question: string;
          route: string;
          sql_row_count: number;
          vector_doc_count: number;
          latency_ms: number;
          model_used: string;
          created_at: string;
        }>(`
          SELECT id, question, route, sql_row_count, vector_doc_count, latency_ms, model_used, created_at
          FROM marts.ai_query_logs
          ORDER BY id DESC
          LIMIT 8;
        `)
        .catch(() => ({ rows: [] })),
    ]);

    const availability = getProviderAvailability();
    const failoverLabel =
      availability.activeChain.length > 0
        ? availability.activeChain.join(" -> ")
        : "deterministic-fallback";

    return Response.json(
      {
        indexedDocuments: docsCountRes.rows[0]?.total ?? 0,
        geminiConfigured: availability.gemini,
        providers: availability,
        model: failoverLabel,
        recentQueries: recentLogsRes.rows,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[AI Copilot Status] Error:", error);
    return Response.json({
      indexedDocuments: 0,
      geminiConfigured: false,
      providers: { gemini: false, groq: false, openrouter: false, ollama: false, activeChain: [] },
      model: "deterministic-fallback",
      recentQueries: [],
    });
  }
}
