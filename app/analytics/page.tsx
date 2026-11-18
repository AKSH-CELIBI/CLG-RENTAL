'use client';

import { useEffect, useState } from 'react';
import { AppShell } from '@/components/layout/nav';
import { KpiCard } from '@/components/analytics/KpiCard';
import { DemandHeatmap } from '@/components/analytics/DemandHeatmap';
import { SustainabilitySummary } from '@/components/analytics/SustainabilitySummary';
import { analyticsService, AnalyticsSnapshot } from '@/lib/services/AnalyticsService';

export default function AnalyticsPage() {
  const [snapshot, setSnapshot] = useState<AnalyticsSnapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function refreshAnalytics(initial: boolean) {
      try {
        const nextSnapshot = await analyticsService.getSnapshot();
        if (active) {
          setSnapshot(nextSnapshot);
          setLoadError(null);
        }
      } catch {
        if (active && initial) setLoadError('We could not load analytics right now. Please refresh and try again.');
      }
    }
    refreshAnalytics(true);
    const timer = window.setInterval(() => refreshAnalytics(false), 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  return (
    <AppShell>
      <div>
        <h1 className="text-xl font-semibold text-[color:var(--text-main)]">Platform analytics</h1>
        <p className="text-sm text-slate-500">A campus-wide view for faculty evaluation.</p>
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
