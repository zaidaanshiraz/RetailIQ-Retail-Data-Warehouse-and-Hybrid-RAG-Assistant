import { pool } from "@/lib/db";
import { retrieveKnowledgeDocs, type RetrievedDoc } from "@/lib/rag/embeddings";
import { generateWithFailover, getProviderAvailability } from "@/lib/rag/llm-router";
import { executeReadOnlySql, type SafeSqlResult } from "@/lib/rag/sql-guard";

export type ChartSpec = {
  type: "bar" | "line" | "table" | "none";
  xKey?: string;
  yKey?: string;
  secondaryYKey?: string;
  title?: string;
};

export type CopilotResponse = {
  answer: string;
  route: "HYBRID" | "TEXT_TO_SQL" | "VECTOR_RAG" | "FALLBACK";
  providerUsed: string;
  modelUsed: string;
  failoverTrace: string[];
  latencyMs: number;
  sqlResult: SafeSqlResult | null;
  sqlError: string | null;
  citations: Array<{
    doc_id: string;
    doc_type: string;
    title: string;
    excerpt: string;
    rrf_score: number;
  }>;
  chartSpec: ChartSpec;
  followUps: string[];
};

const WAREHOUSE_SCHEMA_PROMPT = `
You are an expert PostgreSQL Retail Analytics Architect querying a star-schema Data Warehouse in schema \`marts\`.

AVAILABLE TABLES & VIEWS (ONLY query these — ALWAYS prefix with \`marts.\`):
1. marts.fact_sales (sales_key, customer_key, product_key, geography_key, date_id, quantity, revenue, profit, shipping_cost, discount, order_priority)
   - NOTE: discount is a decimal fraction (e.g., 0.20 = 20%).
2. marts.dim_customers (customer_key, customer_name, segment) -- segments: 'Consumer', 'Corporate', 'Home Office'
3. marts.dim_products (product_key, product_id, product_name, category, sub_category) -- categories: 'Technology', 'Furniture', 'Office Supplies'
4. marts.dim_geography (geography_key, state, country, region, market) -- markets: 'APAC', 'EU', 'US', 'LATAM', 'Africa', 'EMEA', 'Canada'
5. marts.dim_date (date_id, full_date, day, month, year, quarter) -- years: 2011, 2012, 2013, 2014
6. marts.vw_sales_overview (full_date, year, month, quarter, revenue, profit, quantity, discount, shipping_cost, order_priority)
7. marts.vw_customer_analytics (customer_name, segment, country, region, market, year, month, total_revenue, total_profit, total_quantity, total_orders)
8. marts.vw_product_analytics (product_name, category, sub_category, year, month, total_revenue, total_profit, total_quantity)
9. marts.vw_time_analysis (year, quarter, month, total_revenue, total_profit, total_orders, avg_order_value)

STRICT RULES:
- Return ONLY valid JSON matching the requested schema.
- SQL must be PostgreSQL syntax, single SELECT or WITH statement, no comments, no semicolons, always include LIMIT <= 25.
- Cast numeric aggregates to ::float or ROUND(...::numeric, 2)::float so JSON numbers are clean.
- Use NULLIF(SUM(revenue), 0) when dividing for profit margin %.
`;

type PlannerOutput = {
  route: "HYBRID" | "TEXT_TO_SQL" | "VECTOR_RAG";
  sql: string | null;
  chartSpec: ChartSpec;
  reasoning: string;
};

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("```")) {
    return trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  }
  return trimmed;
}

