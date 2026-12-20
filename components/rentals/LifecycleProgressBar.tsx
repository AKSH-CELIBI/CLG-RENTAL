import { CONTRACT_LIFECYCLE_ORDER, RentalState, STATE_META } from '@/lib/types/marketplace';
import { StateBadge } from '@/components/ui/state-badge';

export function LifecycleProgressBar({ current }: { current: RentalState }) {
  const currentIndex = CONTRACT_LIFECYCLE_ORDER.indexOf(current);

  if (currentIndex === -1) {
    return (
      <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
        <span className="text-xs text-slate-500">Contract status</span>
        <StateBadge state={current} />
      </div>
    );
  }

  return (
    <div className="flex items-center">
      {CONTRACT_LIFECYCLE_ORDER.map((stage, i) => {
        const meta = STATE_META[stage];
        const reached = i <= currentIndex;
        return (
          <div key={stage} className="flex flex-1 items-center last:flex-none">
            <div className="flex flex-col items-center gap-1">
              <div
                className="h-3 w-3 rounded-full border-2 transition-colors"
                style={{
                  borderColor: reached ? meta.color : '#E2E8F0',
                  backgroundColor: reached ? meta.color : 'white',
                }}
                title={meta.label}
              />
              <span
                className={`hidden text-[10px] sm:block ${reached ? 'text-[color:var(--text-main)]' : 'text-slate-300'}`}
              >
                {meta.label}
              </span>
            </div>
            {i < CONTRACT_LIFECYCLE_ORDER.length - 1 && (
              <div
                className="mx-1 h-0.5 flex-1 transition-colors"
                style={{ backgroundColor: i < currentIndex ? meta.color : '#E2E8F0' }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
