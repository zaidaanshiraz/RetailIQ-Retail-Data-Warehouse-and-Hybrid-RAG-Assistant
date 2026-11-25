import { pool } from "@/lib/db";
import { getProviderAvailability } from "@/lib/rag/llm-router";

export const runtime = "nodejs";

export async function GET() {
  try {
    const [factRes, vecRes] = await Promise.all([
      pool.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM marts.fact_sales;"),
      pool
        .query<{ count: number }>("SELECT COUNT(*)::int AS count FROM marts.knowledge_documents;")
        .catch(() => ({ rows: [{ count: 0 }] })),
    ]);

    const providers = getProviderAvailability();

    return Response.json(
      {
        status: "healthy",
        service: "retail-ai-warehouse",
        warehouseRows: factRes.rows[0]?.count ?? 0,
        ragDocuments: vecRes.rows[0]?.count ?? 0,
        geminiEnabled: providers.gemini,
        aiFailoverChain: providers.activeChain,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return Response.json(
      {
        status: "degraded",
        error: error instanceof Error ? error.message : "Database unreachable",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
