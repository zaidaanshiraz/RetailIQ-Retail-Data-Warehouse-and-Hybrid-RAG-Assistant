"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bot,
  ChevronDown,
  ChevronUp,
  Code2,
  Database,
  FileSearch,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { useCopilot } from "@/components/ai/CopilotContext";
import { MarkdownAnswer } from "@/components/ai/MarkdownAnswer";
import { BarValueChart } from "@/components/charts/BarValueChart";
import { LineTrendChart } from "@/components/charts/LineTrendChart";
import type { CopilotResponse } from "@/lib/rag/copilot";

type DrawerMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  payload?: CopilotResponse;
};

const QUICK_PROMPTS = [
  "Which sub-categories are losing money due to heavy discounts?",
  "Compare APAC vs EU revenue and profit margin from 2011 to 2014",
  "Who are the top 5 Corporate customers by profit?",
];

export function CopilotDrawer() {
  const { isOpen, pendingPrompt, contextHint, closeCopilot, clearPendingPrompt } = useCopilot();
  const [messages, setMessages] = useState<DrawerMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [expandedSqlId, setExpandedSqlId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const askQuestion = useCallback(async (questionText: string, hint?: string | null) => {
    const trimmed = questionText.trim();
    if (!trimmed) return;

    const userMsg: DrawerMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      const resp = await fetch("/api/ai/copilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: trimmed, contextHint: hint || undefined }),
      });
      const data = (await resp.json()) as CopilotResponse & { error?: string };

      if (!resp.ok) {
        throw new Error(data.error || "Failed to reach AI Copilot");
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: data.answer,
          payload: data,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "assistant",
          content: err instanceof Error ? err.message : "Could not process question.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen && pendingPrompt) {
      const promptToSend = pendingPrompt;
      const hintToSend = contextHint;
      clearPendingPrompt();
      askQuestion(promptToSend, hintToSend);
    }
  }, [isOpen, pendingPrompt, contextHint, clearPendingPrompt, askQuestion]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-xs"
        onClick={closeCopilot}
      />

      <aside className="relative z-10 flex h-full w-full max-w-xl flex-col border-l border-slate-800 bg-[#0b1120] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-500 text-white shadow-lg shadow-indigo-500/20">
              <Sparkles className="size-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">Warehouse AI Copilot</h2>
              <p className="text-xs text-slate-400">
                Hybrid RAG · pgvector HNSW + Read-Only Text-to-SQL
              </p>
            </div>
          </div>
          <button
            aria-label="Close Copilot"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
            onClick={closeCopilot}
            type="button"
          >
            <X className="size-5" />
          </button>
        </div>

        {/* Messages */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {messages.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-400">
                <Bot className="size-4" />
                Ask the Data Warehouse
              </div>
              <p className="mt-2 text-sm leading-6 text-slate-300">
                Query all 51,290 Global Superstore order lines in plain English. Every response is
                grounded with live read-only SQL execution and pgvector semantic citations.
              </p>
              <div className="mt-4 flex flex-col gap-2">
                {QUICK_PROMPTS.map((q) => (
                  <button
                    className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2.5 text-left text-xs text-slate-300 transition hover:border-indigo-500/50 hover:bg-indigo-500/10 hover:text-white"
                    key={q}
                    onClick={() => askQuestion(q)}
                    type="button"
                  >
                    &ldquo;{q}&rdquo;
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {messages.map((msg) => (
            <div
              className={`flex flex-col gap-2 ${msg.role === "user" ? "items-end" : "items-start"}`}
              key={msg.id}
            >
              <div
                className={`max-w-[95%] rounded-2xl px-4 py-3 text-sm leading-6 ${
                  msg.role === "user"
                    ? "bg-indigo-600 text-white"
                    : "border border-slate-800 bg-slate-900/90 text-slate-200"
                }`}
              >
                {msg.role === "assistant" ? (
                  <MarkdownAnswer content={msg.content} />
                ) : (
                  <div className="whitespace-pre-wrap">{msg.content}</div>
                )}

                {msg.payload ? (
                  <div className="mt-3 space-y-3 border-t border-slate-800 pt-3">
                    {/* Telemetry pills */}
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2.5 py-0.5 font-medium text-indigo-300">
                        <Sparkles className="size-3" /> {msg.payload.route}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/15 px-2.5 py-0.5 font-mono text-violet-200">
                        {msg.payload.providerUsed}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2.5 py-0.5 text-slate-300">
                        {msg.payload.latencyMs}ms
                      </span>
                      {msg.payload.sqlResult ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-emerald-300">
                          <Database className="size-3" /> {msg.payload.sqlResult.rowCount} rows
                        </span>
                      ) : null}
                      {msg.payload.citations.length > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-cyan-500/15 px-2.5 py-0.5 text-cyan-300">
                          <FileSearch className="size-3" /> {msg.payload.citations.length} RAG docs
                        </span>
                      ) : null}
                    </div>

                    {/* Inline auto-chart */}
                    {msg.payload.sqlResult &&
                    msg.payload.sqlResult.rows.length > 1 &&
                    msg.payload.chartSpec.type !== "none" &&
                    msg.payload.chartSpec.xKey &&
                    msg.payload.chartSpec.yKey ? (
                      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                        <p className="mb-2 text-xs font-medium text-slate-400">
                          {msg.payload.chartSpec.title ?? "Query Visualization"}
                        </p>
                        {msg.payload.chartSpec.type === "line" ? (
                          <LineTrendChart
                            data={msg.payload.sqlResult.rows.map((r) => ({
                              period: String(r[msg.payload!.chartSpec.xKey!] ?? ""),
                              sales: Number(r[msg.payload!.chartSpec.yKey!] ?? 0),
                              profit: msg.payload!.chartSpec.secondaryYKey
                                ? Number(r[msg.payload!.chartSpec.secondaryYKey] ?? 0)
                                : undefined,
                            }))}
                            height={180}
                          />
                        ) : (
                          <BarValueChart
                            color="#6366f1"
                            data={msg.payload.sqlResult.rows.slice(0, 8).map((r) => ({
                              name: String(r[msg.payload!.chartSpec.xKey!] ?? "").slice(0, 18),
                              value: Number(r[msg.payload!.chartSpec.yKey!] ?? 0),
                            }))}
                            height={180}
                          />
                        )}
                      </div>
                    ) : null}

                    {/* Expandable SQL */}
                    {msg.payload.sqlResult?.sql ? (
                      <div>
                        <button
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 transition hover:text-indigo-300"
                          onClick={() =>
                            setExpandedSqlId(expandedSqlId === msg.id ? null : msg.id)
                          }
                          type="button"
                        >
                          <Code2 className="size-3.5" />
                          {expandedSqlId === msg.id ? "Hide Executed SQL" : "Inspect Executed SQL"}
                          {expandedSqlId === msg.id ? (
                            <ChevronUp className="size-3.5" />
                          ) : (
                            <ChevronDown className="size-3.5" />
                          )}
                        </button>
                        {expandedSqlId === msg.id ? (
                          <pre className="mt-2 overflow-x-auto rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] leading-5 text-cyan-300">
                            {msg.payload.sqlResult.sql}
                          </pre>
                        ) : null}
                      </div>
                    ) : null}

                    {/* Follow-up suggestions */}
                    {msg.payload.followUps?.length ? (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {msg.payload.followUps.slice(0, 2).map((f) => (
                          <button
                            className="rounded-lg border border-slate-800 bg-slate-950/60 px-2.5 py-1 text-left text-[11px] text-slate-300 transition hover:border-indigo-500/40 hover:text-white"
                            key={f}
                            onClick={() => askQuestion(f)}
                            type="button"
                          >
                            → {f}
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>
          ))}

          {loading ? (
            <div className="flex items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-3 text-xs text-slate-300">
              <span className="size-2 animate-ping rounded-full bg-indigo-400" />
              Running Hybrid RAG (pgvector HNSW + read-only SQL)…
            </div>
          ) : null}
          <div ref={bottomRef} />
        </div>

        {/* Input */}
        <form
          className="border-t border-slate-800 bg-slate-950/70 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            askQuestion(input);
          }}
        >
          <div className="flex items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-900 px-3 py-2 focus-within:border-indigo-500">
            <input
              className="flex-1 bg-transparent text-sm text-white placeholder-slate-500 focus:outline-none"
              disabled={loading}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about revenue, margins, discounts, regions..."
              type="text"
              value={input}
            />
            <button
              className="inline-flex size-8 items-center justify-center rounded-lg bg-indigo-600 text-white transition hover:bg-indigo-500 disabled:opacity-40"
              disabled={loading || !input.trim()}
              type="submit"
            >
              <Send className="size-4" />
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
}
