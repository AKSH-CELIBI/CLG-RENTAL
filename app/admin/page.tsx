'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ShieldAlert } from 'lucide-react';
import { AppShell } from '@/components/layout/nav';
import { useAuth } from '@/components/auth/AuthProvider';
import type { DisputeDTO } from '@/lib/types/api';

export default function AdminDisputesPage() {
  const { session, profile, loading: authLoading } = useAuth();
  const [disputes, setDisputes] = useState<DisputeDTO[]>([]);
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const isAdmin = profile?.role === 'ADMIN';

  const loadDisputes = useCallback(async () => {
    if (!session || !isAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/disputes', { credentials: 'same-origin' });
      const data = (await res.json()) as DisputeDTO[] & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not load disputes');
      setDisputes(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load disputes');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, session]);

  useEffect(() => {
    if (!authLoading) loadDisputes();
  }, [authLoading, loadDisputes]);

  async function resolve(disputeId: string, status: 'RESOLVED_OWNER' | 'RESOLVED_BORROWER' | 'DISMISSED') {
    const notes = (notesById[disputeId] || '').trim();
    if (notes.length < 5) {
      setError('Enter resolution notes (min 5 characters) before resolving.');
      return;
    }
    setBusyId(disputeId);
    setError(null);
    try {
      const res = await fetch(`/api/admin/disputes/${encodeURIComponent(disputeId)}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, resolutionNotes: notes }),
      });
      const updated = (await res.json()) as DisputeDTO & { error?: string };
      if (!res.ok) throw new Error(updated.error || 'Could not resolve dispute');
      setDisputes((prev) => prev.map((d) => (d.id === disputeId ? updated : d)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Resolution failed');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <AppShell>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[color:var(--text-main)]">Dispute resolution</h1>
          <p className="text-sm text-slate-500">Minimal campus admin panel for reviewing reported contract issues.</p>
        </div>
        {isAdmin && (
          <button
            onClick={loadDisputes}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
          >
            <RefreshCw className="h-4 w-4" /> Refresh
          </button>
        )}
      </div>

      {!authLoading && !isAdmin && (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-6 text-center">
          <ShieldAlert className="mx-auto h-6 w-6 text-amber-600" />
          <p className="mt-2 text-sm font-medium text-slate-900">Admin access required</p>
          <p className="mt-1 text-xs text-slate-500">
            Only campus administrators promoted in Supabase (`users.role = ADMIN`) can resolve disputes.
          </p>
        </div>
      )}

      {error && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {isAdmin && (
        <div className="mt-4 space-y-3">
          {loading && <p className="text-sm text-slate-400">Loading disputes…</p>}
          {!loading && disputes.length === 0 && (
            <p className="text-sm text-slate-400">No disputes reported.</p>
          )}
          {disputes.map((d) => {
            const isOpen = d.status === 'OPEN' || d.status === 'UNDER_REVIEW';
            return (
              <div key={d.id} className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-amber-700">
                    {d.category} · Contract {d.contractId}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                    {d.status}
                  </span>
                </div>
                <p className="mt-2 text-sm text-slate-700">{d.description}</p>
                {d.resolutionNotes && (
                  <p className="mt-2 rounded-lg bg-slate-50 p-2 text-xs text-slate-600">
                    Resolution: {d.resolutionNotes}
                  </p>
                )}

                {isOpen && (
                  <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                    <input
                      value={notesById[d.id] ?? ''}
                      onChange={(e) => setNotesById((prev) => ({ ...prev, [d.id]: e.target.value }))}
                      placeholder="Resolution notes (e.g. Verified scratch, deposit retained)…"
                      className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        disabled={busyId === d.id}
                        onClick={() => resolve(d.id, 'RESOLVED_OWNER')}
                        className="rounded-lg bg-blue-900 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60"
                      >
                        Resolve for Owner
                      </button>
                      <button
                        disabled={busyId === d.id}
                        onClick={() => resolve(d.id, 'RESOLVED_BORROWER')}
                        className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60"
                      >
                        Resolve for Borrower
                      </button>
                      <button
                        disabled={busyId === d.id}
                        onClick={() => resolve(d.id, 'DISMISSED')}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 disabled:opacity-60"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
