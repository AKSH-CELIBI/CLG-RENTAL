'use client';

import { useState } from 'react';
import { RentalContract } from '@/lib/models/RentalContract';
import { RentalItem } from '@/lib/models/RentalItem';
import { UserProfile } from '@/lib/models/UserProfile';
import { RentalState } from '@/lib/types/marketplace';
import { LifecycleProgressBar } from './LifecycleProgressBar';

const NEXT_STEP_LABEL: Partial<Record<RentalState, string>> = {
  [RentalState.RENTAL_REQUESTED]: 'Owner: accept request',
  [RentalState.APPROVED]: 'Borrower: confirm handover',
  [RentalState.CURRENTLY_RENTED]: 'Borrower: start return',
  [RentalState.RETURNED]: 'Owner: confirm condition & release deposit',
};

type Props = {
  contract: RentalContract;
  item?: RentalItem;
  counterparty?: UserProfile;
  viewpoint: 'borrowed' | 'hosted';
  onAdvance: (contractId: string) => void;
};

export function ContractCard({ contract, item, counterparty, viewpoint, onAdvance }: Props) {
  const [extensionRequested, setExtensionRequested] = useState(false);
  const nextStepLabel = NEXT_STEP_LABEL[contract.state];
  const isFinal = contract.isAtFinalStage();

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4" title={contract.describe()}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-[color:var(--text-main)]">{item?.title ?? 'Unknown item'}</p>
          <p className="text-xs text-slate-500">
            {viewpoint === 'borrowed' ? 'from' : 'to'} {counterparty?.name ?? 'Unknown'} · {contract.startDate} →{' '}
            {contract.endDate}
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

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {!isFinal && (
          <button
            onClick={() => onAdvance(contract.id)}
            className="rounded-lg px-3 py-1.5 text-xs font-medium text-white"
            style={{ backgroundColor: 'var(--brand-campus)' }}
          >
            {nextStepLabel ?? 'Advance stage'}
          </button>
        )}
        {contract.state === RentalState.CURRENTLY_RENTED && (
          <button
            onClick={() => setExtensionRequested(true)}
            disabled={extensionRequested}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 disabled:text-slate-400"
          >
            {extensionRequested ? 'Extension requested ✓' : 'Request extension'}
          </button>
        )}
        {isFinal && (
          <span className="text-xs font-medium text-[color:var(--state-available)]">
            Cycle complete — deposit released
          </span>
        )}
      </div>
    </div>
  );
}
