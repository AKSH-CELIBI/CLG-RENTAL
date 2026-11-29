'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import { AppShell } from '@/components/layout/nav';
import { CategoryFilterList } from '@/components/requests/CategoryFilterList';
import { RequestCard } from '@/components/requests/RequestCard';
import { RequestComposer, RequestDraft } from '@/components/requests/RequestComposer';
import { MatchesPanel } from '@/components/requests/MatchesPanel';
import { marketplaceService } from '@/lib/services/MarketplaceService';
import { userService } from '@/lib/services/UserService';
import { MarketplaceRequest } from '@/lib/models/MarketplaceRequest';
import { RentalItem } from '@/lib/models/RentalItem';
import { UserProfile } from '@/lib/models/UserProfile';
import { Category } from '@/lib/types/marketplace';
import { AuthDialog } from '@/components/auth/AuthDialog';
import { useAuth } from '@/components/auth/AuthProvider';

export default function RequestsPage() {
  const [requests, setRequests] = useState<MarketplaceRequest[]>([]);
  const [items, setItems] = useState<RentalItem[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<Category | 'All'>('All');
  const [query, setQuery] = useState('');
  const [showComposer, setShowComposer] = useState(false);
  const [selected, setSelected] = useState<MarketplaceRequest | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [requestKey, setRequestKey] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const { session, profile } = useAuth();

  const refreshMarketplace = useCallback(
    async (initial: boolean) => {
      if (initial) setLoading(true);
      setRefreshing(true);
      try {
        const [r, i, u] = await Promise.all([marketplaceService.listRequests(), marketplaceService.listItems(), userService.list()]);
        setRequests(r);
        setItems(i);
        setUsers(u);
        setLoadError(null);
      } catch {
        if (initial) setLoadError('We could not load marketplace data. Please try refreshing.');
      } finally {
        if (initial) setLoading(false);
        setRefreshing(false);
      }
    },
    [],
  );

  useEffect(() => {
    refreshMarketplace(true);
  }, [refreshMarketplace]);

  const filtered = useMemo(
    () =>
      requests.filter(
        (r) =>
          (categoryFilter === 'All' || r.category === categoryFilter) &&
          r.title.toLowerCase().includes(query.toLowerCase()),
      ),
    [requests, categoryFilter, query],
  );

  const matchesForSelected = useMemo(
    () => (selected ? items.filter((i) => i.category === selected.category) : []),
    [selected, items],
  );

  const userFor = (id: string) => users.find((u) => u.id === id);

  function handlePostClick() {
    if (!session || !profile) {
      setAuthOpen(true);
      return;
    }
    setSubmitError(null);
    setRequestKey(crypto.randomUUID());
    setShowComposer(true);
  }

  async function handleSubmit(draft: RequestDraft) {
    setSubmitError(null);
    try {
      if (!requestKey) return;
      const created = await marketplaceService.postRequest({ idempotencyKey: requestKey, ...draft });
      setRequests((prev) => [created, ...prev]);
      setShowComposer(false);
      setRequestKey(null);
    } catch {
      setSubmitError('We could not post that request. Please try again.');
    }
  }

  return (
    <AppShell>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[color:var(--text-main)]">Marketplace requests</h1>
          <p className="text-sm text-slate-500">Broadcast what you need — verified peers on campus respond directly.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => refreshMarketplace(false)}
            disabled={refreshing}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"
            aria-label="Refresh requests"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button
            onClick={handlePostClick}
            className="flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium text-white"
            style={{ backgroundColor: 'var(--brand-campus)' }}
          >
            <Plus className="h-4 w-4" /> Post request
          </button>
        </div>
      </div>

      {showComposer && <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/30 p-4 backdrop-blur-sm"><div className="w-full max-w-2xl animate-[dialog-in_180ms_ease-out]"><RequestComposer onSubmit={handleSubmit} onClose={() => { setShowComposer(false); setRequestKey(null); }} /></div></div>}
      <AuthDialog open={authOpen} onClose={() => setAuthOpen(false)} />
      {submitError && <p className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{submitError}</p>}

      <div className="mt-5 grid gap-5 lg:grid-cols-[180px_1fr_260px]">
        <CategoryFilterList
          active={categoryFilter}
          onChange={setCategoryFilter}
          query={query}
          onQueryChange={setQuery}
        />

        <div className="space-y-3">
          {loading && <p className="text-sm text-slate-400">Loading requests…</p>}
          {loadError && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{loadError}</p>}
          {!loading && !loadError && filtered.length === 0 && (
            <p className="text-sm text-slate-400">No requests match those filters.</p>
          )}
          {filtered.map((r) => (
            <RequestCard
              key={r.id}
              request={r}
              requester={userFor(r.requesterId)}
              selected={selected?.id === r.id}
              onSelect={() => setSelected(r)}
            />
          ))}
        </div>

        <MatchesPanel selected={selected} matches={matchesForSelected} ownerFor={(item) => userFor(item.ownerId)} />
      </div>
    </AppShell>
  );
}
