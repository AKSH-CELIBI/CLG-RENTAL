type Props = { estimatedEwasteAvoidedKg: number; estimatedSavingsVsBuying: number };

export function SustainabilitySummary({ estimatedEwasteAvoidedKg, estimatedSavingsVsBuying }: Props) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-sm font-semibold text-[color:var(--text-main)]">Sustainability & savings</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg bg-[color:var(--brand-accent)]/10 p-3">
          <p className="text-xs text-[color:var(--brand-accent)]">Estimated e-waste avoided</p>
          <p className="mt-1 text-xl font-semibold text-[color:var(--text-main)]">{estimatedEwasteAvoidedKg} kg</p>
        </div>
        <div className="rounded-lg bg-[color:var(--brand-campus)]/10 p-3">
          <p className="text-xs text-[color:var(--brand-campus)]">Est. saved vs buying new</p>
          <p className="mt-1 text-xl font-semibold text-[color:var(--text-main)]">
            ₹{estimatedSavingsVsBuying.toLocaleString('en-IN')}
          </p>
        </div>
      </div>
      <p className="mt-3 text-[11px] text-slate-400">Illustrative demo estimate, not a sourced figure.</p>
    </div>
  );
}
