'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import { Category, Urgency } from '@/lib/types/marketplace';

const CATEGORIES: Category[] = ['Textbooks', 'Lab Equipment', 'Electronics', 'Furniture', 'Other'];
const URGENCIES: Urgency[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

export type RequestDraft = {
  title: string;
  category: Category;
  description: string;
  durationDays: number;
  maxBudgetPerDay: number;
  urgency: Urgency;
};

const EMPTY_DRAFT: RequestDraft = {
  title: '',
  category: 'Electronics',
  description: '',
  durationDays: 3,
  maxBudgetPerDay: 50,
  urgency: 'MEDIUM',
};

type Props = {
  onSubmit: (draft: RequestDraft) => Promise<void> | void;
  onClose: () => void;
};

export function RequestComposer({ onSubmit, onClose }: Props) {
  const [draft, setDraft] = useState<RequestDraft>(EMPTY_DRAFT);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    const trimmed = draft.title.trim();
    if (trimmed.length < 3) {
      setError('Please enter a title of at least 3 characters.');
      return;
    }
    if (!Number.isInteger(draft.durationDays) || draft.durationDays < 1 || draft.durationDays > 365) {
      setError('Duration must be between 1 and 365 days.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onSubmit({ ...draft, title: trimmed, description: draft.description.trim() });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not post request.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-[color:var(--text-main)]">New request</p>
        <button onClick={onClose} className="text-slate-400" aria-label="Close composer">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <input
          placeholder="What do you need? e.g. DSLR for 3 days"
          value={draft.title}
          maxLength={200}
          onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm sm:col-span-2"
        />
        <select
          value={draft.category}
          onChange={(e) => setDraft({ ...draft, category: e.target.value as Category })}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
        >
          {CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <label className="text-sm font-medium text-slate-600">
          Duration in days
          <input
            type="number"
            min={1}
            max={365}
            value={draft.durationDays}
            onChange={(e) => setDraft({ ...draft, durationDays: Math.max(1, Number(e.target.value) || 1) })}
            className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
          />
        </label>
        <select
          value={draft.urgency}
          onChange={(e) => setDraft({ ...draft, urgency: e.target.value as Urgency })}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
        >
          {URGENCIES.map((u) => (
            <option key={u}>{u}</option>
          ))}
        </select>
        <textarea
          placeholder="Any details owners should know"
          value={draft.description}
          maxLength={2000}
          onChange={(e) => setDraft({ ...draft, description: e.target.value })}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm sm:col-span-2"
          rows={2}
        />
        <div className="sm:col-span-2">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Max budget per day</span>
            <span className="font-medium text-[color:var(--text-main)]">₹{draft.maxBudgetPerDay}/day</span>
          </div>
          <input
            type="range"
            min={5}
            max={300}
            step={5}
            value={draft.maxBudgetPerDay}
            onChange={(e) => setDraft({ ...draft, maxBudgetPerDay: Number(e.target.value) })}
            className="mt-1 w-full accent-[color:var(--brand-campus)]"
          />
        </div>
      </div>
      {error && <p className="mt-3 rounded-lg bg-red-50 p-2 text-xs text-red-700">{error}</p>}
      <button
        disabled={submitting}
        onClick={handleSubmit}
        className="mt-3 rounded-lg px-4 py-2 text-sm font-medium text-white disabled:cursor-wait disabled:opacity-60"
        style={{ backgroundColor: 'var(--brand-accent)' }}
      >
        {submitting ? 'Broadcasting…' : 'Broadcast to campus'}
      </button>
    </div>
  );
}
