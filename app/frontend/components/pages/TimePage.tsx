"use client";

import { ChartCard } from "@/components/cards/ChartCard";
import { KpiGrid } from "@/components/cards/KpiGrid";
import { BarValueChart } from "@/components/charts/BarValueChart";
import { Heatmap } from "@/components/charts/Heatmap";
import { LineTrendChart } from "@/components/charts/LineTrendChart";
import { PageHeader } from "@/components/layout/PageHeader";
import { ChartSkeleton, ErrorBanner, PageSpinner } from "@/components/LoadingState";
import { useApiData } from "@/components/pages/useApiData";
import type { TimePayload } from "@/types/dashboard";

export function TimePage() {
  const { data, isLoading, error } = useApiData<TimePayload>("/api/time");

  if (isLoading && !data) {
    return <PageSpinner />;
  }

  return (
    <>
      <PageHeader
        description="Multi-year seasonality, quarterly acceleration, and month-by-month revenue intensity across 2011–2014."
        eyebrow="04 · Time & Seasonality"
        title="Time Analysis"
      />
      {error ? <ErrorBanner message={error} /> : null}
      <KpiGrid isLoading={isLoading} kpis={data?.kpis ?? []} />
      <div className="mt-6 grid gap-6">
        <ChartCard
          aiPrompt="Explain the annual revenue growth trajectory from 2011 to 2014 and calculate which year saw the largest jump."
          eyebrow="Macro Growth"
          title="Annual Revenue"
        >
          {isLoading ? <ChartSkeleton height="h-72" /> : <LineTrendChart data={data?.annual ?? []} height={288} />}
        </ChartCard>
        <div className="grid gap-6 xl:grid-cols-2">
          <ChartCard
            aiPrompt="Compare Q1 vs Q4 revenue across all years and recommend inventory planning actions."
            eyebrow="Quarterly Cadence"
            title="Quarterly Revenue by Year"
          >
            {isLoading ? (
              <ChartSkeleton />
            ) : (
              <BarValueChart
                color="#6366f1"
                data={(data?.quarterly ?? []).map((item) => ({
                  name: `${item.year} ${item.period}`,
                  value: item.sales,
                }))}
              />
            )}
          </ChartCard>
          <ChartCard
            aiPrompt="Identify the strongest and weakest calendar months in the retail warehouse and explain Q4 seasonality."
            eyebrow="Monthly Granularity"
            title="Monthly Revenue by Year"
          >
            {isLoading ? (
              <ChartSkeleton />
            ) : (
              <BarValueChart
                color="#14b8a6"
                data={(data?.monthly ?? []).map((item) => ({
                  name: `${item.year}-${String(item.month).padStart(2, "0")}`,
                  value: item.sales,
                }))}
              />
            )}
          </ChartCard>
        </div>
        <ChartCard
          aiPrompt="Interpret the seasonality heatmap across 2011–2014. When should marketing campaigns launch to smooth Q1 troughs?"
          eyebrow="Seasonality Matrix"
          title="Month-by-Year Revenue Intensity Heatmap"
        >
          {isLoading ? <ChartSkeleton height="h-64" /> : <Heatmap data={data?.heatmap ?? []} />}
        </ChartCard>
      </div>
    </>
  );
}
