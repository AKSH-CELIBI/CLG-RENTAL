'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { AppShell } from '@/components/layout/nav';
import { RentalTabs, RentalTab } from '@/components/rentals/RentalTabs';
import { ContractCard } from '@/components/rentals/ContractCard';
import { rentalService } from '@/lib/services/RentalService';
import { marketplaceService } from '@/lib/services/MarketplaceService';
import { userService } from '@/lib/services/UserService';
import { CURRENT_USER } from '@/lib/mock-data';
import { RentalContract } from '@/lib/models/RentalContract';
import { RentalItem } from '@/lib/models/RentalItem';
import { UserProfile } from '@/lib/models/UserProfile';

export default function RentalsPage() {
  const [contracts, setContracts] = useState<RentalContract[]>([]);
  const [items, setItems] = useState<RentalItem[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [tab, setTab] = useState<RentalTab>('borrowed');
  const [refreshing, setRefreshing] = useState(false);

  const refreshRentals = useCallback(
    async (initial: boolean) => {
      if (initial) setLoading(true);
      setRefreshing(true);
      try {
        const [c, i, u] = await Promise.all([
          rentalService.listContractsForUser(CURRENT_USER.id),
          marketplaceService.listItems(),
          userService.list(),
        ]);
        setContracts(c);
        setItems(i);
        setUsers(u);
        setLoadError(null);
      } catch {
        if (initial) setLoadError('We could not load rentals. Please try refreshing.');
      } finally {
        if (initial) setLoading(false);
        setRefreshing(false);
      }
    },
    [],
  );

  useEffect(() => {
    refreshRentals(true);
  }, [refreshRentals]);

  const borrowed = useMemo(() => contracts.filter((c) => c.borrowerId === CURRENT_USER.id), [contracts]);
  const hosted = useMemo(() => contracts.filter((c) => c.ownerId === CURRENT_USER.id), [contracts]);
  const visible = tab === 'borrowed' ? borrowed : hosted;

  const itemFor = (id: string) => items.find((i) => i.id === id);
  const userFor = (id: string) => users.find((u) => u.id === id);

  async function handleAdvance(contractId: string) {
    setActionError(null);
    try {
      const updated = await rentalService.advanceContract(contractId);
      setContracts((prev) => prev.map((c) => (c.id === contractId ? updated : c)));
    } catch {
      setActionError('That rental could not be advanced. Refresh and try again.');
    }
  }

  return (
    <AppShell>
      <div>
        <h1 className="text-xl font-semibold text-[color:var(--text-main)]">Active rentals</h1>
        <p className="text-sm text-slate-500">
          Track every item through its six-stage lifecycle, from request to return.
        </p>
      </div>

      <div className="mt-4 flex items-center justify-between">
        <div className="max-w-xs">
          <RentalTabs active={tab} onChange={setTab} borrowedCount={borrowed.length} hostedCount={hosted.length} />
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

      {loadError && <p className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{loadError}</p>}
      {actionError && <p className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{actionError}</p>}

      <div className="mt-4 space-y-3">
        {loading && <p className="text-sm text-slate-400">Loading rentals…</p>}
        {!loading && !loadError && visible.length === 0 && (
          <p className="text-sm text-slate-400">Nothing {tab === 'borrowed' ? 'borrowed' : 'hosted'} right now.</p>
        )}
        {visible.map((c) => (
          <ContractCard
            key={c.id}
            contract={c}
            item={itemFor(c.itemId)}
            counterparty={userFor(tab === 'borrowed' ? c.ownerId : c.borrowerId)}
            viewpoint={tab}
            onAdvance={handleAdvance}
          />
        ))}
      </div>
    </AppShell>
  );
}