function buildFallbackSql(question: string): { sql: string; chartSpec: ChartSpec } {
  const q = question.toLowerCase();

  if (q.includes("loss") || q.includes("bleed") || q.includes("discount") || q.includes("margin") || q.includes("table")) {
    return {
      sql: `
        SELECT
          dp.sub_category AS label,
          ROUND(SUM(fs.revenue)::numeric, 2)::float AS revenue,
          ROUND(SUM(fs.profit)::numeric, 2)::float AS profit,
          ROUND((SUM(fs.profit) / NULLIF(SUM(fs.revenue), 0) * 100)::numeric, 2)::float AS margin_pct,
          ROUND((AVG(fs.discount) * 100)::numeric, 2)::float AS avg_discount_pct
        FROM marts.fact_sales fs
        JOIN marts.dim_products dp ON fs.product_key = dp.product_key
        GROUP BY dp.sub_category
        ORDER BY profit ASC
        LIMIT 10
      `.trim(),
      chartSpec: {
        type: "bar",
        xKey: "label",
        yKey: "profit",
        title: "Sub-Categories by Profit (Margin Bleed Check)",
      },
    };
  }

  if (q.includes("market") || q.includes("region") || q.includes("country") || q.includes("apac") || q.includes("eu")) {
    return {
      sql: `
        SELECT
          market AS label,
          ROUND(SUM(total_revenue)::numeric, 2)::float AS revenue,
          ROUND(SUM(total_profit)::numeric, 2)::float AS profit,
          ROUND((SUM(total_profit) / NULLIF(SUM(total_revenue), 0) * 100)::numeric, 2)::float AS margin_pct
        FROM marts.vw_customer_analytics
        GROUP BY market
        ORDER BY revenue DESC
        LIMIT 10
      `.trim(),
      chartSpec: {
        type: "bar",
        xKey: "label",
        yKey: "revenue",
        secondaryYKey: "profit",
        title: "Revenue & Profit by Global Market",
      },
    };
  }

  if (q.includes("customer") || q.includes("segment") || q.includes("vip")) {
    return {
      sql: `
        SELECT
          customer_name AS label,
          segment,
          ROUND(SUM(total_revenue)::numeric, 2)::float AS revenue,
          ROUND(SUM(total_profit)::numeric, 2)::float AS profit
        FROM marts.vw_customer_analytics
        GROUP BY customer_name, segment
        ORDER BY revenue DESC
        LIMIT 10
      `.trim(),
      chartSpec: {
        type: "bar",
        xKey: "label",
        yKey: "revenue",
        title: "Top 10 Customers by Revenue",
      },
    };
  }

  if (q.includes("year") || q.includes("quarter") || q.includes("trend") || q.includes("season") || q.includes("2014")) {
    return {
      sql: `
        SELECT
          year::text AS label,
          ROUND(SUM(total_revenue)::numeric, 2)::float AS revenue,
          ROUND(SUM(total_profit)::numeric, 2)::float AS profit,
          SUM(total_orders)::int AS orders
        FROM marts.vw_time_analysis
        GROUP BY year
        ORDER BY year ASC
        LIMIT 10
      `.trim(),
      chartSpec: {
        type: "line",
        xKey: "label",
        yKey: "revenue",
        secondaryYKey: "profit",
        title: "Annual Revenue & Profit Trajectory (2011–2014)",
      },
    };
  }

  return {
    sql: `
      SELECT
        category AS label,
        ROUND(SUM(total_revenue)::numeric, 2)::float AS revenue,
        ROUND(SUM(total_profit)::numeric, 2)::float AS profit,
        ROUND((SUM(total_profit) / NULLIF(SUM(total_revenue), 0) * 100)::numeric, 2)::float AS margin_pct
      FROM marts.vw_product_analytics
      GROUP BY category
      ORDER BY revenue DESC
      LIMIT 10
    `.trim(),
    chartSpec: {
      type: "bar",
      xKey: "label",
      yKey: "revenue",
      secondaryYKey: "profit",
      title: "Category Revenue & Profitability Overview",
    },
  };
}

function formatMetricValue(key: string, val: unknown): string {
  if (typeof val !== "number" || Number.isNaN(val)) return String(val ?? "");
  const k = key.toLowerCase();
  if (k.includes("pct") || k.includes("margin") || k.includes("discount")) {
    return `${val.toFixed(2)}%`;
  }
  if (k.includes("revenue") || k.includes("profit") || k.includes("sales") || k.includes("cost") || k.includes("value")) {
    const abs = Math.abs(val);
    const sign = val < 0 ? "-" : "";
    if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
    return `${sign}$${abs.toLocaleString("en-US", { minimumFractionDigits: abs < 1000 ? 2 : 0, maximumFractionDigits: 2 })}`;
  }
  return val.toLocaleString("en-US");
}

