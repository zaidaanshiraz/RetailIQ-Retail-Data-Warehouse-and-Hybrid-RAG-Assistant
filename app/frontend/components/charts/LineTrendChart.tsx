"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { compactCurrency } from "@/lib/format";

type LineTrendChartProps = {
  data: Array<{ period: string; sales: number; profit?: number }>;
  height?: number;
};

const tooltipStyle = {
  backgroundColor: "#0f172a",
  border: "1px solid #334155",
  borderRadius: "12px",
  color: "#f8fafc",
  fontSize: "12px",
  boxShadow: "0 10px 25px rgba(0,0,0,0.45)",
};

export function LineTrendChart({ data, height = 320 }: LineTrendChartProps) {
  if (data.length === 0) {
    return <EmptyChart height={height} />;
  }

  const hasProfit = data.some((d) => typeof d.profit === "number");

  return (
    <ResponsiveContainer height={height} width="100%">
      <AreaChart data={data} margin={{ top: 10, right: 20, bottom: 0, left: 0 }}>
        <defs>
          <linearGradient id="salesGrad" x1="0" x2="0" y1="0" y2="1">
            <stop offset="5%" stopColor="#6366f1" stopOpacity={0.38} />
            <stop offset="95%" stopColor="#6366f1" stopOpacity={0.0} />
          </linearGradient>
          <linearGradient id="profitGrad" x1="0" x2="0" y1="0" y2="1">
            <stop offset="5%" stopColor="#14b8a6" stopOpacity={0.32} />
            <stop offset="95%" stopColor="#14b8a6" stopOpacity={0.0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" vertical={false} />
        <XAxis
          dataKey="period"
          interval="preserveStartEnd"
          minTickGap={30}
          stroke="#94a3b8"
          tick={{ fontSize: 11, fill: "#94a3b8" }}
          tickLine={false}
          axisLine={{ stroke: "#1e293b" }}
        />
        <YAxis
          stroke="#94a3b8"
          tick={{ fontSize: 11, fill: "#94a3b8" }}
          tickFormatter={(value) => compactCurrency(Number(value))}
          tickLine={false}
          axisLine={false}
          width={74}
        />
        <Tooltip
          contentStyle={tooltipStyle}
          formatter={(value) => compactCurrency(Number(value))}
        />
        <Area
          dataKey="sales"
          fill="url(#salesGrad)"
          name="Revenue"
          stroke="#818cf8"
          strokeWidth={2.5}
          type="monotone"
        />
        {hasProfit ? (
          <Area
            dataKey="profit"
            fill="url(#profitGrad)"
            name="Profit"
            stroke="#2dd4bf"
            strokeWidth={2.5}
            type="monotone"
          />
        ) : null}
      </AreaChart>
    </ResponsiveContainer>
  );
}

function EmptyChart({ height }: { height: number }) {
  return (
    <div
      className="flex items-center justify-center rounded-xl border border-dashed border-slate-800 text-sm text-slate-500"
      style={{ height }}
    >
      No trend data available.
    </div>
  );
}
