export type RentalTab = 'borrowed' | 'hosted';

type Props = {
  active: RentalTab;
  onChange: (tab: RentalTab) => void;
  borrowedCount: number;
  hostedCount: number;
};

export function RentalTabs({ active, onChange, borrowedCount, hostedCount }: Props) {
  const tabs: { id: RentalTab; label: string; count: number }[] = [
    { id: 'borrowed', label: 'Borrowed', count: borrowedCount },
    { id: 'hosted', label: 'Hosted', count: hostedCount },
  ];

  return (
    <div className="flex gap-1 rounded-lg bg-slate-100 p-1 text-sm">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          onClick={() => onChange(tab.id)}
          className={`flex-1 rounded-md px-3 py-1.5 font-medium transition-colors ${
            active === tab.id ? 'bg-white text-[color:var(--text-main)] shadow-sm' : 'text-slate-500'
          }`}
        >
          {tab.label} <span className="text-xs text-slate-400">({tab.count})</span>
        </button>
      ))}
    </div>
  );
}
