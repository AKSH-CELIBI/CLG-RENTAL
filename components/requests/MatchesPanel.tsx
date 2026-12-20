'use client';

import { useState } from 'react';
import { RentalItem } from '@/lib/models/RentalItem';
import { MarketplaceRequest } from '@/lib/models/MarketplaceRequest';
import type { RentalOfferDTO } from '@/lib/types/api';
import { ShieldCheck, ShieldQuestion } from 'lucide-react';

type Props = {
  selected: MarketplaceRequest | null;
  matches: RentalItem[];
  offers: RentalOfferDTO[];
  currentUserId: string | null;
  isVerified: boolean;
  onBookItem: (item: RentalItem, startDate: string, endDate: string) => Promise<void>;
  onAcceptOffer: (offerId: string, startDate: string, endDate: string) => Promise<void>;
};

function defaultDates(durationDays: number) {
  const start = new Date();
  start.setDate(start.getDate() + 1);
  const end = new Date(start);
  end.setDate(start.getDate() + Math.max(1, durationDays));
  return {
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10),
  };
}

export function MatchesPanel({
  selected,
  matches,
  offers,
  currentUserId,
  isVerified,
  onBookItem,
  onAcceptOffer,
}: Props) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isRequester = Boolean(selected && currentUserId && selected.requesterId === currentUserId);

  async function handleBook(item: RentalItem) {
    if (!selected) return;
    setBusyId(item.id);
    setError(null);
    try {
      const { startDate, endDate } = defaultDates(selected.durationDays);
      await onBookItem(item, startDate, endDate);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not book item');
    } finally {
      setBusyId(null);
    }
  }

  async function handleAccept(offerId: string) {
    if (!selected) return;
    setBusyId(offerId);
    setError(null);
    try {
      const { startDate, endDate } = defaultDates(selected.durationDays);
      await onAcceptOffer(offerId, startDate, endDate);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not accept offer');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Local supply matches</p>
      {!selected && (
        <p className="text-xs text-slate-400">Select a request to see matching open items from verified peers nearby.</p>
      )}
      {error && <p className="rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-700">{error}</p>}

      {selected && isRequester && offers.length > 0 && (
        <div className="space-y-2 rounded-lg border border-teal-200 bg-teal-50/40 p-3">
          <p className="text-xs font-semibold text-teal-800">Offers received ({offers.length})</p>
          {offers.map((offer) => (
            <div key={offer.id} className="rounded-md border border-slate-200 bg-white p-2.5">
              <p className="text-xs font-semibold text-slate-900">{offer.itemTitle ?? 'Offered Item'}</p>
              <p className="text-[11px] text-slate-500">
                ₹{offer.proposedDailyRate}/day · from {offer.ownerName ?? 'Peer'}
              </p>
              {offer.message && <p className="mt-1 text-xs text-slate-600">{offer.message}</p>}
              {offer.status === 'PENDING' && isVerified && (
                <button
                  disabled={busyId === offer.id}
                  onClick={() => handleAccept(offer.id)}
                  className="mt-2 w-full rounded-md bg-teal-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  {busyId === offer.id ? 'Confirming…' : 'Accept & create contract'}
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {selected && matches.length === 0 && (
        <p className="text-xs text-slate-400">No open matching items within budget right now.</p>
      )}

      {selected &&
        matches.map((item) => {
          const canBook = Boolean(currentUserId && isVerified && item.ownerId !== currentUserId);
          return (
            <div key={item.id} className="rounded-lg border border-slate-200 bg-white p-3" title={item.describe()}>
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-medium text-[color:var(--text-main)]">{item.title}</p>
                {item.ownerVerified ? (
                  <ShieldCheck className="h-4 w-4 shrink-0 text-[color:var(--brand-accent)]" aria-label="Verified owner" />
                ) : (
                  <ShieldQuestion className="h-4 w-4 shrink-0 text-slate-400" aria-label="Unverified owner" />
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                ₹{item.dailyRate}/day · ₹{item.securityDeposit} deposit · {item.ownerName}
              </p>
              {canBook && (
                <button
                  disabled={busyId === item.id}
                  onClick={() => handleBook(item)}
                  className="mt-2.5 w-full rounded-md px-2.5 py-1.5 text-xs font-medium text-white transition hover:opacity-90 disabled:opacity-60"
                  style={{ backgroundColor: 'var(--brand-campus)' }}
                >
                  {busyId === item.id ? 'Requesting…' : `Request rental (${selected.durationDays}d)`}
                </button>
              )}
            </div>
          );
        })}
    </div>
  );
}