function humanizeColumnName(key: string): string {
  const map: Record<string, string> = {
    revenue: "Revenue",
    profit: "Profit",
    margin_pct: "Margin",
    avg_discount_pct: "Avg Discount",
    orders: "Orders",
    segment: "Segment",
  };
  return map[key] ?? key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function summarizeDeterministic(
  question: string,
  sqlResult: SafeSqlResult | null,
  docs: RetrievedDoc[],
): string {
  const parts: string[] = [];
  parts.push(
    `### Warehouse Hybrid Retrieval Summary\nGrounded directly from live PostgreSQL star-schema SQL and pgvector semantic diagnostics for *"${question}"*:`,
  );

  if (sqlResult && sqlResult.rows.length > 0) {
    const topRows = sqlResult.rows.slice(0, 5);
    const lines = topRows.map((row, idx) => {
      const label = row.label ?? row.sub_category ?? row.category ?? row.market ?? row.customer_name ?? `Row ${idx + 1}`;
      const metrics = Object.entries(row)
        .filter(([k]) => k !== "label")
        .map(([k, v]) => `${humanizeColumnName(k)}: **${formatMetricValue(k, v)}**`)
        .join(" · ");
      return `${idx + 1}. **${String(label)}** — ${metrics}`;
    });
    parts.push(`\n### Live SQL Breakdown (${sqlResult.rowCount} rows · ${sqlResult.executionMs}ms)\n${lines.join("\n")}`);
  }

  if (docs.length > 0) {
    const docLines = docs.slice(0, 2).map((d) => `- **${d.title}:** ${d.content}`);
    parts.push(`\n### Semantic Warehouse Context (pgvector + FTS RRF)\n${docLines.join("\n")}`);
  }

  return parts.join("\n");
}

async function logAudit(
  question: string,
  route: string,
  sql: string | null,
  rowCount: number,
  docCount: number,
  latencyMs: number,
  modelUsed: string,
) {
  try {
    await pool.query(
      `
      INSERT INTO marts.ai_query_logs
        (question, route, generated_sql, sql_row_count, vector_doc_count, latency_ms, model_used)
      VALUES ($1, $2, $3, $4, $5, $6, $7);
      `,
      [question, route, sql, rowCount, docCount, latencyMs, modelUsed],
    );
  } catch {
    // Non-fatal if audit table hasn't been migrated yet
  }
}

export async function runHybridCopilot(
  question: string,
  contextHint?: string,
): Promise<CopilotResponse> {
  const started = performance.now();
  const availability = getProviderAvailability();
  const allTraces: string[] = [];

  // Always run Hybrid RRF semantic retrieval (pgvector + FTS) in parallel
  const vectorPromise = retrieveKnowledgeDocs(question, 5);

  // If zero LLM providers are configured, go straight to deterministic SQL + pgvector RRF
  if (availability.activeChain.length === 0) {
    const { sql, chartSpec } = buildFallbackSql(question);
    let sqlResult: SafeSqlResult | null = null;
    let sqlError: string | null = null;

    try {
      sqlResult = await executeReadOnlySql(sql);
    } catch (err) {
      sqlError = err instanceof Error ? err.message : "SQL execution failed";
    }

    const { docs } = await vectorPromise;
    const latencyMs = Math.round(performance.now() - started);
    const answer = summarizeDeterministic(question, sqlResult, docs);
    const trace = ["no LLM API configured -> deterministic SQL + pgvector fallback"];

    await logAudit(
      question,
      "FALLBACK",
      sqlResult?.sql ?? sql,
      sqlResult?.rowCount ?? 0,
      docs.length,
      latencyMs,
      "deterministic-fallback",
    );

    return {
      answer,
      route: "FALLBACK",
      providerUsed: "deterministic-fallback",
      modelUsed: "sql+pgvector-fallback",
      failoverTrace: trace,
      latencyMs,
      sqlResult,
      sqlError,
      citations: docs.map((d) => ({
        doc_id: d.doc_id,
        doc_type: d.doc_type,
        title: d.title,
        excerpt: d.content.slice(0, 220),
        rrf_score: Number(d.rrf_score.toFixed(4)),
      })),
      chartSpec,
      followUps: [
        "Which sub-categories have negative profit margins due to discounting?",
        "Compare APAC vs EU revenue and profit across 2011 to 2014",
        "Who are the top 10 VIP customers and what segments drive them?",
      ],
    };
  }

  // Stage 1: Route & Plan SQL via Multi-Provider Failover (Gemini -> Groq -> OpenRouter/OpenAI -> Ollama)
  let plan: PlannerOutput;
  let providerUsed = "deterministic-fallback";
  let modelUsed = "sql+pgvector-fallback";

  const plannerPrompt = `
${WAREHOUSE_SCHEMA_PROMPT}

${contextHint ? `ACTIVE DASHBOARD CONTEXT: ${contextHint}\n` : ""}
USER QUESTION: "${question}"

Decide the retrieval route:
- "HYBRID": needs both exact SQL numbers AND semantic warehouse narratives (default for most "why", comparison, or executive questions).
- "TEXT_TO_SQL": pure numeric aggregation/ranking question.
- "VECTOR_RAG": pure glossary, architecture, or qualitative policy question where SQL is unnecessary.

Return ONLY raw JSON:
{
  "route": "HYBRID" | "TEXT_TO_SQL" | "VECTOR_RAG",
  "sql": "SELECT ... FROM marts.... LIMIT 15" or null,
  "chartSpec": {
    "type": "bar" | "line" | "table" | "none",
    "xKey": "column_name_for_x_axis",
    "yKey": "primary_numeric_column",
    "secondaryYKey": "optional_second_numeric_column",
    "title": "Short Chart Title"
  },
  "reasoning": "one concise sentence"
}
`;

  const planCall = await generateWithFailover(plannerPrompt);
  allTraces.push(...planCall.failoverTrace.map((t) => `[plan] ${t}`));

  if (planCall.result) {
    providerUsed = planCall.result.provider;
    modelUsed = planCall.result.model;
    try {
      plan = JSON.parse(stripJsonFences(planCall.result.text)) as PlannerOutput;
    } catch {
      const fb = buildFallbackSql(question);
      plan = {
        route: "HYBRID",
        sql: fb.sql,
        chartSpec: fb.chartSpec,
        reasoning: "JSON parse fallback analytical plan",
      };
    }
  } else {
    const fb = buildFallbackSql(question);
    plan = {
      route: "HYBRID",
      sql: fb.sql,
      chartSpec: fb.chartSpec,
      reasoning: "All LLMs unavailable — fallback analytical query plan",
    };
  }

  // Stage 2: Execute Read-Only SQL (with 1x Self-Correction Loop!) + await pgvector docs
  let sqlResult: SafeSqlResult | null = null;
  let sqlError: string | null = null;

  if (plan.sql && plan.route !== "VECTOR_RAG") {
    try {
      sqlResult = await executeReadOnlySql(plan.sql);
    } catch (firstErr) {
      const errMsg = firstErr instanceof Error ? firstErr.message : String(firstErr);
      if (!errMsg.startsWith("Guardrail blocked")) {
        const repairCall = await generateWithFailover(`
${WAREHOUSE_SCHEMA_PROMPT}
The previous PostgreSQL query failed with error:
"${errMsg}"

Failed SQL:
${plan.sql}

Fix the SQL query so it executes cleanly against the \`marts\` schema. Return ONLY the corrected SQL string, no markdown, no explanation.
`);
        if (repairCall.result) {
          try {
            sqlResult = await executeReadOnlySql(repairCall.result.text);
          } catch (secondErr) {
            sqlError = secondErr instanceof Error ? secondErr.message : String(secondErr);
          }
        } else {
          sqlError = errMsg;
        }
      } else {
        sqlError = errMsg;
      }
    }
  }

  const { docs } = await vectorPromise;

  // Stage 3: Grounded Synthesis via Multi-Provider Failover
  // Skip redundant LLM retry if Stage 1 already exhausted all providers
  let answer = "";
  let followUps: string[] = [
    "Which sub-categories lose money when discounts exceed 20%?",
    "Break down Q4 2014 performance by market and category",
    "Which top products have the highest profit margin?",
  ];

  if (!planCall.result) {
    providerUsed = "deterministic-fallback";
    modelUsed = "sql+pgvector-fallback";
    answer = summarizeDeterministic(question, sqlResult, docs);
  } else {
    const synthesisPrompt = `
You are the Executive Retail Analytics Copilot for a PostgreSQL Global Superstore Data Warehouse ($12.6M revenue, 51,290 order lines, 2011–2014).

USER QUESTION: "${question}"
RETRIEVAL ROUTE: ${plan.route}

LIVE SQL DATA (${sqlResult ? `${sqlResult.rowCount} rows in ${sqlResult.executionMs}ms` : "none"}):
${sqlResult ? JSON.stringify(sqlResult.rows.slice(0, 20)) : sqlError ? `SQL Error: ${sqlError}` : "No SQL executed"}

RETRIEVED PGVECTOR + FTS WAREHOUSE DOCUMENTS:
${docs.map((d, i) => `[Doc ${i + 1}: ${d.title}] ${d.content}`).join("\n")}

INSTRUCTIONS:
- Answer concisely and decisively like a senior retail VP / data scientist.
- Use ONLY numbers present in the SQL data or retrieved documents above. Never invent figures.
- Format currency neatly (e.g., $1.24M, $42,500) and highlight key takeaways with short markdown bullets.
- Mention actionable business recommendations when relevant (pricing, discounting, inventory, or market focus).
- Also return 3 crisp follow-up questions the user might ask next.

Return ONLY valid JSON:
{
  "answer": "markdown formatted executive answer",
  "followUps": ["question 1", "question 2", "question 3"]
}
`;

    const synthCall = await generateWithFailover(synthesisPrompt);
    allTraces.push(...synthCall.failoverTrace.map((t) => `[synth] ${t}`));

    if (synthCall.result) {
      providerUsed = synthCall.result.provider;
      modelUsed = synthCall.result.model;
      try {
        const parsed = JSON.parse(stripJsonFences(synthCall.result.text)) as {
          answer?: string;
          followUps?: string[];
        };
        answer = parsed.answer || summarizeDeterministic(question, sqlResult, docs);
        if (Array.isArray(parsed.followUps) && parsed.followUps.length > 0) {
          followUps = parsed.followUps.slice(0, 3);
        }
      } catch {
        // If provider returned clean plain text instead of JSON, use it directly
        answer = synthCall.result.text || summarizeDeterministic(question, sqlResult, docs);
      }
    } else {
      providerUsed = "deterministic-fallback";
      modelUsed = "sql+pgvector-fallback";
      answer = summarizeDeterministic(question, sqlResult, docs);
    }
  }

  const finalRoute = providerUsed === "deterministic-fallback" ? "FALLBACK" : plan.route;
  const latencyMs = Math.round(performance.now() - started);

  await logAudit(
    question,
    finalRoute,
    sqlResult?.sql ?? plan.sql ?? null,
    sqlResult?.rowCount ?? 0,
    docs.length,
    latencyMs,
    `${providerUsed}:${modelUsed}`,
  );

  return {
    answer,
    route: finalRoute,
    providerUsed,
    modelUsed,
    failoverTrace: allTraces,
    latencyMs,
    sqlResult,
    sqlError,
    citations: docs.map((d) => ({
      doc_id: d.doc_id,
      doc_type: d.doc_type,
      title: d.title,
      excerpt: d.content.slice(0, 220),
      rrf_score: Number(d.rrf_score.toFixed(4)),
    })),
    chartSpec: plan.chartSpec ?? { type: "none" },
    followUps,
  };
}
