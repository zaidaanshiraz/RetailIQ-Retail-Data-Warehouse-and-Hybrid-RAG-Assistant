"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Filter, RotateCcw, Sparkles } from "lucide-react";
import { ChartCard } from "@/components/cards/ChartCard";
import { KpiGrid } from "@/components/cards/KpiGrid";
import { BarValueChart } from "@/components/charts/BarValueChart";
import { LineTrendChart } from "@/components/charts/LineTrendChart";
import { PageHeader } from "@/components/layout/PageHeader";
import { ChartSkeleton, ErrorBanner, PageSpinner } from "@/components/LoadingState";
import { useApiData } from "@/components/pages/useApiData";
import type { OverviewPayload } from "@/types/dashboard";

const YEARS = ["ALL", "2011", "2012", "2013", "2014"] as const;
const MARKETS = ["ALL", "APAC", "EU", "US", "LATAM", "Africa", "EMEA", "Canada"] as const;

export function OverviewPage() {
  const [year, setYear] = useState<string>("ALL");
  const [market, setMarket] = useState<string>("ALL");

  const params = new URLSearchParams();
  if (year !== "ALL") params.set("year", year);
  if (market !== "ALL") params.set("market", market);
  const queryUrl = params.toString() ? `/api/overview?${params.toString()}` : "/api/overview";

  const { data, isLoading, error } = useApiData<OverviewPayload>(queryUrl);

  if (isLoading && !data) {
    return <PageSpinner />;
  }

  const filterLabel = [
    year !== "ALL" ? `Year ${year}` : "2011–2014",
    market !== "ALL" ? `${market} Market` : "All Global Markets",
  ].join(" · ");

  return (
    <>
      <PageHeader
        actions={
          <Link
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-indigo-900/40 transition hover:brightness-110"
            href="/dashboard/copilot"
          >
            <Sparkles className="size-3.5" />
            Open Hybrid RAG Workbench
            <ArrowRight className="size-3.5" />
          </Link>
        }
        description="Executive view of reconciled revenue, profitability, regional velocity, and category mix — powered by PostgreSQL star-schema marts and Hybrid RAG."
        eyebrow="Executive Command Center"
        title="Retail Data Warehouse"
      />

      {/* Interactive Slice Filter Bar */}
      <section className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-slate-900/60 px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
            <Filter className="size-3.5 text-cyan-400" />
            Live Slice
          </span>

          <div className="flex flex-wrap items-center gap-1">
            {YEARS.map((y) => (
              <button
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  year === y
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-950/70 text-slate-400 hover:bg-slate-800 hover:text-white"
                }`}
                key={y}
                onClick={() => setYear(y)}
                type="button"
              >
                {y === "ALL" ? "All Years" : y}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter by market"
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1 text-xs font-medium text-slate-200 focus:border-indigo-500 focus:outline-none"
            onChange={(e) => setMarket(e.target.value)}
            value={market}
          >
            {MARKETS.map((m) => (
              <option key={m} value={m}>
                {m === "ALL" ? "All Global Markets" : `Market: ${m}`}
              </option>
            ))}
          </select>
        </div>

        {year !== "ALL" || market !== "ALL" ? (
          <button
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300 transition hover:bg-slate-800 hover:text-white"
            onClick={() => {
              setYear("ALL");
              setMarket("ALL");
            }}
            type="button"
          >
            <RotateCcw className="size-3" />
            Reset Filters
          </button>
        ) : (
          <span className="font-mono text-[11px] text-slate-500">{filterLabel}</span>
        )}
      </section>

      {error ? <ErrorBanner message={error} /> : null}
      <KpiGrid isLoading={isLoading} kpis={data?.kpis ?? []} />

      <div className="mt-6 grid gap-6">
        <ChartCard
          aiPrompt={`Analyze the revenue and profit trajectory for ${filterLabel}. What drove growth and are margins expanding or compressing?`}
          eyebrow="Revenue & Margin Trajectory"
          subtitle={year !== "ALL" ? `Monthly breakdown for ${year}` : "Annual performance across 2011–2014"}
          title={year !== "ALL" ? `${year} Monthly Revenue & Profit` : "Annual Revenue & Profit Trend"}
        >
          {isLoading ? (
            <ChartSkeleton height="h-80" />
          ) : (
            <LineTrendChart data={data?.salesTrend ?? []} />
          )}
        </ChartCard>

        <div className="grid gap-6 xl:grid-cols-2">
          <ChartCard
            aiPrompt={`Compare regional revenue and profit margins for ${filterLabel}. Which regions are overperforming and which have margin risk?`}
            eyebrow="Geographic Distribution"
            title="Regional Performance"
          >
            {isLoading ? (
              <ChartSkeleton />
            ) : (
              <BarValueChart color="#14b8a6" data={data?.regions ?? []} />
            )}
          </ChartCard>

          <ChartCard
            aiPrompt={`Explain category mix and profitability for ${filterLabel}. Why does Technology outperform Furniture in profit margin?`}
            eyebrow="Category Mix"
            title="Category Performance"
          >
            {isLoading ? (
              <ChartSkeleton />
            ) : (
              <BarValueChart color="#8b5cf6" data={data?.categories ?? []} />
            )}
          </ChartCard>
        </div>
      </div>
    </>
  );
}
