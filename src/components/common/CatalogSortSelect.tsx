import React from 'react';
import { ArrowUpDown, ChevronDown } from 'lucide-react';
import { SORT_OPTIONS, SortOption } from '../../utils/catalogSort.js';

interface CatalogSortSelectProps {
  value: SortOption;
  onChange: (sort: SortOption) => void;
  catalogLabel?: string;
  className?: string;
}

export const CatalogSortSelect: React.FC<CatalogSortSelectProps> = ({
  value,
  onChange,
  catalogLabel,
  className = ''
}) => {
  const isCustomSort = value !== 'default';

  return (
    <div className={`relative inline-flex items-center shrink-0 ${className}`}>
      <ArrowUpDown
        aria-hidden="true"
        className={`w-3.5 h-3.5 absolute left-2.5 pointer-events-none transition-colors ${
          isCustomSort ? 'text-amber-400' : 'text-stone-400'
        }`}
      />
      <select
        value={value}
        onChange={e => onChange(e.target.value as SortOption)}
        aria-label={catalogLabel ? `Sort ${catalogLabel}` : 'Sort catalog'}
        className={`appearance-none h-8 pl-8 pr-7 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 border ${
          isCustomSort
            ? 'bg-amber-400/10 border-amber-400/50 text-amber-300 hover:border-amber-400'
            : 'bg-[#0d0e14] border-white/15 text-stone-200 hover:text-white hover:border-white/30'
        }`}
      >
        {SORT_OPTIONS.map(option => (
          <option
            key={option.id}
            value={option.id}
            className="bg-[#0d0e14] text-stone-100"
          >
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown
        aria-hidden="true"
        className={`w-3.5 h-3.5 absolute right-2 pointer-events-none transition-colors ${
          isCustomSort ? 'text-amber-400' : 'text-stone-400'
        }`}
      />
    </div>
  );
};
