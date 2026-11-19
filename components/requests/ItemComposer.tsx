'use client';

import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { Category } from '@/lib/types/marketplace';

const CATEGORIES: Category[] = ['Textbooks', 'Lab Equipment', 'Electronics', 'Furniture', 'Other'];

export type ItemDraft = {
  title: string;
  category: Category;
  dailyRate: number;
  securityDeposit: number;
  replacementCost: number;
  isRentToOwnAvailable: boolean;
};

type Props = {
  onSubmit: (draft: ItemDraft) => Promise<void>;
  onClose: () => void;
};

export function ItemComposer({ onSubmit, onClose }: Props) {
  const [draft, setDraft] = useState<ItemDraft>({
    title: '', category: 'Electronics', dailyRate: 20, securityDeposit: 0, replacementCost: 0, isRentToOwnAvailable: false,
  });
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.title.trim()) return;
    setBusy(true);
    try {
      await onSubmit(draft);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-[color:var(--text-main)]">List an item to rent</p>
        <button type="button" onClick={onClose} className="text-slate-400" aria-label="Close item form"><X className="h-4 w-4" /></button>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-medium text-slate-600 sm:col-span-2">Item name
          <input required maxLength={200} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" placeholder="e.g. DSLR camera with lens" />
        </label>
        <label className="text-sm font-medium text-slate-600">Category
          <select value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value as Category })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2">
            {CATEGORIES.map((category) => <option key={category}>{category}</option>)}
          </select>
        </label>
        {([
          ['dailyRate', 'Daily rent (₹)'],
          ['securityDeposit', 'Security deposit (₹)'],
          ['replacementCost', 'Replacement value (₹)'],
        ] as const).map(([field, label]) => (
          <label key={field} className="text-sm font-medium text-slate-600">{label}
            <input type="number" min={0} step="0.01" required value={draft[field]} onChange={(e) => setDraft({ ...draft, [field]: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" />
          </label>
        ))}
        <label className="flex items-center gap-2 text-sm text-slate-700 sm:col-span-2">
          <input type="checkbox" checked={draft.isRentToOwnAvailable} onChange={(e) => setDraft({ ...draft, isRentToOwnAvailable: e.target.checked })} />
          Allow rent-to-own
        </label>
      </div>
      <button disabled={busy} className="mt-4 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
        {busy ? 'Saving…' : 'List item'}
      </button>
    </form>
  );
}
