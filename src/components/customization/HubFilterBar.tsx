import React from 'react';
import { Film, Tv, Layers, ArrowUpDown, RotateCcw, Search, X, Tag } from 'lucide-react';
import { SortOption, SORT_OPTIONS } from '../../utils/catalogSort.js';

export interface HubFilterState {
  mediaType: 'all' | 'movie' | 'series';
  sort: SortOption;
}

interface HubFilterBarProps {
  hubTitle: string;
  hasMovies: boolean;
  hasSeries: boolean;
  movieCount: number;
  seriesCount: number;
  value: HubFilterState;
  onChange: (next: HubFilterState) => void;
  onReset: () => void;
  searchQuery?: string;
  onSearchChange?: (next: string) => void;
  searchPlaceholder?: string;
  genres?: string[];
  selectedGenre?: string;
  onGenreChange?: (next: string) => void;
}

export const HubFilterBar: React.FC<HubFilterBarProps> = ({
  hubTitle,
  hasMovies,
  hasSeries,
  movieCount,
  seriesCount,
  value,
  onChange,
  onReset,
  searchQuery,
  onSearchChange,
  searchPlaceholder,
  genres,
  selectedGenre = 'all',
  onGenreChange
}) => {
  const showTypeTabs = hasMovies && hasSeries;
  const hasSearch = Boolean(searchQuery && searchQuery.trim());
  const hasGenre = Boolean(selectedGenre && selectedGenre !== 'all');
  const isModified =
    value.mediaType !== 'all' || value.sort !== 'default' || hasSearch || hasGenre;

  return (
    <div
      role="region"
      aria-label={`${hubTitle} contextual filters`}
      className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/[0.07]"
    >
      <div className="flex flex-wrap items-center gap-2.5">
        {showTypeTabs ? (
          <div className="flex items-center gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/[0.08]">
            <button
              type="button"
              onClick={() => onChange({ ...value, mediaType: 'all' })}
              className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                value.mediaType === 'all'
                  ? 'bg-white text-zinc-950 font-bold shadow-sm'
                  : 'text-stone-300 hover:text-white hover:bg-white/[0.06]'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>All ({movieCount + seriesCount})</span>
            </button>
            <button
              type="button"
              onClick={() => onChange({ ...value, mediaType: 'movie' })}
              className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                value.mediaType === 'movie'
                  ? 'bg-white text-zinc-950 font-bold shadow-sm'
                  : 'text-stone-300 hover:text-white hover:bg-white/[0.06]'
              }`}
            >
              <Film className="w-3.5 h-3.5" />
              <span>Movies ({movieCount})</span>
            </button>
            <button
              type="button"
              onClick={() => onChange({ ...value, mediaType: 'series' })}
              className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                value.mediaType === 'series'
                  ? 'bg-white text-zinc-950 font-bold shadow-sm'
                  : 'text-stone-300 hover:text-white hover:bg-white/[0.06]'
              }`}
            >
              <Tv className="w-3.5 h-3.5" />
              <span>Series ({seriesCount})</span>
            </button>
          </div>
        ) : (
          <span className="text-xs font-semibold text-stone-300 tabular-nums">
            {hasMovies
              ? `Movies (${movieCount} ${movieCount === 1 ? 'source' : 'sources'})`
              : hasSeries
              ? `Series (${seriesCount} ${seriesCount === 1 ? 'source' : 'sources'})`
              : 'All Sources'}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {onSearchChange && (
          <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 text-amber-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery || ''}
              onChange={e => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder || `Filter ${hubTitle}...`}
              aria-label={`Filter titles in ${hubTitle}`}
              className="w-full h-[38px] pl-8 pr-7 rounded-xl bg-white/[0.04] hover:bg-white/[0.06] border border-white/[0.08] text-xs text-white placeholder-stone-500 focus:outline-none focus:border-amber-400/70 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear title filter"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-stone-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {onGenreChange && genres && genres.length > 0 && (
          <div className="inline-flex items-center gap-1.5 px-2.5 h-[38px] rounded-xl bg-white/[0.04] hover:bg-white/[0.06] border border-white/[0.08] transition-colors">
            <Tag className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <label htmlFor={`hub-genre-${hubTitle}`} className="sr-only">
              Filter {hubTitle} by genre
            </label>
            <select
              id={`hub-genre-${hubTitle}`}
              value={selectedGenre}
              onChange={e => onGenreChange(e.target.value)}
              className="bg-transparent text-xs font-semibold text-white focus:outline-none cursor-pointer pr-1 max-w-[140px]"
            >
              <option value="all" className="bg-[#0e1017] text-white">
                All Genres
              </option>
              {genres.map(g => (
                <option key={g} value={g} className="bg-[#0e1017] text-white">
                  {g}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="inline-flex items-center gap-1.5 px-2.5 h-[38px] rounded-xl bg-white/[0.04] hover:bg-white/[0.06] border border-white/[0.08] transition-colors">
          <ArrowUpDown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <label htmlFor={`hub-sort-${hubTitle}`} className="sr-only">
            Sort {hubTitle}
          </label>
          <select
            id={`hub-sort-${hubTitle}`}
            value={value.sort}
            onChange={e => onChange({ ...value, sort: e.target.value as SortOption })}
            className="bg-transparent text-xs font-semibold text-white focus:outline-none cursor-pointer pr-1"
          >
            {SORT_OPTIONS.map(opt => (
              <option key={opt.id} value={opt.id} className="bg-[#0e1017] text-white">
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {isModified && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 px-3 h-[38px] rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-semibold text-stone-300 hover:text-white cursor-pointer whitespace-nowrap transition-colors"
          >
            <RotateCcw className="w-3 h-3 text-amber-400" />
            <span>Reset</span>
          </button>
        )}
      </div>
    </div>
  );
};

