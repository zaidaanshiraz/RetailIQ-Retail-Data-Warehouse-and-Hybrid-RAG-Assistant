type KpiCardProps = {
  label: string;
  value: string;
  detail: string;
  accentIndex?: number;
};

const accentGradients = [
  "from-indigo-500/80 to-blue-500/20",
  "from-emerald-500/80 to-teal-500/20",
  "from-cyan-500/80 to-sky-500/20",
  "from-violet-500/80 to-fuchsia-500/20",
];

export function KpiCard({ label, value, detail, accentIndex = 0 }: KpiCardProps) {
  const accent = accentGradients[accentIndex % accentGradients.length];

  return (
    <article className="group relative overflow-hidden rounded-2xl border border-slate-800/80 bg-slate-900/70 p-5 shadow-lg shadow-black/20 backdrop-blur-sm transition hover:border-slate-700">
      <div className={`absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r ${accent}`} />
      <p className="text-xs font-medium uppercase tracking-wider text-slate-400">{label}</p>
      <p className="mt-3 truncate font-mono text-2xl font-bold tracking-tight text-white">
        {value}
      </p>
      <p className="mt-2 truncate text-xs text-slate-400">{detail}</p>
    </article>
  );
}
