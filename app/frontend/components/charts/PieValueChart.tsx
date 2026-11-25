"use client";

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { compactCurrency } from "@/lib/format";

type PieValueChartProps = {
  data: Array<{ name: string; value: number }>;
};

const colors = ["#6366f1", "#14b8a6", "#f59e0b", "#a855f7", "#f43f5e"];

const tooltipStyle = {
  backgroundColor: "#0f172a",
  border: "1px solid #334155",
  borderRadius: "12px",
  color: "#f8fafc",
  fontSize: "12px",
};

export function PieValueChart({ data }: PieValueChartProps) {
  if (data.length === 0) {
    return (
      <div className="flex h-72 items-center justify-center rounded-xl border border-dashed border-slate-800 text-sm text-slate-500">
        No segment data available.
      </div>
    );
  }

  const total = data.reduce((acc, item) => acc + item.value, 0) || 1;

  return (
    <div className="grid gap-4 md:grid-cols-[1fr_195px]">
      <ResponsiveContainer height={288} width="100%">
        <PieChart>
          <Pie
            cx="50%"
            cy="50%"
            data={data}
            dataKey="value"
            innerRadius={66}
            nameKey="name"
            outerRadius={104}
            paddingAngle={3}
            stroke="#0f172a"
            strokeWidth={2}
          >
            {data.map((entry, index) => (
              <Cell fill={colors[index % colors.length]} key={entry.name} />
            ))}
          </Pie>
          <Tooltip
            contentStyle={tooltipStyle}
            formatter={(value) => compactCurrency(Number(value))}
          />
        </PieChart>
      </ResponsiveContainer>
      <div className="flex flex-col justify-center gap-3">
        {data.map((item, index) => {
          const share = ((item.value / total) * 100).toFixed(1);
          return (
            <div
              className="flex items-center gap-2.5 rounded-xl border border-slate-800/80 bg-slate-950/60 px-3 py-2 text-xs"
              key={item.name}
            >
              <span
                className="size-2.5 shrink-0 rounded-full"
                style={{ background: colors[index % colors.length] }}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-slate-200">{item.name}</p>
                <p className="text-[11px] text-slate-500">{share}% share</p>
              </div>
              <span className="font-mono font-semibold text-white">
                {compactCurrency(item.value)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
