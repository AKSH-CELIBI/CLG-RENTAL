type Props = { demandByCategory: Record<string, number> };

export function DemandHeatmap({ demandByCategory }: Props) {
  const entries = Object.entries(demandByCategory).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...entries.map(([, count]) => count));

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-sm font-semibold text-[color:var(--text-main)]">Demand by category</p>
      <p className="text-xs text-slate-500">Open requests, grouped by what students are asking for.</p>
      <div className="mt-4 space-y-3">
        {entries.map(([category, count]) => (
          <div key={category}>
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>{category}</span>
              <span className="font-medium text-[color:var(--text-main)]">{count}</span>
            </div>
            <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full"
                style={{ width: `${(count / max) * 100}%`, backgroundColor: 'var(--brand-campus)' }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
