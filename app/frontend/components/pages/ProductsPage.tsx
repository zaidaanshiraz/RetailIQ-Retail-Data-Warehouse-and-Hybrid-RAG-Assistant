"use client";

import { ChartCard } from "@/components/cards/ChartCard";
import { KpiGrid } from "@/components/cards/KpiGrid";
import { BarValueChart } from "@/components/charts/BarValueChart";
import { PageHeader } from "@/components/layout/PageHeader";
import { ChartSkeleton, ErrorBanner, PageSpinner } from "@/components/LoadingState";
import { useApiData } from "@/components/pages/useApiData";
import type { ProductsPayload } from "@/types/dashboard";

export function ProductsPage() {
  const { data, isLoading, error } = useApiData<ProductsPayload>("/api/products");

  if (isLoading && !data) {
    return <PageSpinner />;
  }

  return (
    <>
      <PageHeader
        description="Category, sub-category, SKU profitability, and discount margin diagnostics from the product mart."
        eyebrow="03 · Product & Margin"
        title="Product Analytics"
      />
      {error ? <ErrorBanner message={error} /> : null}
      <KpiGrid isLoading={isLoading} kpis={data?.kpis ?? []} />
      <div className="mt-6 grid gap-6">
        <div className="grid gap-6 xl:grid-cols-2">
          <ChartCard
            aiPrompt="Compare Technology, Furniture, and Office Supplies by revenue, profit, and unit volume."
            eyebrow="Categories"
            title="Revenue by Category"
          >
            {isLoading ? <ChartSkeleton /> : <BarValueChart color="#6366f1" data={data?.categories ?? []} />}
          </ChartCard>
          <ChartCard
            aiPrompt="Why does Furniture have a significantly lower profit margin than Technology and Office Supplies?"
            eyebrow="Profitability"
            title="Profit Margin by Category"
          >
            {isLoading ? (
              <ChartSkeleton />
            ) : (
              <BarValueChart
                color="#14b8a6"
                data={data?.categoryMargins ?? []}
                valueFormatter={(value) => `${value.toFixed(1)}%`}
              />
            )}
          </ChartCard>
        </div>
        <ChartCard
          aiPrompt="Which sub-categories drive the highest revenue vs. which sub-categories are losing money?"
          eyebrow="Sub-Category Drilldown"
          title="Revenue by Sub-Category"
        >
          {isLoading ? <ChartSkeleton height="h-96" /> : <BarValueChart color="#38bdf8" data={data?.subCategories ?? []} height={384} />}
        </ChartCard>
        <ChartCard
          aiPrompt="Analyze the top 10 revenue-generating products and check if any suffer from margin erosion."
          eyebrow="Flagship SKUs"
          title="Top 10 Products by Revenue"
        >
          {isLoading ? (
            <ChartSkeleton height="h-96" />
          ) : (
            <BarValueChart color="#a855f7" data={data?.topProducts ?? []} height={384} layout="vertical" />
          )}
        </ChartCard>
      </div>
    </>
  );
}
