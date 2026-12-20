'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { PackagePlus, Plus, RefreshCw, X } from 'lucide-react';
import { AppShell } from '@/components/layout/nav';
import { CategoryFilterList } from '@/components/requests/CategoryFilterList';
import { RequestCard } from '@/components/requests/RequestCard';
import { RequestComposer, RequestDraft } from '@/components/requests/RequestComposer';
import { MatchesPanel } from '@/components/requests/MatchesPanel';
import { marketplaceService } from '@/lib/services/MarketplaceService';
import { rentalService } from '@/lib/services/RentalService';
import { MarketplaceRequest } from '@/lib/models/MarketplaceRequest';
import { RentalItem } from '@/lib/models/RentalItem';
import { Category } from '@/lib/types/marketplace';
import type { MarketplaceRequestDTO, RentalItemDTO, RentalOfferDTO } from '@/lib/types/api';
import { AuthDialog } from '@/components/auth/AuthDialog';
import { useAuth } from '@/components/auth/AuthProvider';

const CATEGORIES: Category[] = ['Textbooks', 'Lab Equipment', 'Electronics', 'Furniture', 'Other'];

function toRequestModel(data: MarketplaceRequestDTO): MarketplaceRequest {
  return new MarketplaceRequest(
    data.id,
    data.requesterId,
    data.title,
    data.category,
    data.description,
    data.durationDays,
    data.maxBudgetPerDay,
    data.urgency,
    data.createdAt,
    data.offersCount,
    data.requesterName ?? 'Campus Peer',
    Boolean(data.requesterVerified),
  );
}

function toItemModel(data: RentalItemDTO): RentalItem {
  return new RentalItem(
    data.id,
    data.ownerId,
    data.title,
    data.category,
    data.dailyRate,
    data.securityDeposit,
    data.replacementCost,
    data.isRentToOwnAvailable,
    data.currentState,
    data.ownerName ?? 'Campus Peer',
    Boolean(data.ownerVerified),
  );
}

function scoreMatch(request: MarketplaceRequest, item: RentalItem): number {
  const words = request.title
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 2);
  const titleLower = item.title.toLowerCase();
  const keywordHits = words.filter((w) => titleLower.includes(w)).length;
  const priceFit = item.dailyRate <= request.maxBudgetPerDay ? 1 : 0;
  return keywordHits * 10 + priceFit * 5 - item.dailyRate / 1000;
}

type Props = {
  initialRequests: MarketplaceRequestDTO[];
  initialTotalRequests: number;
  initialItems: RentalItemDTO[];
};

