'use client';

import { useEffect, useMemo, useState } from 'react';
import { AppShell } from '@/components/layout/nav';
import { RentalTabs, RentalTab } from '@/components/rentals/RentalTabs';
import { ContractCard } from '@/components/rentals/ContractCard';
import { rentalService } from '@/lib/services/RentalService';
import { marketplaceService } from '@/lib/services/MarketplaceService';
import { userService } from '@/lib/services/UserService';
import { useAuth } from '@/components/auth/AuthProvider';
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
  const { session, profile, loading: authLoading } = useAuth();

  useEffect(() => {
    if (authLoading) return;
    if (!session || !profile) {
      setContracts([]);
      setLoading(false);
      return;
    }
    const profileId = profile.publicId;
    let active = true;
    async function refreshRentals(initial: boolean) {
      if (initial) setLoading(true);
      try {
        const [c, i, u] = await Promise.all([
          rentalService.listContractsForUser(profileId),
          marketplaceService.listItems(),
          userService.list(),
        ]);
        if (!active) return;
        setContracts(c);
        setItems(i);
        setUsers(u);
        setLoadError(null);
      } catch {
        if (active && initial) setLoadError('We could not load rentals. Please refresh and try again.');
      } finally {
        if (active && initial) setLoading(false);
      }
    }
    refreshRentals(true);
    const timer = window.setInterval(() => refreshRentals(false), 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, [authLoading, session, profile?.rollNumber, profile?.publicId]);

  const borrowed = useMemo(() => contracts.filter((c) => c.borrowerId === profile?.publicId), [contracts, profile?.publicId]);
  const hosted = useMemo(() => contracts.filter((c) => c.ownerId === profile?.publicId), [contracts, profile?.rollNumber]);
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

      <div className="mt-4 max-w-xs">
        <RentalTabs active={tab} onChange={setTab} borrowedCount={borrowed.length} hostedCount={hosted.length} />
      </div>

      {!authLoading && (!session || !profile) && <p className="mt-4 rounded-lg bg-blue-50 p-3 text-sm text-blue-900">Sign in and complete your student profile to see your rentals.</p>}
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
