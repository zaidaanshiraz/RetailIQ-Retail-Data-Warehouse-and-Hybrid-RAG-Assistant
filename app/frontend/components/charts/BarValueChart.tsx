"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { compactCurrency } from "@/lib/format";

type BarValueChartProps = {
  data: Array<{ name: string; value: number; secondary?: number }>;
  height?: number;
  layout?: "horizontal" | "vertical";
  valueFormatter?: (value: number) => string;
  color?: string;
  colorBySign?: boolean;
};

const tooltipStyle = {
  backgroundColor: "#0f172a",
  border: "1px solid #334155",
  borderRadius: "12px",
  color: "#f8fafc",
  fontSize: "12px",
  boxShadow: "0 10px 25px rgba(0,0,0,0.45)",
};

export function BarValueChart({
  data,
  height = 300,
  layout = "horizontal",
  valueFormatter = compactCurrency,
  color = "#6366f1",
  colorBySign = false,
}: BarValueChartProps) {
  if (data.length === 0) {
    return <EmptyChart height={height} />;
  }

  if (layout === "vertical") {
    return (
      <ResponsiveContainer height={height} width="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 8, right: 20, bottom: 0, left: 12 }}
        >
          <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" horizontal={false} />
          <XAxis
            stroke="#94a3b8"
            tick={{ fontSize: 11, fill: "#94a3b8" }}
            tickFormatter={(value) => valueFormatter(Number(value))}
            tickLine={false}
            axisLine={{ stroke: "#1e293b" }}
            type="number"
          />
          <YAxis
            dataKey="name"
            stroke="#94a3b8"
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11, fill: "#cbd5e1" }}
            type="category"
            width={118}
          />
          <Tooltip
            contentStyle={tooltipStyle}
            cursor={{ fill: "rgba(99, 102, 241, 0.08)" }}
            formatter={(value) => valueFormatter(Number(value))}
          />
          <Bar dataKey="value" fill={color} name="Value" radius={[0, 6, 6, 0]}>
            {colorBySign
              ? data.map((entry) => (
                  <Cell
                    fill={entry.value < 0 ? "#f43f5e" : "#10b981"}
                    key={entry.name}
                  />
                ))
              : null}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    );
  }

  return (
    <ResponsiveContainer height={height} width="100%">
      <BarChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
        <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" vertical={false} />
        <XAxis
          dataKey="name"
          interval="preserveStartEnd"
          minTickGap={24}
          stroke="#94a3b8"
          tick={{ fontSize: 11, fill: "#94a3b8" }}
          tickLine={false}
          axisLine={{ stroke: "#1e293b" }}
        />
        <YAxis
          stroke="#94a3b8"
          tick={{ fontSize: 11, fill: "#94a3b8" }}
          tickFormatter={(value) => valueFormatter(Number(value))}
          tickLine={false}
          axisLine={false}
          width={74}
        />
        <Tooltip
          contentStyle={tooltipStyle}
          cursor={{ fill: "rgba(99, 102, 241, 0.08)" }}
          formatter={(value) => valueFormatter(Number(value))}
        />
        <Bar dataKey="value" fill={color} name="Value" radius={[6, 6, 0, 0]}>
          {colorBySign
            ? data.map((entry) => (
                <Cell
                  fill={entry.value < 0 ? "#f43f5e" : "#10b981"}
                  key={entry.name}
                />
              ))
            : null}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

function EmptyChart({ height }: { height: number }) {
  return (
    <div
      className="flex items-center justify-center rounded-xl border border-dashed border-slate-800 text-sm text-slate-500"
      style={{ height }}
    >
      No chart data available.
    </div>
  );
}
