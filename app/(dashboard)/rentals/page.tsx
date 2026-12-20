'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { LockKeyhole, RefreshCw } from 'lucide-react';
import { AppShell } from '@/components/layout/nav';
import { RentalTabs, RentalTab } from '@/components/rentals/RentalTabs';
import { ContractCard } from '@/components/rentals/ContractCard';
import { rentalService } from '@/lib/services/RentalService';
import { RentalContract } from '@/lib/models/RentalContract';
import { ContractAction } from '@/lib/types/marketplace';
import { useAuth } from '@/components/auth/AuthProvider';
import { AuthDialog } from '@/components/auth/AuthDialog';

export default function RentalsPage() {
  const { session, profile, loading: authLoading } = useAuth();
  const [contracts, setContracts] = useState<RentalContract[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [tab, setTab] = useState<RentalTab>('borrowed');
  const [refreshing, setRefreshing] = useState(false);
  const [busyContractId, setBusyContractId] = useState<string | null>(null);
  const [authOpen, setAuthOpen] = useState(false);

  const actorId = profile?.marketplaceUserId ?? '';

  const refreshRentals = useCallback(
    async (initial: boolean) => {
      if (!session) {
        setContracts([]);
        setLoading(false);
        return;
      }
      if (initial) setLoading(true);
      setRefreshing(true);
      try {
        const res = await rentalService.listContracts({ limit: 50, offset: 0 });
        setContracts(res.items);
        setLoadError(null);
      } catch (err) {
        if (initial) setLoadError(err instanceof Error ? err.message : 'We could not load rentals.');
      } finally {
        if (initial) setLoading(false);
        setRefreshing(false);
      }
    },
    [session],
  );

  useEffect(() => {
    if (!authLoading) {
      refreshRentals(true);
    }
  }, [authLoading, refreshRentals]);

  const borrowed = useMemo(
    () => (actorId ? contracts.filter((c) => c.borrowerId === actorId) : []),
    [actorId, contracts],
  );
  const hosted = useMemo(
    () => (actorId ? contracts.filter((c) => c.ownerId === actorId) : []),
    [actorId, contracts],
  );
  const visible = tab === 'borrowed' ? borrowed : hosted;

  async function handleTransition(contractId: string, action: ContractAction) {
    setActionError(null);
    setBusyContractId(contractId);
    try {
      const updated = await rentalService.transitionContract(contractId, action);
      setContracts((prev) =>
        prev.map((c) =>
          c.id === contractId
            ? new RentalContract(
                updated.id,
                updated.itemId,
                updated.borrowerId,
                updated.ownerId,
                updated.startDate,
                updated.endDate,
                updated.agreedDailyRate,
                updated.depositAmount,
                updated.state,
                updated.eSignatureHash,
                c.itemTitle,
                c.borrowerName,
                c.ownerName,
                updated.rejectedReason,
              )
            : c,
        ),
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'That rental could not be updated.');
    } finally {
      setBusyContractId(null);
    }
  }

  return (
    <AppShell>
      <div>
        <h1 className="text-xl font-semibold text-[color:var(--text-main)]">Active rentals</h1>
        <p className="text-sm text-slate-500">
          Track every item through its lifecycle, from request to owner-confirmed return.
        </p>
      </div>

      {!authLoading && !session && (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-6 text-center">
          <LockKeyhole className="mx-auto h-6 w-6 text-[color:var(--brand-campus)]" />
          <p className="mt-2 text-sm font-medium text-[color:var(--text-main)]">Sign in to view your contracts</p>
          <p className="mt-1 text-xs text-slate-500">
            Rental agreements are private to the borrower and owner.
          </p>
          <button
            onClick={() => setAuthOpen(true)}
            className="mt-4 rounded-lg px-4 py-2 text-sm font-medium text-white"
            style={{ backgroundColor: 'var(--brand-campus)' }}
          >
            Sign in with @thapar.edu
          </button>
        </div>
      )}

      {session && (
        <>
          <div className="mt-4 flex items-center justify-between">
            <div className="max-w-xs">
              <RentalTabs
                active={tab}
                onChange={setTab}
                borrowedCount={borrowed.length}
                hostedCount={hosted.length}
              />
            </div>
            <button
              onClick={() => refreshRentals(false)}
              disabled={refreshing}
              className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"
              aria-label="Refresh rentals"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </div>

          {loadError && (
            <p className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{loadError}</p>
          )}
          {actionError && (
            <p className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{actionError}</p>
          )}

          <div className="mt-4 space-y-3">
            {loading && <p className="text-sm text-slate-400">Loading rentals…</p>}
            {!loading && !loadError && visible.length === 0 && (
              <p className="text-sm text-slate-400">Nothing {tab === 'borrowed' ? 'borrowed' : 'hosted'} right now.</p>
            )}
            {visible.map((c) => (
              <ContractCard
                key={c.id}
                contract={c}
                actorId={actorId}
                viewpoint={tab}
                busy={busyContractId === c.id}
                onTransition={handleTransition}
              />
            ))}
          </div>
        </>
      )}

      <AuthDialog open={authOpen} onClose={() => setAuthOpen(false)} />
    </AppShell>
  );
}
