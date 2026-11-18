import { RentalItem } from '@/lib/models/RentalItem';
import { UserProfile } from '@/lib/models/UserProfile';
import { MarketplaceRequest } from '@/lib/models/MarketplaceRequest';
import { TrustCard } from '@/components/ui/trust-card';

type Props = {
  selected: MarketplaceRequest | null;
  matches: RentalItem[];
  ownerFor: (item: RentalItem) => UserProfile | undefined;
};

export function MatchesPanel({ selected, matches, ownerFor }: Props) {
  return (
    <div className="space-y-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Local supply matches</p>
      {!selected && (
        <p className="text-xs text-slate-400">Select a request to see matching items owned by verified peers nearby.</p>
      )}
      {selected && matches.length === 0 && <p className="text-xs text-slate-400">No matching items listed yet.</p>}
      {selected &&
        matches.map((item) => {
          const owner = ownerFor(item);
          return (
            <div key={item.id} className="rounded-lg border border-slate-200 bg-white p-3" title={item.describe()}>
              <p className="text-sm font-medium text-[color:var(--text-main)]">{item.title}</p>
              <p className="text-xs text-slate-500">
                ₹{item.dailyRate}/day · ₹{item.securityDeposit} deposit
              </p>
              {owner && (
                <div className="mt-2">
                  <TrustCard user={owner} />
                </div>
              )}
            </div>
          );
        })}
    </div>
  );
}
