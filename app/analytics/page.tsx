'use client';

import { useCallback, useEffect, useState } from 'react';
import { LockKeyhole, RefreshCw } from 'lucide-react';
import { AppShell } from '@/components/layout/nav';
import { KpiCard } from '@/components/analytics/KpiCard';
import { DemandHeatmap } from '@/components/analytics/DemandHeatmap';
import { SustainabilitySummary } from '@/components/analytics/SustainabilitySummary';
import { analyticsService, AnalyticsSnapshot } from '@/lib/services/AnalyticsService';
import { useAuth } from '@/components/auth/AuthProvider';
import { AuthDialog } from '@/components/auth/AuthDialog';

export default function AnalyticsPage() {
  const { session, loading: authLoading } = useAuth();
  const [snapshot, setSnapshot] = useState<AnalyticsSnapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);

  const refreshAnalytics = useCallback(
    async (initial: boolean) => {
      if (!session) {
        setSnapshot(null);
        return;
      }
      setRefreshing(true);
      try {
        const nextSnapshot = await analyticsService.getSnapshot();
        setSnapshot(nextSnapshot);
        setLoadError(null);
      } catch (err) {
        if (initial) setLoadError(err instanceof Error ? err.message : 'We could not load analytics right now.');
      } finally {
        setRefreshing(false);
      }
    },
    [session],
  );

  useEffect(() => {
    if (!authLoading) {
      refreshAnalytics(true);
    }
  }, [authLoading, refreshAnalytics]);

  return (
    <AppShell>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[color:var(--text-main)]">Platform analytics</h1>
          <p className="text-sm text-slate-500">Live campus metrics computed in SQL.</p>
        </div>
        {session && (
          <button
            onClick={() => refreshAnalytics(false)}
            disabled={refreshing}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"
            aria-label="Refresh analytics"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} /> Refresh
          </button>
        )}
      </div>

      {!authLoading && !session && (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-6 text-center">
          <LockKeyhole className="mx-auto h-6 w-6 text-[color:var(--brand-campus)]" />
          <p className="mt-2 text-sm font-medium text-[color:var(--text-main)]">Sign in to view campus analytics</p>
          <button
            onClick={() => setAuthOpen(true)}
            className="mt-4 rounded-lg px-4 py-2 text-sm font-medium text-white"
            style={{ backgroundColor: 'var(--brand-campus)' }}
          >
            Sign in with @thapar.edu
          </button>
        </div>
      )}

      {session && !snapshot && !loadError && <p className="mt-4 text-sm text-slate-400">Loading analytics…</p>}
      {loadError && (
        <p className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{loadError}</p>
      )}

      {snapshot && (
        <div className="mt-5 space-y-5">
          <div className="grid gap-3 sm:grid-cols-4">
            <KpiCard label="Active rentals" value={String(snapshot.activeContracts)} />
            <KpiCard label="Verified users" value={`${Math.round(snapshot.verifiedUserRate * 100)}%`} />
            <KpiCard
              label="Items in circulation"
              value={String(snapshot.itemsKeptInCirculation)}
              hint="approved, rented, or return pending"
            />
            <KpiCard
              label="Est. savings vs buying"
              value={`₹${snapshot.estimatedSavingsVsBuying.toLocaleString('en-IN')}`}
              hint="active & completed rentals"
            />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <DemandHeatmap demandByCategory={snapshot.demandByCategory} />
            <SustainabilitySummary
              estimatedEwasteAvoidedKg={snapshot.estimatedEwasteAvoidedKg}
              estimatedSavingsVsBuying={snapshot.estimatedSavingsVsBuying}
            />
          </div>

          <p className="text-center text-xs text-slate-400">{snapshot.systemSummary}</p>
        </div>
      )}

      <AuthDialog open={authOpen} onClose={() => setAuthOpen(false)} />
    </AppShell>
  );
}
