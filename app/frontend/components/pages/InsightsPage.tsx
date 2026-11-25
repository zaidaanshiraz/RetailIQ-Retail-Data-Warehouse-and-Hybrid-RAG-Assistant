"use client";

import { AlertTriangle, Flame, Sparkles, TrendingUp } from "lucide-react";
import { useCopilot } from "@/components/ai/CopilotContext";
import { ChartCard } from "@/components/cards/ChartCard";
import { BarValueChart } from "@/components/charts/BarValueChart";
import { PageHeader } from "@/components/layout/PageHeader";
import { ChartSkeleton, ErrorBanner, PageSpinner } from "@/components/LoadingState";
import { useApiData } from "@/components/pages/useApiData";
import { compactCurrency } from "@/lib/format";

type InsightsApiPayload = {
  executiveBrief: {
    headline: string;
    summary: string;
    recommendations: Array<{
      title: string;
      impact: string;
      severity: "critical" | "warning" | "opportunity";
    }>;
    generatedBy: string;
  };
  marginAlerts: Array<{
    sub_category: string;
    category: string;
    revenue: number;
    profit: number;
    margin_pct: number;
    avg_discount_pct: number;
  }>;
  discountCliff: Array<{
    bucket: string;
    orders: number;
    revenue: number;
    profit: number;
    margin_pct: number;
  }>;
  lossProducts: Array<{
    product_name: string;
    category: string;
    sub_category: string;
    revenue: number;
    profit: number;
    avg_discount_pct: number;
  }>;
  marketGrowth: Array<{
    market: string;
    rev_2011: number;
    rev_2014: number;
    growth_pct: number;
    total_profit: number;
  }>;
};

const severityStyles = {
  critical: "border-rose-500/40 bg-rose-500/10 text-rose-200",
  warning: "border-amber-500/40 bg-amber-500/10 text-amber-200",
  opportunity: "border-emerald-500/40 bg-emerald-500/10 text-emerald-200",
};

export function InsightsPage() {
  const { data, isLoading, error } = useApiData<InsightsApiPayload>("/api/ai/insights");
  const { openCopilot } = useCopilot();

  if (isLoading && !data) {
    return <PageSpinner />;
  }

  return (
    <>
      <PageHeader
        actions={
          <button
            className="inline-flex items-center gap-2 rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-3.5 py-2 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/25"
            onClick={() =>
              openCopilot(
                "Give me a concrete pricing and discount remediation plan for our worst loss-making sub-categories and products.",
                "Page: Live AI Insights & Margin Bleed Diagnostics",
              )
            }
            type="button"
          >
            <Sparkles className="size-3.5 text-cyan-300" />
            Generate Remediation Plan
          </button>
        }
        description="Live SQL anomaly diagnostics & Gemini executive synthesis detecting margin erosion, discount cliffs, and regional growth leaders directly from marts.fact_sales."
        eyebrow="05 · Live AI Diagnostics"
        title="AI Insights & Anomaly Radar"
      />

      {error ? <ErrorBanner message={error} /> : null}

      {/* Executive AI Brief */}
      {data?.executiveBrief ? (
        <section className="mt-6 rounded-2xl border border-indigo-500/30 bg-gradient-to-br from-indigo-950/60 via-slate-900/90 to-slate-900/90 p-6 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/20 px-3 py-1 text-[11px] font-semibold text-indigo-300">
              <Sparkles className="size-3.5" />
              Live Warehouse Synthesis
            </span>
            <span className="font-mono text-[11px] text-slate-400">
              Engine: {data.executiveBrief.generatedBy}
            </span>
          </div>

          <h3 className="mt-4 text-xl font-bold text-white">
            {data.executiveBrief.headline}
          </h3>
          <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-300">
            {data.executiveBrief.summary}
          </p>

          <div className="mt-5 grid gap-3 lg:grid-cols-3">
            {data.executiveBrief.recommendations.map((rec) => (
              <article
                className={`rounded-xl border p-4 ${severityStyles[rec.severity] ?? severityStyles.warning}`}
                key={rec.title}
              >
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider">
                  {rec.severity === "critical" ? (
                    <Flame className="size-3.5" />
                  ) : rec.severity === "warning" ? (
                    <AlertTriangle className="size-3.5" />
                  ) : (
                    <TrendingUp className="size-3.5" />
                  )}
                  {rec.severity}
                </div>
                <p className="mt-2 text-sm font-semibold text-white">{rec.title}</p>
                <p className="mt-1 text-xs leading-5 opacity-90">{rec.impact}</p>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {/* Discount Cliff & Margin Bleed Charts */}
      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <ChartCard
          aiPrompt="Explain the discount elasticity cliff: why does profit collapse when discounts exceed 20%?"
          eyebrow="Discount Elasticity"
          subtitle="Net profit ($) across promotional discount bands — red indicates loss-making tiers"
          title="Profit Impact by Discount Tier"
        >
          {isLoading ? (
            <ChartSkeleton />
          ) : (
            <BarValueChart
              colorBySign
              data={(data?.discountCliff ?? []).map((b) => ({
                name: b.bucket,
                value: b.profit,
              }))}
            />
          )}
        </ChartCard>

        <ChartCard
          aiPrompt="Rank our global markets by 2011 to 2014 revenue growth percentage and net profit."
          eyebrow="Regional Velocity"
          subtitle="4-year cumulative revenue expansion (2011 → 2014)"
          title="Market Growth Rate (%)"
        >
          {isLoading ? (
            <ChartSkeleton />
          ) : (
            <BarValueChart
              color="#14b8a6"
              data={(data?.marketGrowth ?? []).map((m) => ({
                name: m.market,
                value: m.growth_pct,
              }))}
              valueFormatter={(v) => `${v.toFixed(1)}%`}
            />
          )}
        </ChartCard>
      </div>

      {/* Worst Margin Bleed Products Table */}
      <div className="mt-6">
        <ChartCard
          aiPrompt="Investigate the top 6 worst loss-making products. Are they concentrated in a specific market or driven by excessive discounting?"
          eyebrow="Margin Erosion Table"
          subtitle="Live SQL query over marts.fact_sales identifying highest net dollar losses"
          title="Top Margin-Bleed Products Requiring Repricing"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-xs uppercase tracking-wider text-slate-400">
                  <th className="pb-3 pr-4">Product Name</th>
                  <th className="pb-3 pr-4">Category</th>
                  <th className="pb-3 pr-4 text-right">Revenue</th>
                  <th className="pb-3 pr-4 text-right">Net Profit</th>
                  <th className="pb-3 text-right">Avg Discount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {(data?.lossProducts ?? []).map((item) => (
                  <tr className="transition hover:bg-slate-800/40" key={item.product_name}>
                    <td className="py-3 pr-4 font-medium text-slate-200">
                      {item.product_name}
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-400">
                      {item.category} · {item.sub_category}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono text-slate-300">
                      {compactCurrency(item.revenue)}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono font-semibold text-rose-400">
                      {compactCurrency(item.profit)}
                    </td>
                    <td className="py-3 text-right font-mono text-amber-300">
                      {item.avg_discount_pct.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ChartCard>
      </div>
    </>
  );
}
