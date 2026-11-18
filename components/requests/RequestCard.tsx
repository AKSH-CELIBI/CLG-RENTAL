import { MarketplaceRequest } from '@/lib/models/MarketplaceRequest';
import { UserProfile } from '@/lib/models/UserProfile';
import { Urgency } from '@/lib/types/marketplace';

const URGENCY_STYLE: Record<Urgency, string> = {
  LOW: 'bg-slate-100 text-slate-500',
  MEDIUM: 'bg-amber-100 text-amber-700',
  HIGH: 'bg-orange-100 text-orange-700',
  CRITICAL: 'bg-rose-100 text-rose-700',
};

type Props = {
  request: MarketplaceRequest;
  requester?: UserProfile;
  selected: boolean;
  onSelect: () => void;
};

export function RequestCard({ request, requester, selected, onSelect }: Props) {
  return (
    <button
      onClick={onSelect}
      title={request.describe()}
      className={`w-full rounded-xl border bg-white p-4 text-left transition-all duration-300 ease-out hover:-translate-y-0.5 hover:shadow-[var(--shadow-card)] ${
        selected ? 'border-[color:var(--brand-campus)]' : 'border-slate-200'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-semibold text-[color:var(--text-main)]">{request.title}</p>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${URGENCY_STYLE[request.urgency]}`}>
          {request.urgency}
        </span>
      </div>
      <p className="mt-1 line-clamp-2 text-xs text-slate-500">{request.description}</p>
      <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
        <span>
          {request.category} · {request.durationDays}d · up to ₹{request.maxBudgetPerDay}/day
        </span>
        <span>
          {requester?.name.split(' ')[0] ?? 'Unknown'} · {request.offersCount} offer
          {request.offersCount === 1 ? '' : 's'}
        </span>
      </div>
    </button>
  );
}
