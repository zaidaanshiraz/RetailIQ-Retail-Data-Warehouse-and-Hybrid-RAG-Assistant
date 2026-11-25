"use client";

import { useCallback, useEffect, useState } from "react";
import { Menu, Sparkles } from "lucide-react";
import { CopilotProvider, useCopilot } from "@/components/ai/CopilotContext";
import { CopilotDrawer } from "@/components/ai/CopilotDrawer";
import { Sidebar } from "@/components/layout/Sidebar";

type DashboardShellProps = {
  children: React.ReactNode;
};

function ShellInner({ children }: DashboardShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { openCopilot } = useCopilot();

  const closeSidebar = useCallback(() => setSidebarOpen(false), []);

  useEffect(() => {
    if (sidebarOpen) {
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = "";
      };
    }
  }, [sidebarOpen]);

  return (
    <div className="min-h-screen lg:flex">
      {/* Desktop Sidebar */}
      <div className="hidden lg:sticky lg:top-0 lg:block lg:h-screen">
        <Sidebar />
      </div>

      {/* Mobile Drawer Sidebar */}
      {sidebarOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="absolute inset-0 bg-black/70 backdrop-blur-xs"
            onClick={closeSidebar}
          />
          <div className="relative z-50 flex h-full w-72">
            <Sidebar onNavigate={closeSidebar} />
          </div>
        </div>
      ) : null}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Utility Bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-slate-800/80 bg-[#060913]/85 px-5 py-3 backdrop-blur-md sm:px-8">
          <div className="flex items-center gap-3">
            <button
              aria-label="Open navigation"
              className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-800 hover:text-white lg:hidden"
              onClick={() => setSidebarOpen(true)}
              type="button"
            >
              <Menu className="size-5" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span className="hidden rounded-md border border-slate-800 bg-slate-900/80 px-2 py-1 font-mono text-[11px] text-slate-300 sm:inline-block">
                Global Superstore · 2011–2014
              </span>
              <span className="hidden text-slate-600 md:inline">•</span>
              <span className="hidden text-slate-400 md:inline">
                PostgreSQL Star Schema + pgvector Hybrid RAG
              </span>
            </div>
          </div>

          <button
            className="inline-flex items-center gap-2 rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-3.5 py-1.5 text-xs font-semibold text-indigo-200 shadow-sm shadow-indigo-900/30 transition hover:border-indigo-400 hover:bg-indigo-500/25 hover:text-white"
            onClick={() => openCopilot()}
            type="button"
          >
            <Sparkles className="size-3.5 text-cyan-300" />
            Ask AI Copilot
          </button>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-5 py-7 sm:px-8 lg:px-10">
          {children}
        </main>
      </div>

      <CopilotDrawer />
    </div>
  );
}

export function DashboardShell({ children }: DashboardShellProps) {
  return (
    <CopilotProvider>
      <ShellInner>{children}</ShellInner>
    </CopilotProvider>
  );
}
