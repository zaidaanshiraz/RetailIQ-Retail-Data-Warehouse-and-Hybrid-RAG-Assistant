"use client";

import { ChartCard } from "@/components/cards/ChartCard";
import { KpiGrid } from "@/components/cards/KpiGrid";
import { BarValueChart } from "@/components/charts/BarValueChart";
import { LineTrendChart } from "@/components/charts/LineTrendChart";
import { PageHeader } from "@/components/layout/PageHeader";
import { ChartSkeleton, ErrorBanner, PageSpinner } from "@/components/LoadingState";
import { useApiData } from "@/components/pages/useApiData";
import type { SalesPayload } from "@/types/dashboard";

export function SalesPage() {
  const { data, isLoading, error } = useApiData<SalesPayload>("/api/sales");

  if (isLoading && !data) {
    return <PageSpinner />;
  }

  return (
    <>
      <PageHeader
        description="Revenue and profitability trends with global market and order-priority breakdowns from the warehouse mart views."
        eyebrow="01 · Sales Analytics"
        title="Sales Overview"
      />
      {error ? <ErrorBanner message={error} /> : null}
      <KpiGrid isLoading={isLoading} kpis={data?.kpis ?? []} />
      <div className="mt-6 grid gap-6">
        <ChartCard
          aiPrompt="Analyze the monthly revenue and profit trend from 2011 to 2014. Highlight peak seasonality months and any margin dips."
          eyebrow="Time Series"
          title="Monthly Revenue and Profit Trend"
        >
          {isLoading ? <ChartSkeleton height="h-80" /> : <LineTrendChart data={data?.monthlyTrend ?? []} />}
        </ChartCard>
        <div className="grid gap-6 xl:grid-cols-2">
          <ChartCard
            aiPrompt="Compare global markets (APAC, EU, US, LATAM, Africa, EMEA, Canada) by revenue, profit, and margin percentage."
            eyebrow="Global Markets"
            title="Revenue by Market"
          >
            {isLoading ? (
              <ChartSkeleton />
            ) : (
              <BarValueChart color="#6366f1" data={data?.markets ?? []} layout="vertical" />
            )}
          </ChartCard>
          <ChartCard
            aiPrompt="How does order priority (Critical, High, Medium, Low) affect shipping cost and profitability?"
            eyebrow="Fulfillment"
            title="Revenue by Order Priority"
          >
            {isLoading ? <ChartSkeleton /> : <BarValueChart color="#f59e0b" data={data?.priorities ?? []} />}
          </ChartCard>
        </div>
        <ChartCard
          aiPrompt="Summarize year-over-year revenue and profit growth rates from 2011 through 2014."
          eyebrow="Yearly Rollup"
          title="Annual Revenue and Profit"
        >
          {isLoading ? <ChartSkeleton height="h-72" /> : <LineTrendChart data={data?.annualTrend ?? []} height={288} />}
        </ChartCard>
      </div>
    </>
  );
}
