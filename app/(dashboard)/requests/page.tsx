'use client';

import { useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { AppShell } from '@/components/layout/nav';
import { CategoryFilterList } from '@/components/requests/CategoryFilterList';
import { RequestCard } from '@/components/requests/RequestCard';
import { RequestComposer, RequestDraft } from '@/components/requests/RequestComposer';
import { ItemComposer, ItemDraft } from '@/components/requests/ItemComposer';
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
  const [showItemComposer, setShowItemComposer] = useState(false);
  const [selected, setSelected] = useState<MarketplaceRequest | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [requestKey, setRequestKey] = useState<string | null>(null);
  const { session, profile, loading: authLoading } = useAuth();

  useEffect(() => {
    let active = true;
    async function refreshMarketplace(initial: boolean) {
      if (initial) setLoading(true);
      try {
        const [r, i, u] = await Promise.all([marketplaceService.listRequests(), marketplaceService.listItems(), userService.list()]);
        if (!active) return;
        setRequests(r);
        setItems(i);
        setUsers(u);
        setLoadError(null);
      } catch {
        if (active && initial) setLoadError('We could not load marketplace data. Please refresh and try again.');
      } finally {
        if (active && initial) setLoading(false);
      }
    }
    refreshMarketplace(true);
    const timer = window.setInterval(() => refreshMarketplace(false), 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  const filtered = useMemo(
    () =>
      requests.filter(
        (r) =>
          (categoryFilter === 'All' || r.category === categoryFilter) &&
          (r.title + ' ' + r.description).toLowerCase().includes(query.toLowerCase()),
      ),
    [requests, categoryFilter, query],
  );

  const filteredItems = useMemo(
    () => items.filter((item) => (categoryFilter === 'All' || item.category === categoryFilter) && (item.title + ' ' + item.category).toLowerCase().includes(query.toLowerCase())),
    [items, categoryFilter, query],
  );

  const matchesForSelected = useMemo(
    () => (selected ? items.filter((i) => i.category === selected.category) : []),
    [selected, items],
  );

  const userFor = (id: string) => users.find((u) => u.id === id);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initialQuery = params.get('q');
    if (initialQuery) setQuery(initialQuery);
    const intent = params.get('intent');
    if (!intent || authLoading) return;
    if (intent === 'account') setAuthOpen(true);
    else if (!session || !profile) setAuthOpen(true);
    else if (intent === 'list') setShowItemComposer(true);
    else if (intent === 'request') {
      setRequestKey(crypto.randomUUID());
      setShowComposer(true);
    }
    window.history.replaceState(null, '', window.location.pathname + (initialQuery ? `?q=${encodeURIComponent(initialQuery)}` : ''));
  }, [authLoading, session, profile]);

  function handlePostClick() {
    if (!session || !profile) {
      setAuthOpen(true);
      return;
    }
    setSubmitError(null);
    setRequestKey(crypto.randomUUID());
    setShowComposer(true);
  }

  function handleListClick() {
    if (!session || !profile) {
      setAuthOpen(true);
      return;
    }
    setSubmitError(null);
    setShowItemComposer(true);
  }

  async function handleListItem(draft: ItemDraft) {
    setSubmitError(null);
    try {
      const created = await marketplaceService.postItem(draft);
      setItems((previous) => [created, ...previous]);
      setShowItemComposer(false);
    } catch {
      setSubmitError('We could not list that item. Please check your details and try again.');
    }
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
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[color:var(--text-main)]">Marketplace</h1>
          <p className="text-sm text-slate-500">Find campus items, list something to rent, or broadcast what you need.</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button onClick={handleListClick} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">List an item</button>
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
      {showItemComposer && <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/30 p-4 backdrop-blur-sm"><div className="w-full max-w-2xl animate-[dialog-in_180ms_ease-out]"><ItemComposer onSubmit={handleListItem} onClose={() => setShowItemComposer(false)} /></div></div>}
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
          {filteredItems.length > 0 && <section className="space-y-2 pt-3"><h2 className="text-sm font-semibold text-[color:var(--text-main)]">Items available to rent</h2>{filteredItems.map((item) => <article key={item.id} className="rounded-xl border border-slate-200 bg-white p-3"><div className="flex items-start justify-between gap-3"><div><h3 className="font-medium text-slate-900">{item.title}</h3><p className="mt-1 text-xs text-slate-500">{item.category} · {item.stateLabel}</p></div><span className="shrink-0 text-sm font-semibold text-slate-800">₹{item.dailyRate}/day</span></div></article>)}</section>}
        </div>

        <MatchesPanel selected={selected} matches={matchesForSelected} ownerFor={(item) => userFor(item.ownerId)} />
      </div>
    </AppShell>
  );
}
