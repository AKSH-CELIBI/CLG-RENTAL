'use client';

import { useMemo, useState } from 'react';
import { RentalItem } from '@/lib/models/RentalItem';

export function RtoCalculator({ item }: { item: RentalItem }) {
  const [months, setMonths] = useState(3);

  const equityBuilt = useMemo(() => item.rentToOwnEquity(months), [item, months]);
  const pct = item.replacementCost > 0 ? Math.round((equityBuilt / item.replacementCost) * 100) : 0;
  const buyoutRemaining = Math.max(item.replacementCost - equityBuilt, 0);
  const canBuyout = pct >= 100 && item.replacementCost > 0;

  if (!item.isRentToOwnAvailable || item.replacementCost <= 0) return null;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-sm font-semibold text-[color:var(--text-main)]">Rent-to-Own calculator</p>
      <p className="mt-0.5 text-xs text-slate-500">Estimate how rental payments accumulate toward item value.</p>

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

      <p className="mt-3 text-center text-xs font-medium text-slate-500">
        {canBuyout ? 'Full replacement value reached' : `₹${buyoutRemaining.toLocaleString('en-IN')} remaining to threshold`}
      </p>
    </div>
  );
}
