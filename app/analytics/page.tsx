'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { AppShell } from '@/components/layout/nav';
import { KpiCard } from '@/components/analytics/KpiCard';
import { DemandHeatmap } from '@/components/analytics/DemandHeatmap';
import { SustainabilitySummary } from '@/components/analytics/SustainabilitySummary';
import { analyticsService, AnalyticsSnapshot } from '@/lib/services/AnalyticsService';

export default function AnalyticsPage() {
  const [snapshot, setSnapshot] = useState<AnalyticsSnapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const refreshAnalytics = useCallback(async (initial: boolean) => {
    setRefreshing(true);
    try {
      const nextSnapshot = await analyticsService.getSnapshot();
      setSnapshot(nextSnapshot);
      setLoadError(null);
    } catch {
      if (initial) setLoadError('We could not load analytics right now. Please try refreshing.');
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    refreshAnalytics(true);
  }, [refreshAnalytics]);

  return (
    <AppShell>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[color:var(--text-main)]">Platform analytics</h1>
          <p className="text-sm text-slate-500">A campus-wide view for faculty evaluation.</p>
        </div>
        <button
          onClick={() => refreshAnalytics(false)}
          disabled={refreshing}
          className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"
          aria-label="Refresh analytics"
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {!snapshot && !loadError && <p className="mt-4 text-sm text-slate-400">Loading analytics…</p>}
      {loadError && <p className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{loadError}</p>}

      {snapshot && (
        <div className="mt-5 space-y-5">
          <div className="grid gap-3 sm:grid-cols-4">
            <KpiCard label="Active rentals" value={String(snapshot.activeContracts)} />
            <KpiCard label="Verified users" value={`${Math.round(snapshot.verifiedUserRate * 100)}%`} />
            <KpiCard
              label="Items in circulation"
              value={String(snapshot.itemsKeptInCirculation)}
              hint="currently rented, pending, or in-check"
            />
            <KpiCard label="Peer review target" value="4.5 / 5.0" hint="from the report's evaluation targets" />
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
    </AppShell>
  );
}
