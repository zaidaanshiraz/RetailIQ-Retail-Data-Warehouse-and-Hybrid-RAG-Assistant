import { KpiCard } from "@/components/KPIcard";
import type { KpiMetric } from "@/types/dashboard";

type KpiGridProps = {
  kpis: KpiMetric[];
  isLoading?: boolean;
};

export function KpiGrid({ kpis, isLoading }: KpiGridProps) {
  return (
    <section className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {isLoading
        ? Array.from({ length: 4 }).map((_, index) => (
            <div
              className="h-32 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/60"
              key={index}
            />
          ))
        : kpis.map((kpi, idx) => <KpiCard accentIndex={idx} key={kpi.label} {...kpi} />)}
    </section>
  );
}
