"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BarChart3,
  Clock3,
  Database,
  LayoutDashboard,
  Lightbulb,
  Package,
  Sparkles,
  TrendingUp,
  Users,
} from "lucide-react";

const navItems = [
  { label: "Executive Overview", href: "/dashboard", icon: LayoutDashboard },
  { label: "AI Copilot (RAG)", href: "/dashboard/copilot", icon: Sparkles, badge: "NEW" },
  { label: "AI Insights & Alerts", href: "/dashboard/insights", icon: Lightbulb },
  { label: "Sales Analytics", href: "/dashboard/sales", icon: TrendingUp },
  { label: "Customer Cohorts", href: "/dashboard/customers", icon: Users },
  { label: "Product & Margin", href: "/dashboard/products", icon: Package },
  { label: "Time & Seasonality", href: "/dashboard/time", icon: Clock3 },
];

const techStack = [
  "Next.js 16",
  "TypeScript",
  "PostgreSQL 16",
  "pgvector",
  "Gemini 2.5",
  "Hybrid RAG",
  "Docker",
];

const prefetchUrls = [
  "/api/overview",
  "/api/sales",
  "/api/customers",
  "/api/products",
  "/api/time",
  "/api/ai/insights",
];

type HealthState = {
  status: string;
  warehouseRows?: number;
  ragDocuments?: number;
  geminiEnabled?: boolean;
};

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const [health, setHealth] = useState<HealthState | null>(null);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((data: HealthState) => setHealth(data))
      .catch(() => setHealth({ status: "offline" }));

    const prefetch = () => {
      prefetchUrls.forEach((url) => {
        fetch(url).catch(() => undefined);
      });
    };

    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(prefetch);
      return () => window.cancelIdleCallback(id);
    }

    const id = globalThis.setTimeout(prefetch, 800);
    return () => globalThis.clearTimeout(id);
  }, []);

  return (
    <aside className="flex h-full w-72 flex-col border-r border-slate-800/80 bg-[#080d1a] px-5 py-5 text-slate-100">
      {/* Brand */}
      <Link className="flex items-center gap-3 px-1" href="/dashboard" onClick={onNavigate}>
        <div className="flex size-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-blue-600 to-cyan-500 text-white shadow-lg shadow-indigo-500/25">
          <BarChart3 className="size-5" />
        </div>
        <div>
          <h1 className="text-base font-bold tracking-tight text-white">RetailIQ</h1>
          <p className="text-[11px] font-medium text-slate-400">
            Data Warehouse + Hybrid RAG
          </p>
        </div>
      </Link>

      {/* Nav */}
      <nav className="mt-7 flex flex-1 flex-col gap-1">
        <p className="mb-1 px-3 text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500">
          Analytics Suite
        </p>
        {navItems.map((item) => {
          const isActive = pathname === item.href;
          const Icon = item.icon;

          return (
            <Link
              aria-current={isActive ? "page" : undefined}
              className={`group flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                isActive
                  ? "bg-gradient-to-r from-indigo-600/90 to-blue-600/80 text-white shadow-md shadow-indigo-900/40"
                  : "text-slate-400 hover:bg-slate-800/60 hover:text-white"
              }`}
              href={item.href}
              key={item.href}
              onClick={onNavigate}
            >
              <span className="flex items-center gap-3">
                <Icon
                  className={`size-4 ${
                    isActive ? "text-white" : "text-slate-500 group-hover:text-indigo-400"
                  }`}
                />
                {item.label}
              </span>
              {item.badge ? (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wider ${
                    isActive
                      ? "bg-white/20 text-white"
                      : "bg-indigo-500/20 text-indigo-300"
                  }`}
                >
                  {item.badge}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>

      {/* Live Warehouse Telemetry */}
      <div className="mt-6 rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-semibold text-slate-300">
            <Database className="size-3.5 text-cyan-400" />
            Warehouse Status
          </span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
              health?.status === "healthy"
                ? "bg-emerald-500/15 text-emerald-300"
                : "bg-amber-500/15 text-amber-300"
            }`}
          >
            <span
              className={`size-1.5 rounded-full ${
                health?.status === "healthy" ? "bg-emerald-400" : "bg-amber-400"
              }`}
            />
            {health?.status === "healthy" ? "ONLINE" : "CONNECTING"}
          </span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
          <div className="rounded-lg bg-slate-950/70 px-2.5 py-1.5">
            <p className="text-slate-500">Fact Rows</p>
            <p className="font-mono font-semibold text-slate-200">
              {health?.warehouseRows ? health.warehouseRows.toLocaleString() : "51,290"}
            </p>
          </div>
          <div className="rounded-lg bg-slate-950/70 px-2.5 py-1.5">
            <p className="text-slate-500">RAG Docs</p>
            <p className="font-mono font-semibold text-cyan-300">
              {health?.ragDocuments ? health.ragDocuments.toLocaleString() : "pgvector"}
            </p>
          </div>
        </div>
      </div>

      {/* Stack Pills */}
      <div className="mt-3 rounded-xl border border-slate-800/80 bg-slate-900/40 p-3.5 text-xs">
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
          Architecture Stack
        </p>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {techStack.map((item) => (
            <span
              className="rounded-md border border-slate-800 bg-slate-950/80 px-2 py-0.5 text-[10px] font-medium text-slate-300"
              key={item}
            >
              {item}
            </span>
          ))}
        </div>
      </div>

      {/* Author */}
      <div className="mt-3 rounded-xl border border-slate-800/80 bg-slate-900/40 px-3.5 py-2.5 text-xs">
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
          Built By
        </p>
        <p className="mt-1 font-medium text-slate-200">Mohammed Zaidaan Shiraz</p>
      </div>
    </aside>
  );
}
