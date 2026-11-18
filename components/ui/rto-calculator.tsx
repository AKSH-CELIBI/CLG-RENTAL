'use client';

import { useMemo, useState } from 'react';
import { RentalItem } from '@/lib/models/RentalItem';

export function RtoCalculator({ item }: { item: RentalItem }) {
  const [months, setMonths] = useState(3);

  const equityBuilt = useMemo(() => item.rentToOwnEquity(months), [item, months]);
  const pct = Math.round((equityBuilt / item.replacementCost) * 100);
  const buyoutRemaining = Math.max(item.replacementCost - equityBuilt, 0);
  const canBuyout = pct >= 100;

  if (!item.isRentToOwnAvailable) return null;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-sm font-semibold text-[color:var(--text-main)]">Rent-to-Own calculator</p>
      <p className="mt-0.5 text-xs text-slate-500">Every rental payment counts toward owning this item outright.</p>

      <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
        <span>Months rented</span>
        <span className="font-medium text-[color:var(--text-main)]">{months} mo</span>
      </div>
      <input
        type="range"
        min={1}
        max={24}
        value={months}
        onChange={(e) => setMonths(Number(e.target.value))}
        className="mt-1 w-full accent-[color:var(--brand-accent)]"
      />

      <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{ width: `${Math.min(pct, 100)}%`, backgroundColor: 'var(--brand-accent)' }}
        />
      </div>
      <div className="mt-2 flex items-center justify-between text-xs">
        <span className="text-slate-500">₹{equityBuilt.toLocaleString('en-IN')} equity built</span>
        <span className="font-medium text-[color:var(--text-main)]">{Math.min(pct, 100)}%</span>
      </div>

      <div className="mt-4 flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs">
        <span className="text-slate-500">Retail buyout threshold</span>
        <span className="font-medium text-[color:var(--text-main)]">
          ₹{item.replacementCost.toLocaleString('en-IN')}
        </span>
      </div>

      <button
        disabled={!canBuyout}
        className="mt-4 w-full rounded-lg py-2 text-sm font-medium text-white transition-colors disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
        style={canBuyout ? { backgroundColor: 'var(--brand-campus)' } : undefined}
      >
        {canBuyout ? 'Buy out now — ₹0 remaining' : `Buy out for ₹${buyoutRemaining.toLocaleString('en-IN')} more`}
      </button>
    </div>
  );
}
