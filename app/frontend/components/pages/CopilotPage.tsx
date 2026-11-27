"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Bot,
  CheckCircle2,
  Code2,
  Cpu,
  Database,
  FileSearch,
  History,
  Send,
  ShieldCheck,
  Sparkles,
  Table2,
} from "lucide-react";
import { BarValueChart } from "@/components/charts/BarValueChart";
import { LineTrendChart } from "@/components/charts/LineTrendChart";
import { MarkdownAnswer } from "@/components/ai/MarkdownAnswer";
import { PageHeader } from "@/components/layout/PageHeader";
import type { CopilotResponse } from "@/lib/rag/copilot";

type CopilotStatus = {
  indexedDocuments: number;
  geminiConfigured: boolean;
  model: string;
  recentQueries: Array<{
    id: number;
    question: string;
    route: string;
    sql_row_count: number;
    vector_doc_count: number;
    latency_ms: number;
    model_used: string;
  }>;
};

const DEMO_PROMPTS = [
  {
    tag: "Margin Bleed · Hybrid",
    question: "Which sub-categories are losing money due to heavy discounting, and how much profit are we losing?",
  },
  {
    tag: "Market Comparison · SQL",
    question: "Compare APAC, EU, and US revenue, profit, and profit margin across 2011 to 2014",
  },
  {
    tag: "VIP Accounts · Hybrid",
    question: "Who are the top 8 Corporate customers by revenue and what is their profit margin?",
  },
  {
    tag: "Seasonality · SQL",
    question: "Show quarterly revenue and profit trends for 2014 — why is Q4 the strongest?",
  },
  {
    tag: "KPI Glossary · Vector RAG",
    question: "Explain the star schema architecture and how profit margin and discounts are defined in this warehouse",
  },
];

