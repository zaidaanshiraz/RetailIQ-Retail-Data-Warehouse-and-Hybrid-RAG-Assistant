"use client";

import { Sparkles } from "lucide-react";
import { useCopilot } from "@/components/ai/CopilotContext";

type ChartCardProps = {
  title: string;
  eyebrow?: string;
  subtitle?: string;
  aiPrompt?: string;
  children: React.ReactNode;
};

export function ChartCard({
  title,
  eyebrow,
  subtitle,
  aiPrompt,
  children,
}: ChartCardProps) {
  const { openCopilot } = useCopilot();

  return (
    <section className="rounded-2xl border border-slate-800/80 bg-slate-900/65 p-5 shadow-lg shadow-black/20 backdrop-blur-sm transition hover:border-slate-700/80">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          {eyebrow ? (
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-indigo-400">
              {eyebrow}
            </p>
          ) : null}
          <h3 className="mt-0.5 text-base font-semibold text-white">{title}</h3>
          {subtitle ? <p className="mt-1 text-xs text-slate-400">{subtitle}</p> : null}
        </div>
        {aiPrompt ? (
          <button
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-950/70 px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:border-indigo-500/50 hover:bg-indigo-500/15 hover:text-indigo-200"
            onClick={() => openCopilot(aiPrompt, `Chart: ${title}`)}
            title="Ask AI Copilot to explain this chart"
            type="button"
          >
            <Sparkles className="size-3 text-cyan-400" />
            Explain
          </button>
        ) : null}
      </div>
      {children}
    </section>
  );
}
