import { Search } from 'lucide-react';
import { Category } from '@/lib/types/marketplace';

const CATEGORIES: Category[] = ['Textbooks', 'Lab Equipment', 'Electronics', 'Furniture', 'Other'];

type Props = {
  active: Category | 'All';
  onChange: (c: Category | 'All') => void;
  query: string;
  onQueryChange: (q: string) => void;
};

export function CategoryFilterList({ active, onChange, query, onQueryChange }: Props) {
  return (
    <div className="space-y-1">
      {(['All', ...CATEGORIES] as const).map((c) => (
        <button
          key={c}
          onClick={() => onChange(c)}
          className={`block w-full rounded-lg px-3 py-1.5 text-left text-sm transition-all duration-300 ease-out hover:translate-x-0.5 ${
            active === c ? 'bg-[color:var(--brand-campus)] text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          {c}
        </button>
      ))}
      <div className="relative mt-3">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
        <input
          placeholder="Search"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          className="w-full rounded-lg border border-slate-200 py-1.5 pl-8 pr-2 text-sm"
        />
      </div>
    </div>
  );
}
