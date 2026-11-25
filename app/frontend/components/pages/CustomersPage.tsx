"use client";

import { ChartCard } from "@/components/cards/ChartCard";
import { KpiGrid } from "@/components/cards/KpiGrid";
import { BarValueChart } from "@/components/charts/BarValueChart";
import { PieValueChart } from "@/components/charts/PieValueChart";
import { PageHeader } from "@/components/layout/PageHeader";
import { ChartSkeleton, ErrorBanner, PageSpinner } from "@/components/LoadingState";
import { useApiData } from "@/components/pages/useApiData";
import type { CustomersPayload } from "@/types/dashboard";

export function CustomersPage() {
  const { data, isLoading, error } = useApiData<CustomersPayload>("/api/customers");

  if (isLoading && !data) {
    return <PageSpinner />;
  }

  const segmentPie =
    data?.segments.map((segment) => ({
      name: segment.segment,
      value: segment.sales,
    })) ?? [];

  return (
    <>
      <PageHeader
        description="VIP account concentration, segment profitability mix, and regional customer footprint."
        eyebrow="02 · Customer Cohorts"
        title="Customer Analytics"
      />
      {error ? <ErrorBanner message={error} /> : null}
      <KpiGrid isLoading={isLoading} kpis={data?.kpis ?? []} />
      <div className="mt-6 grid gap-6">
        <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
          <ChartCard
            aiPrompt="Who are the top 10 VIP customers by revenue and profit, and are any high-revenue accounts unprofitable due to discounts?"
            eyebrow="Account Concentration"
            title="Top 15 Customers by Revenue"
          >
            {isLoading ? (
              <ChartSkeleton height="h-96" />
            ) : (
              <BarValueChart color="#6366f1" data={data?.topCustomers ?? []} height={384} layout="vertical" />
            )}
          </ChartCard>
          <ChartCard
            aiPrompt="Compare Consumer, Corporate, and Home Office segments across revenue share, profit margin, and average order value."
            eyebrow="Segment Mix"
            title="Revenue by Segment"
          >
            {isLoading ? <ChartSkeleton /> : <PieValueChart data={segmentPie} />}
          </ChartCard>
        </div>
        <div className="grid gap-6 xl:grid-cols-2">
          <ChartCard
            aiPrompt="Which geographic regions have the strongest customer revenue and profit performance?"
            eyebrow="Geography"
            title="Revenue by Region"
          >
            {isLoading ? <ChartSkeleton /> : <BarValueChart color="#14b8a6" data={data?.regions ?? []} />}
          </ChartCard>
          <ChartCard
            aiPrompt="Why do profit margins differ across Consumer, Corporate, and Home Office segments?"
            eyebrow="Margin Quality"
            title="Profit Margin by Segment"
          >
            {isLoading ? (
              <ChartSkeleton />
            ) : (
              <BarValueChart
                color="#f59e0b"
                data={(data?.segments ?? []).map((item) => ({
                  name: item.segment,
                  value: item.margin ?? 0,
                }))}
                valueFormatter={(value) => `${value.toFixed(1)}%`}
              />
            )}
          </ChartCard>
        </div>
      </div>
    </>
  );
}
