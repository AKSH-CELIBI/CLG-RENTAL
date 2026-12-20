'use client';

import { useState } from 'react';
import { AlertTriangle, MessageSquare, Star } from 'lucide-react';
import { RentalContract } from '@/lib/models/RentalContract';
import { ContractAction, RentalState } from '@/lib/types/marketplace';
import { isClientPaymentsEnabled } from '@/lib/payments/feature-flag';
import { LifecycleProgressBar } from './LifecycleProgressBar';
import { ContractChatDrawer } from './ContractChatDrawer';

const DISPUTE_CATEGORIES = ['DAMAGE', 'NO_SHOW', 'LATE_RETURN', 'WRONG_ITEM', 'PAYMENT', 'OTHER'] as const;

type Props = {
  contract: RentalContract;
  actorId: string;
  viewpoint: 'borrowed' | 'hosted';
  busy?: boolean;
  onTransition: (contractId: string, action: ContractAction, reason?: string) => void;
};

export function ContractCard({ contract, actorId, viewpoint, busy = false, onTransition }: Props) {
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [returnNotes, setReturnNotes] = useState('');

  // Report-a-problem state
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeCategory, setDisputeCategory] = useState<(typeof DISPUTE_CATEGORIES)[number]>('DAMAGE');
  const [disputeDescription, setDisputeDescription] = useState('');
  const [disputeBusy, setDisputeBusy] = useState(false);
  const [disputeStatus, setDisputeStatus] = useState<string | null>(null);

  // Basic review state
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewSubmitted, setReviewSubmitted] = useState(false);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const actions = contract.availableActionsFor(actorId);
  const counterpartyName =
    viewpoint === 'borrowed' ? contract.ownerName ?? 'Campus Owner' : contract.borrowerName ?? 'Campus Borrower';
  const paymentsEnabled = isClientPaymentsEnabled();
  const canDispute =
    contract.state === RentalState.APPROVED ||
    contract.state === RentalState.CURRENTLY_RENTED ||
    contract.state === RentalState.RETURNED;

  async function handleHostedCheckout() {
    setPaying(true);
    setPayError(null);
    try {
      const res = await fetch('/api/payments/orders', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contractId: contract.id,
          idempotencyKey: `pay-${contract.id}`,
        }),
      });
      const body = (await res.json()) as { checkoutUrl?: string; error?: string };
      if (!res.ok || !body.checkoutUrl) {
        throw new Error(body.error || 'Could not start hosted checkout');
      }
      window.location.assign(body.checkoutUrl);
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'Payment could not be started');
      setPaying(false);
    }
  }

  async function handleOpenDispute() {
    if (disputeDescription.trim().length < 10) {
      setDisputeStatus('Describe the problem in at least 10 characters.');
      return;
    }
    setDisputeBusy(true);
    setDisputeStatus(null);
    try {
      const res = await fetch('/api/disputes', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contractId: contract.id,
          category: disputeCategory,
          description: disputeDescription.trim(),
        }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error || 'Could not submit report');
      setDisputeOpen(false);
      setDisputeStatus('Problem reported. Contract placed on hold for admin review.');
    } catch (err) {
      setDisputeStatus(err instanceof Error ? err.message : 'Could not report problem');
    } finally {
      setDisputeBusy(false);
    }
  }

  async function handleSubmitReview() {
    setReviewBusy(true);
    setReviewError(null);
    try {
      const res = await fetch('/api/reviews', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contractId: contract.id,
          rating: reviewRating,
          comment: reviewComment.trim(),
        }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error || 'Could not submit review');
      setReviewSubmitted(true);
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Review failed');
    } finally {
      setReviewBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4" title={contract.describe()}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-[color:var(--text-main)]">{contract.itemTitle ?? 'Rental Item'}</p>
          <p className="text-xs text-slate-500">
            {viewpoint === 'borrowed' ? 'from' : 'to'} {counterpartyName} · {contract.startDate} → {contract.endDate}
          </p>
        </div>
        <p className="text-right text-xs text-slate-500">
          ₹{contract.agreedDailyRate}/day
          <br />₹{contract.depositAmount} deposit
        </p>
      </div>

      <div className="mt-4">
        <LifecycleProgressBar current={contract.state} />
      </div>

      {contract.state === RentalState.APPROVED && viewpoint === 'borrowed' && !paymentsEnabled && (
        <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
          Settle directly via UPI with the owner at handover (0% platform commission while online escrow is off).
        </p>
      )}

      {contract.state === RentalState.RETURNED && viewpoint === 'hosted' && (
        <div className="mt-3">
          <input
            value={returnNotes}
            maxLength={400}
            onChange={(e) => setReturnNotes(e.target.value)}
            placeholder="Optional inspection note (e.g. returned in good condition)"
            className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
          />
        </div>
      )}

      {payError && <p className="mt-2 rounded-lg bg-red-50 p-2 text-xs text-red-700">{payError}</p>}
      {disputeStatus && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">{disputeStatus}</p>}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {contract.state === RentalState.APPROVED && viewpoint === 'borrowed' && paymentsEnabled && (
          <button
            disabled={paying || busy}
            onClick={handleHostedCheckout}
            className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-teal-800 disabled:opacity-60"
          >
            {paying ? 'Redirecting…' : 'Pay via Hosted Checkout'}
          </button>
        )}

        {actions.map((item) => (
          <button
            key={item.action}
            disabled={busy || paying}
            onClick={() =>
              onTransition(
                contract.id,
                item.action,
                item.action === 'CONFIRM_RETURN' ? returnNotes.trim() || undefined : undefined,
              )
            }
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition disabled:cursor-wait disabled:opacity-60 ${
              item.variant === 'primary'
                ? 'text-white'
                : item.variant === 'danger'
                  ? 'border border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                  : 'border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
            style={item.variant === 'primary' ? { backgroundColor: 'var(--brand-campus)' } : undefined}
          >
            {item.label}
          </button>
        ))}

        <button
          type="button"
          onClick={() => setChatOpen(true)}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
        >
          <MessageSquare className="h-3.5 w-3.5" /> Chat & contact
        </button>

        {canDispute && (
          <button
            type="button"
            onClick={() => setDisputeOpen((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100"
          >
            <AlertTriangle className="h-3.5 w-3.5" /> Report problem
          </button>
        )}

        {actions.length === 0 && !contract.isTerminal() && (
          <span className="text-xs text-slate-400">
            Waiting on {viewpoint === 'borrowed' ? 'owner' : 'borrower'} action
          </span>
        )}

        {contract.state === RentalState.COMPLETED && (
          <span className="text-xs font-medium text-[color:var(--state-available)]">
            Cycle complete — deposit released
          </span>
        )}
      </div>

      {disputeOpen && (
        <div className="mt-3 space-y-2 rounded-lg border border-amber-200 bg-amber-50/40 p-3">
          <p className="text-xs font-semibold text-amber-900">Report a problem</p>
          <select
            value={disputeCategory}
            onChange={(e) => setDisputeCategory(e.target.value as (typeof DISPUTE_CATEGORIES)[number])}
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
          >
            {DISPUTE_CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <textarea
            rows={2}
            value={disputeDescription}
            onChange={(e) => setDisputeDescription(e.target.value)}
            placeholder="Describe what happened (min 10 chars)…"
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
          />
          <button
            disabled={disputeBusy}
            onClick={handleOpenDispute}
            className="rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-800 disabled:opacity-60"
          >
            {disputeBusy ? 'Submitting…' : 'Submit dispute'}
          </button>
        </div>
      )}

      {contract.state === RentalState.COMPLETED && !reviewSubmitted && (
        <div className="mt-3 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <p className="text-xs font-semibold text-slate-700">Rate {counterpartyName}</p>
          <div className="flex items-center gap-1">
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                onClick={() => setReviewRating(star)}
                className="p-0.5"
                aria-label={`Rate ${star} stars`}
              >
                <Star
                  className={`h-4 w-4 ${
                    star <= reviewRating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'
                  }`}
                />
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              value={reviewComment}
              maxLength={500}
              onChange={(e) => setReviewComment(e.target.value)}
              placeholder="Optional feedback…"
              className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
            />
            <button
              disabled={reviewBusy}
              onClick={handleSubmitReview}
              className="rounded-lg bg-blue-900 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60"
            >
              {reviewBusy ? 'Saving…' : 'Submit review'}
            </button>
          </div>
          {reviewError && <p className="text-xs text-red-700">{reviewError}</p>}
        </div>
      )}

      {reviewSubmitted && (
        <p className="mt-3 text-xs font-medium text-emerald-700">Thanks — your review updated their trust score.</p>
      )}

      <ContractChatDrawer
        contractId={contract.id}
        actorId={actorId}
        open={chatOpen}
        onClose={() => setChatOpen(false)}
      />
    </div>
  );
}
