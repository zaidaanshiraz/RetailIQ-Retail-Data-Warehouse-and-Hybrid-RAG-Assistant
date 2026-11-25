import { compactCurrency } from "@/lib/format";
import type { HeatmapDatum } from "@/types/dashboard";

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

type HeatmapProps = {
  data: HeatmapDatum[];
};

export function Heatmap({ data }: HeatmapProps) {
  const years = Array.from(new Set(data.map((item) => item.year))).sort();
  const maxValue = Math.max(...data.map((item) => item.value), 1);

  return (
    <div className="overflow-x-auto">
      <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-4">
        <div className="mb-2 text-xs text-slate-500 sm:hidden">
          Scroll horizontally to see all months →
        </div>
        <div
          className="grid min-w-[720px] gap-2"
          style={{ gridTemplateColumns: "64px repeat(12, 1fr)" }}
        >
          <div />
          {months.map((month) => (
            <div className="text-center text-xs font-medium text-slate-400" key={month}>
              {month}
            </div>
          ))}
          {years.map((year) => (
            <Row data={data} key={year} maxValue={maxValue} year={year} />
          ))}
        </div>
      </div>
    </div>
  );
}

function Row({
  data,
  maxValue,
  year,
}: {
  data: HeatmapDatum[];
  maxValue: number;
  year: number;
}) {
  return (
    <>
      <div className="flex items-center font-mono text-sm font-semibold text-slate-300">
        {year}
      </div>
      {months.map((month, index) => {
        const value =
          data.find((item) => item.year === year && item.month === index + 1)?.value ?? 0;
        const intensity = Math.max(0.12, value / maxValue);

        return (
          <div
            className="rounded-lg px-2 py-3 text-center font-mono text-[11px] font-medium transition hover:scale-[1.03]"
            key={`${year}-${month}`}
            style={{
              backgroundColor: `rgba(99, 102, 241, ${intensity * 0.85})`,
              color: intensity > 0.45 ? "#ffffff" : "#cbd5e1",
              border: "1px solid rgba(129, 140, 248, 0.16)",
            }}
            title={`${month} ${year}: ${compactCurrency(value)}`}
          >
            {compactCurrency(value)}
          </div>
        );
      })}
    </>
  );
}