export function CopilotPage() {
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<CopilotResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<CopilotStatus | null>(null);
  const [activeTab, setActiveTab] = useState<"chart" | "table" | "sql">("chart");

  const loadStatus = useCallback(() => {
    fetch("/api/ai/copilot")
      .then((r) => r.json())
      .then((d: CopilotStatus) => setStatus(d))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  async function handleAsk(promptOverride?: string) {
    const q = (promptOverride ?? question).trim();
    if (!q) return;
    setQuestion(q);
    setLoading(true);
    setError(null);

    try {
      const resp = await fetch("/api/ai/copilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q }),
      });
      const data = (await resp.json()) as CopilotResponse & { error?: string };
      if (!resp.ok) {
        throw new Error(data.error || "Copilot request failed");
      }
      setResult(data);
      setActiveTab(
        data.sqlResult && data.sqlResult.rows.length > 1 && data.chartSpec.type !== "none"
          ? "chart"
          : data.sqlResult && data.sqlResult.rows.length > 0
            ? "table"
            : "sql",
      );
      loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to query Hybrid RAG");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <PageHeader
        actions={
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-slate-300">
              <Database className="size-3.5 text-cyan-400" />
              {status?.indexedDocuments ?? "—"} pgvector Docs
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-slate-300">
              <Cpu className="size-3.5 text-indigo-400" />
              {status?.model ?? "Gemini 2.5 Flash"}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-emerald-300">
              <ShieldCheck className="size-3.5" />
              Read-Only SQL Guard
            </span>
          </div>
        }
        description="Ask natural-language business questions across all 51,290 order lines. Combines Guardrailed Text-to-SQL (exact warehouse math) with PostgreSQL pgvector HNSW + Full-Text RRF semantic retrieval."
        eyebrow="Hybrid Agentic RAG Workbench"
        title="RetailIQ AI Copilot"
      />

      {/* Query Input Bar */}
      <section className="mt-6 rounded-2xl border border-slate-800 bg-slate-900/75 p-5 shadow-xl">
        <form
          className="flex flex-col gap-3 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            handleAsk();
          }}
        >
          <div className="flex flex-1 items-center gap-3 rounded-xl border border-slate-700 bg-slate-950/90 px-4 py-3 focus-within:border-indigo-500">
            <Sparkles className="size-4 shrink-0 text-cyan-400" />
            <input
              className="w-full bg-transparent text-sm text-white placeholder-slate-500 focus:outline-none"
              disabled={loading}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask anything about sales, profit margins, discount cliffs, VIP customers, or markets..."
              type="text"
              value={question}
            />
          </div>
          <button
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-900/40 transition hover:brightness-110 disabled:opacity-50"
            disabled={loading || !question.trim()}
            type="submit"
          >
            {loading ? (
              <>
                <span className="size-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                Analyzing…
              </>
            ) : (
              <>
                <Send className="size-4" />
                Run Hybrid RAG
              </>
            )}
          </button>
        </form>

        {/* Curated Demo Prompts */}
        <div className="mt-4 flex flex-wrap gap-2">
          {DEMO_PROMPTS.map((item) => (
            <button
              className="group rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-left transition hover:border-indigo-500/50 hover:bg-indigo-500/10"
              disabled={loading}
              key={item.question}
              onClick={() => handleAsk(item.question)}
              type="button"
            >
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-indigo-400">
                {item.tag}
              </span>
              <span className="mt-0.5 block max-w-xs truncate text-xs text-slate-300 group-hover:text-white">
                {item.question}
              </span>
            </button>
          ))}
        </div>
      </section>

      {error ? (
        <div className="mt-5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300">
          {error}
        </div>
      ) : null}

      {/* Main Results Grid */}
      {result ? (
        <div className="mt-6 grid gap-6 xl:grid-cols-[1.5fr_1fr]">
          {/* Left Column: Grounded Answer + Visualization / SQL / Table */}
          <div className="space-y-6">
            {/* Answer Card */}
            <section className="rounded-2xl border border-indigo-500/30 bg-slate-900/80 p-6 shadow-xl">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <Bot className="size-4 text-indigo-400" />
                  <span className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
                    Grounded Executive Answer
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="rounded-full bg-indigo-500/20 px-2.5 py-0.5 font-semibold text-indigo-200">
                    Route: {result.route}
                  </span>
                  <span className="rounded-full bg-violet-500/20 px-2.5 py-0.5 font-mono text-violet-200">
                    AI: {result.providerUsed}
                  </span>
                  <span className="rounded-full bg-slate-800 px-2.5 py-0.5 font-mono text-slate-300">
                    {result.latencyMs}ms
                  </span>
                  {result.sqlResult ? (
                    <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-emerald-300">
                      SQL: {result.sqlResult.rowCount} rows ({result.sqlResult.executionMs}ms)
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="mt-4">
                <MarkdownAnswer content={result.answer} />
              </div>

              {result.followUps.length > 0 ? (
                <div className="mt-5 border-t border-slate-800 pt-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Suggested Follow-Up Questions
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {result.followUps.map((f) => (
                      <button
                        className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-1.5 text-xs text-slate-300 transition hover:border-cyan-500/50 hover:text-white"
                        key={f}
                        onClick={() => handleAsk(f)}
                        type="button"
                      >
                        → {f}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </section>

            {/* SQL / Chart / Data Inspector */}
            {result.sqlResult || result.sqlError ? (
              <section className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                  <h3 className="text-sm font-semibold text-white">
                    {result.chartSpec.title || "Warehouse SQL Result"}
                  </h3>
                  <div className="flex items-center gap-1 rounded-lg bg-slate-950 p-1 text-xs">
                    <button
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition ${
                        activeTab === "chart"
                          ? "bg-indigo-600 text-white"
                          : "text-slate-400 hover:text-white"
                      }`}
                      onClick={() => setActiveTab("chart")}
                      type="button"
                    >
                      <Sparkles className="size-3" /> Chart
                    </button>
                    <button
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition ${
                        activeTab === "table"
                          ? "bg-indigo-600 text-white"
                          : "text-slate-400 hover:text-white"
                      }`}
                      onClick={() => setActiveTab("table")}
                      type="button"
                    >
                      <Table2 className="size-3" /> Table
                    </button>
                    <button
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition ${
                        activeTab === "sql"
                          ? "bg-indigo-600 text-white"
                          : "text-slate-400 hover:text-white"
                      }`}
                      onClick={() => setActiveTab("sql")}
                      type="button"
                    >
                      <Code2 className="size-3" /> Executed SQL
                    </button>
                  </div>
                </div>

                {result.sqlError ? (
                  <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                    {result.sqlError}
                  </p>
                ) : null}

                {activeTab === "chart" &&
                result.sqlResult &&
                result.sqlResult.rows.length > 0 &&
                result.chartSpec.xKey &&
                result.chartSpec.yKey ? (
                  result.chartSpec.type === "line" ? (
                    <LineTrendChart
                      data={result.sqlResult.rows.map((r) => ({
                        period: String(r[result.chartSpec.xKey!] ?? ""),
                        sales: Number(r[result.chartSpec.yKey!] ?? 0),
                        profit: result.chartSpec.secondaryYKey
                          ? Number(r[result.chartSpec.secondaryYKey] ?? 0)
                          : undefined,
                      }))}
                      height={300}
                    />
                  ) : (
                    <BarValueChart
                      color="#6366f1"
                      colorBySign={result.chartSpec.yKey.toLowerCase().includes("profit")}
                      data={result.sqlResult.rows.slice(0, 12).map((r) => ({
                        name: String(r[result.chartSpec.xKey!] ?? "").slice(0, 22),
                        value: Number(r[result.chartSpec.yKey!] ?? 0),
                      }))}
                      height={300}
                    />
                  )
                ) : null}

                {activeTab === "table" && result.sqlResult ? (
                  <div className="max-h-80 overflow-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-800 text-slate-400">
                          {result.sqlResult.columns.map((col) => (
                            <th className="pb-2 pr-4 font-mono uppercase" key={col}>
                              {col}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {result.sqlResult.rows.map((row, idx) => (
                          <tr className="hover:bg-slate-800/40" key={idx}>
                            {result.sqlResult!.columns.map((col) => (
                              <td className="py-2 pr-4 font-mono text-slate-200" key={col}>
                                {typeof row[col] === "number"
                                  ? Number(row[col]).toLocaleString("en-US")
                                  : String(row[col] ?? "")}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}

                {activeTab === "sql" && result.sqlResult ? (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-xs text-emerald-400">
                      <CheckCircle2 className="size-3.5" />
                      Validated Read-Only Query · Executed in `BEGIN TRANSACTION READ ONLY` ({result.sqlResult.executionMs}ms)
                    </div>
                    <pre className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950 p-4 font-mono text-xs leading-6 text-cyan-300">
                      {result.sqlResult.sql}
                    </pre>
                  </div>
                ) : null}
              </section>
            ) : null}
          </div>

          {/* Right Column: pgvector Citations + Guardrail Telemetry */}
          <div className="space-y-6">
            <section className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-violet-300">
                  <Cpu className="size-4" />
                  Multi-API Failover Trace
                </span>
                <span className="font-mono text-[10px] text-emerald-300">
                  {result.providerUsed}
                </span>
              </div>
              <ul className="mt-3 space-y-1.5 font-mono text-[11px]">
                {(result.failoverTrace ?? []).map((step, i) => {
                  const isOk = step.endsWith("OK");
                  const isFallback = step.toLowerCase().includes("deterministic");
                  return (
                    <li
                      className={`rounded-lg border px-2.5 py-1.5 ${
                        isOk
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                          : isFallback
                            ? "border-amber-500/30 bg-amber-500/10 text-amber-200"
                            : "border-slate-800 bg-slate-950/70 text-slate-300"
                      }`}
                      key={`${step}-${i}`}
                    >
                      {step}
                    </li>
                  );
                })}
              </ul>
            </section>

            <section className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-300">
                  <FileSearch className="size-4" />
                  Retrieved pgvector Citations
                </span>
                <span className="font-mono text-[11px] text-slate-500">Hybrid RRF</span>
              </div>

              <div className="mt-4 space-y-3">
                {result.citations.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No vector documents retrieved yet. Run the ETL pipeline (`python etl/run_pipeline.py`) to populate `marts.knowledge_documents`.
                  </p>
                ) : (
                  result.citations.map((doc) => (
                    <article
                      className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5"
                      key={doc.doc_id}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded bg-indigo-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-indigo-300">
                          {doc.doc_type}
                        </span>
                        <span className="font-mono text-[10px] text-cyan-400">
                          RRF {doc.rrf_score}
                        </span>
                      </div>
                      <h4 className="mt-2 text-xs font-semibold text-white">{doc.title}</h4>
                      <p className="mt-1 text-xs leading-5 text-slate-400">{doc.excerpt}</p>
                    </article>
                  ))
                )}
              </div>
            </section>
          </div>
        </div>
      ) : null}

      {/* Audit Log Trail */}
      {status && status.recentQueries.length > 0 ? (
        <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
            <History className="size-4 text-indigo-400" />
            Recent AI Copilot Audit Log (`marts.ai_query_logs`)
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-500">
                  <th className="pb-2 pr-4">Question</th>
                  <th className="pb-2 pr-4">Route</th>
                  <th className="pb-2 pr-4">SQL Rows</th>
                  <th className="pb-2 pr-4">RAG Docs</th>
                  <th className="pb-2 text-right">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {status.recentQueries.map((log) => (
                  <tr
                    className="cursor-pointer transition hover:bg-slate-800/40"
                    key={log.id}
                    onClick={() => handleAsk(log.question)}
                  >
                    <td className="max-w-md truncate py-2.5 pr-4 text-slate-200">
                      {log.question}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-indigo-300">{log.route}</td>
                    <td className="py-2.5 pr-4 font-mono text-slate-400">{log.sql_row_count}</td>
                    <td className="py-2.5 pr-4 font-mono text-cyan-300">{log.vector_doc_count}</td>
                    <td className="py-2.5 text-right font-mono text-slate-400">
                      {Math.round(log.latency_ms)}ms
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </>
  );
}