export function RequestsClient({ initialRequests, initialTotalRequests, initialItems }: Props) {
  const [requests, setRequests] = useState<MarketplaceRequest[]>(() => initialRequests.map(toRequestModel));
  const [totalRequests, setTotalRequests] = useState(initialTotalRequests);
  const [items, setItems] = useState<RentalItem[]>(() => initialItems.map(toItemModel));
  const [offers, setOffers] = useState<RentalOfferDTO[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<Category | 'All'>('All');
  const [query, setQuery] = useState('');
  const [showComposer, setShowComposer] = useState(false);
  const [showItemModal, setShowItemModal] = useState(false);
  const [selected, setSelected] = useState<MarketplaceRequest | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [requestKey, setRequestKey] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [itemTitle, setItemTitle] = useState('');
  const [itemCategory, setItemCategory] = useState<Category>('Electronics');
  const [itemDailyRate, setItemDailyRate] = useState(40);
  const [itemDeposit, setItemDeposit] = useState(500);
  const [itemReplacement, setItemReplacement] = useState(2500);
  const [itemRto, setItemRto] = useState(false);
  const [itemBusy, setItemBusy] = useState(false);

  const { session, profile } = useAuth();
  const currentUserId = profile?.marketplaceUserId ?? null;
  const isVerified = Boolean(profile?.isVerified);

  const refreshMarketplace = useCallback(async () => {
    setRefreshing(true);
    try {
      const [r, i] = await Promise.all([
        marketplaceService.listRequests({ limit: 25, offset: 0 }),
        marketplaceService.listItems({ limit: 50, offset: 0, onlyOpen: true }),
      ]);
      setRequests(r.items);
      setTotalRequests(r.total);
      setItems(i.items);
      setLoadError(null);
    } catch {
      setLoadError('We could not refresh marketplace data.');
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!selected || !session || !currentUserId || selected.requesterId !== currentUserId) {
      setOffers([]);
      return;
    }
    marketplaceService
      .listOffers(selected.id)
      .then(setOffers)
      .catch(() => setOffers([]));
  }, [currentUserId, selected, session]);

  const filtered = useMemo(
    () =>
      requests.filter(
        (r) =>
          (categoryFilter === 'All' || r.category === categoryFilter) &&
          r.title.toLowerCase().includes(query.toLowerCase()),
      ),
    [requests, categoryFilter, query],
  );

  const matchesForSelected = useMemo(() => {
    if (!selected) return [];
    return items
      .filter(
        (i) =>
          i.category === selected.category &&
          i.isOpenForRequests() &&
          (!currentUserId || i.ownerId !== currentUserId) &&
          i.dailyRate <= selected.maxBudgetPerDay * 1.25,
      )
      .sort((a, b) => scoreMatch(selected, b) - scoreMatch(selected, a));
  }, [selected, items, currentUserId]);

  function requireVerifiedProfile(openModal: () => void) {
    if (!session || !profile || !isVerified) {
      setAuthOpen(true);
      return;
    }
    setSubmitError(null);
    openModal();
  }

  function handlePostClick() {
    requireVerifiedProfile(() => {
      setRequestKey(crypto.randomUUID());
      setShowComposer(true);
    });
  }

  async function handleSubmit(draft: RequestDraft) {
    setSubmitError(null);
    if (!requestKey) return;
    const created = await marketplaceService.postRequest({ idempotencyKey: requestKey, ...draft });
    setRequests((prev) => [created, ...prev]);
    setTotalRequests((t) => t + 1);
    setShowComposer(false);
    setRequestKey(null);
  }

  async function handleCreateItem() {
    if (itemTitle.trim().length < 3) {
      setSubmitError('Item title must be at least 3 characters.');
      return;
    }
    setItemBusy(true);
    setSubmitError(null);
    try {
      const created = await marketplaceService.createItem({
        title: itemTitle.trim(),
        category: itemCategory,
        dailyRate: itemDailyRate,
        securityDeposit: itemDeposit,
        replacementCost: itemReplacement,
        isRentToOwnAvailable: itemRto,
      });
      setItems((prev) => [created, ...prev]);
      setShowItemModal(false);
      setItemTitle('');
      setStatusNotice(`Listed "${created.title}" on the campus catalog.`);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to list item.');
    } finally {
      setItemBusy(false);
    }
  }

  async function handleBookItem(item: RentalItem, startDate: string, endDate: string) {
    if (!selected) return;
    await rentalService.requestRental(item.id, startDate, endDate, selected.id);
    setItems((prev) => prev.filter((i) => i.id !== item.id));
    setStatusNotice(`Rental request sent for "${item.title}". Track it in Active Rentals.`);
  }

  async function handleAcceptOffer(offerId: string, startDate: string, endDate: string) {
    await marketplaceService.acceptOffer(offerId, startDate, endDate);
    setOffers((prev) => prev.filter((o) => o.id !== offerId));
    setStatusNotice('Offer accepted and rental contract created! Track it in Active Rentals.');
    refreshMarketplace();
  }

  async function handleLoadMore() {
    try {
      const res = await marketplaceService.listRequests({ limit: 25, offset: requests.length });
      setRequests((prev) => [...prev, ...res.items]);
      setTotalRequests(res.total);
    } catch {
      setSubmitError('Could not load additional requests.');
    }
  }

  return (
    <AppShell>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[color:var(--text-main)]">Marketplace requests</h1>
          <p className="text-sm text-slate-500">Broadcast what you need — verified peers on campus respond directly.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={refreshMarketplace}
            disabled={refreshing}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"
            aria-label="Refresh requests"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button
            onClick={() => requireVerifiedProfile(() => setShowItemModal(true))}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <PackagePlus className="h-4 w-4" /> List item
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

      {showComposer && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/30 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl animate-[dialog-in_180ms_ease-out]">
            <RequestComposer
              onSubmit={handleSubmit}
              onClose={() => {
                setShowComposer(false);
                setRequestKey(null);
              }}
            />
          </div>
        </div>
      )}

      {showItemModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/30 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-slate-900">List an item to lend</p>
              <button onClick={() => setShowItemModal(false)} className="text-slate-400" aria-label="Close item modal">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <input
                placeholder="Item title (e.g. Casio fx-991ES Plus)"
                value={itemTitle}
                onChange={(e) => setItemTitle(e.target.value)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm sm:col-span-2"
              />
              <select
                value={itemCategory}
                onChange={(e) => setItemCategory(e.target.value as Category)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
              >
                {CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
              <label className="text-xs font-medium text-slate-600">
                Daily rate (₹)
                <input
                  type="number"
                  min={0}
                  value={itemDailyRate}
                  onChange={(e) => setItemDailyRate(Math.max(0, Number(e.target.value) || 0))}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </label>
              <label className="text-xs font-medium text-slate-600">
                Security deposit (₹)
                <input
                  type="number"
                  min={0}
                  value={itemDeposit}
                  onChange={(e) => setItemDeposit(Math.max(0, Number(e.target.value) || 0))}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </label>
              <label className="text-xs font-medium text-slate-600">
                Replacement cost (₹)
                <input
                  type="number"
                  min={1}
                  value={itemReplacement}
                  onChange={(e) => setItemReplacement(Math.max(1, Number(e.target.value) || 1))}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-600 sm:col-span-2">
                <input type="checkbox" checked={itemRto} onChange={(e) => setItemRto(e.target.checked)} />
                Allow Rent-to-Own option
              </label>
            </div>
            <button
              disabled={itemBusy}
              onClick={handleCreateItem}
              className="mt-4 rounded-lg px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
              style={{ backgroundColor: 'var(--brand-accent)' }}
            >
              {itemBusy ? 'Listing…' : 'Publish item'}
            </button>
          </div>
        </div>
      )}

      <AuthDialog open={authOpen} onClose={() => setAuthOpen(false)} />
      {submitError && (
        <p className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{submitError}</p>
      )}
      {statusNotice && (
        <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {statusNotice}
        </p>
      )}

      <div className="mt-5 grid gap-5 lg:grid-cols-[180px_1fr_280px]">
        <CategoryFilterList
          active={categoryFilter}
          onChange={setCategoryFilter}
          query={query}
          onQueryChange={setQuery}
        />

        <div className="space-y-3">
          {loadError && (
            <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{loadError}</p>
          )}
          {!loadError && filtered.length === 0 && (
            <p className="text-sm text-slate-400">No requests match those filters.</p>
          )}
          {filtered.map((r) => (
            <RequestCard
              key={r.id}
              request={r}
              selected={selected?.id === r.id}
              onSelect={() => setSelected(r)}
            />
          ))}
          {requests.length < totalRequests && (
            <button
              onClick={handleLoadMore}
              className="w-full rounded-lg border border-slate-200 bg-white py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              Load more ({requests.length} of {totalRequests})
            </button>
          )}
        </div>

        <MatchesPanel
          selected={selected}
          matches={matchesForSelected}
          offers={offers}
          currentUserId={currentUserId}
          isVerified={isVerified}
          onBookItem={handleBookItem}
          onAcceptOffer={handleAcceptOffer}
        />
      </div>
    </AppShell>
  );
}
