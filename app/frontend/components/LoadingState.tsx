export function PageSpinner() {
  return (
    <div className="flex flex-1 items-center justify-center py-32">
      <div className="flex flex-col items-center gap-4">
        <div className="size-10 animate-spin rounded-full border-4 border-slate-800 border-t-indigo-500" />
        <p className="text-sm text-slate-400">Querying PostgreSQL Warehouse…</p>
      </div>
    </div>
  );
}

export function ChartSkeleton({ height = "h-72" }: { height?: string }) {
  return <div className={`${height} animate-pulse rounded-xl bg-slate-800/60`} />;
}

export function ErrorBanner({ message }: { message: string }) {
  return (
    <section className="mt-6 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300">
      {message}
    </section>
  );
}
