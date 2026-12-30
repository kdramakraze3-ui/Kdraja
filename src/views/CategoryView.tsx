import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  RefreshCw,
  Sliders,
  Globe,
  SlidersHorizontal,
  Search,
  RotateCcw,
  Maximize2,
  Minimize2
} from 'lucide-react';
import {
  CountryCategoryData,
  CountryCategoryRowData,
  NormalizedMediaStub,
  TrackingRecord
} from '../types/index.js';
import { api } from '../services/api.js';
import { MediaCard } from '../components/media/MediaCard.js';
import {
  HeroRowPickerModal,
  HeroViewConfig,
  loadHeroViewConfig,
  saveHeroViewConfig,
  resolveHeroViewSlides
} from '../components/media/HeroRowPickerModal.js';
import {
  UnifiedHeroShowcase,
  UnifiedHeroSlide
} from '../components/media/UnifiedHeroShowcase.js';
import { useRouter } from '../router/index.js';
import { usePosterOrientation } from '../hooks/usePosterUrlPattern.js';
import { getMediaGridClassName } from '../utils/posterPattern.js';

interface CategoryViewProps {
  categoryId: string;
  trackingMap: Record<string, TrackingRecord>;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (
    action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite',
    media: NormalizedMediaStub
  ) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
}

const CategoryRowShelf: React.FC<{
  row: CountryCategoryRowData;
  categoryId: string;
  trackingMap: Record<string, TrackingRecord>;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (
    action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite',
    media: NormalizedMediaStub
  ) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
  onSeeAll: () => void;
}> = ({
  row,
  categoryId,
  trackingMap,
  onSelectMedia,
  onQuickAction,
  onOpenNuvio,
  onSeeAll
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const orientation = usePosterOrientation();
  const isLandscape = orientation === 'landscape';
  const [isExpanded, setIsExpanded] = useState<boolean>(false);

  if (!row.items || row.items.length === 0) return null;

  const scrollTrack = (direction: 'left' | 'right') => {
    const el = trackRef.current;
    if (!el) return;
    const distance = el.clientWidth * 0.78;
    el.scrollBy({ left: direction === 'left' ? -distance : distance, behavior: 'smooth' });
  };

  return (
    <section className="py-6 border-t border-white/[0.06] group/shelf">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-zinc-400 mb-1">
            <span className="font-semibold text-amber-400 capitalize">{row.mediaType === 'tv' ? 'Series' : 'Feature Film'}</span>
            <span aria-hidden="true">·</span>
            <span className="text-zinc-500 font-mono text-[11px]">{row.source}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{row.items.length} titles</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold font-display text-white tracking-tight">
            {row.title}
          </h2>
        </div>

        <div className="flex items-center gap-3 shrink-0 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            {isExpanded ? (
              <>
                <Minimize2 className="w-3.5 h-3.5 text-amber-400" />
                <span>Collapse Grid</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5 text-amber-400" />
                <span>Expand Grid</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onSeeAll}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-400 hover:text-amber-300 transition-colors cursor-pointer whitespace-nowrap py-1"
          >
            <span>See All</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {isExpanded ? (
        <div className={`${getMediaGridClassName(orientation)} pt-2`}>
          {row.items.map(media => (
            <MediaCard
              key={`${row.id}:${media.id}`}
              media={media}
              tracking={trackingMap[media.id]}
              aspectRatio={isLandscape ? 'backdrop' : 'poster'}
              layout="grid"
              onSelect={onSelectMedia}
              onQuickAction={onQuickAction}
              onOpenNuvio={onOpenNuvio}
            />
          ))}
        </div>
      ) : (
        <div className="relative">
          <button
            type="button"
            onClick={() => scrollTrack('left')}
            aria-label={`Scroll ${row.title} left`}
            className="hidden sm:flex absolute left-0 top-0 bottom-0 z-20 w-11 bg-gradient-to-r from-[#0b0c09]/95 via-[#0b0c09]/60 to-transparent items-center justify-center text-white opacity-0 group-hover/shelf:opacity-100 transition-opacity duration-200 hover:text-amber-400 cursor-pointer"
          >
            <ChevronLeft className="w-7 h-7" />
          </button>

          <div
            ref={trackRef}
            className="flex items-stretch gap-4 overflow-x-auto no-scrollbar scroll-smooth py-1"
          >
            {row.items.slice(0, 20).map(media => (
              <MediaCard
                key={`${row.id}:${media.id}`}
                media={media}
                tracking={trackingMap[media.id]}
                aspectRatio={isLandscape ? 'backdrop' : 'poster'}
                layout="row"
                onSelect={onSelectMedia}
                onQuickAction={onQuickAction}
                onOpenNuvio={onOpenNuvio}
              />
            ))}

            {row.items.length >= 12 && (
              <button
                type="button"
                onClick={onSeeAll}
                className={`flex-none ${
                  isLandscape
                    ? 'w-[220px] sm:w-[260px] aspect-video'
                    : 'w-[160px] sm:w-[190px] aspect-[2/3]'
                } rounded-2xl bg-[#131510] border border-amber-200/[0.08] hover:border-amber-400/50 hover:bg-[#191c15] flex flex-col items-center justify-center gap-2 p-4 text-center cursor-pointer transition-colors select-none`}
              >
                <div className="w-10 h-10 rounded-full bg-amber-400/15 border border-amber-400/40 flex items-center justify-center text-amber-300">
                  <ChevronRight className="w-5 h-5 ml-0.5" />
                </div>
                <span className="text-xs font-semibold text-white whitespace-nowrap">See All</span>
                <span className="text-[10px] text-stone-400 font-mono">Browse unlimited</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => scrollTrack('right')}
            aria-label={`Scroll ${row.title} right`}
            className="hidden sm:flex absolute right-0 top-0 bottom-0 z-20 w-11 bg-gradient-to-l from-[#0b0c09]/95 via-[#0b0c09]/60 to-transparent items-center justify-center text-white opacity-0 group-hover/shelf:opacity-100 transition-opacity duration-200 hover:text-amber-400 cursor-pointer"
          >
            <ChevronRight className="w-7 h-7" />
          </button>
        </div>
      )}
    </section>
  );
};

export const CategoryView: React.FC<CategoryViewProps> = ({
  categoryId,
  trackingMap,
  onSelectMedia,
  onQuickAction,
  onOpenNuvio
}) => {
  const { navigate } = useRouter();
  const [data, setData] = useState<CountryCategoryData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isRegionDisabled, setIsRegionDisabled] = useState(false);
  const [filterSort, setFilterSort] = useState<string>('');
  const [selectedRowId, setSelectedRowId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const heroScopeKey = `category:${categoryId}`;
  const [heroConfig, setHeroConfig] = useState<HeroViewConfig>(() => loadHeroViewConfig(heroScopeKey, 6));
  const [isHeroPickerOpen, setIsHeroPickerOpen] = useState(false);

  useEffect(() => {
    setHeroConfig(loadHeroViewConfig(heroScopeKey, 6));
  }, [heroScopeKey]);

  const handleUpdateHeroConfig = useCallback(
    (next: HeroViewConfig) => {
      setHeroConfig(next);
      saveHeroViewConfig(heroScopeKey, next);
    },
    [heroScopeKey]
  );

  const heroSourceRows = useMemo(
    () => (data?.rows || []).map(r => ({ id: r.id, label: r.title, items: r.items })),
    [data?.rows]
  );

  const heroSlides = useMemo(
    () => resolveHeroViewSlides(heroConfig, heroSourceRows, data?.rows?.[0]?.items || []),
    [heroConfig, heroSourceRows, data?.rows]
  );

  const loadCategory = async (forceRefresh = false) => {
    if (forceRefresh) setIsRefreshing(true);
    else setIsLoading(true);
    setError(null);
    setIsRegionDisabled(false);

    try {
      const res = await api.getCategory(categoryId, forceRefresh);
      setData(res);
    } catch (err: any) {
      if (err?.message?.includes('Region disabled') || err?.isRegionDisabled) {
        setIsRegionDisabled(true);
      } else {
        setError(err?.message || `Failed to load category "${categoryId}"`);
      }
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    loadCategory(false);
  }, [categoryId]);

  if (isLoading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-8 py-8 w-full flex flex-col gap-8">
        <div className="h-6 w-48 rounded bg-white/[0.06] animate-pulse" />
        <div className="h-48 sm:h-64 rounded-3xl bg-[#131510] border border-white/[0.06] animate-pulse" />
        <div className="space-y-6">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-44 rounded-2xl bg-[#131510] border border-white/[0.05] animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (isRegionDisabled) {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-8 py-20 text-center">
        <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-center text-amber-400 mx-auto mb-4">
          <Globe className="w-7 h-7" />
        </div>
        <h1 className="text-2xl font-bold font-display text-white tracking-tight">
          Region Filtered Out
        </h1>
        <p className="text-sm text-zinc-400 mt-2.5 leading-relaxed">
          This category is currently hidden because its origin country is excluded in your Content Regions settings.
        </p>
        <div className="flex items-center justify-center gap-3 mt-6">
          <button
            type="button"
            onClick={() => navigate('/settings')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-semibold transition-colors cursor-pointer"
          >
            <Sliders className="w-4 h-4" />
            <span>Customize Content Regions</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            Back Home
          </button>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-8 py-20 text-center">
        <h1 className="text-2xl font-bold font-display text-white">Category Unavailable</h1>
        <p className="text-sm text-zinc-400 mt-2">{error || 'This category could not be found.'}</p>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="mt-6 px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 text-sm font-semibold transition-colors cursor-pointer"
        >
          Return Home
        </button>
      </div>
    );
  }

  const { category, rows } = data;

  const unifiedHeroSlides: UnifiedHeroSlide[] = heroSlides.map((media, idx) => ({
    media,
    listLabel: `${category.shortName} Spotlight`,
    rankNumber: idx + 1
  }));

  const heroCustomCount = heroConfig.selectedRowIds.length + heroConfig.pinnedItems.length;

  const filteredRows = (rows || []).map(row => {
    let items = [...row.items];
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      items = items.filter(i => (i.title || '').toLowerCase().includes(q) || (i.overview || '').toLowerCase().includes(q));
    }
    if (filterSort === 'vote_average.desc') {
      items.sort((a, b) => (b.voteAverage || 0) - (a.voteAverage || 0));
    } else if (filterSort === 'popularity.desc') {
      items.sort((a, b) => (b.voteAverage || 0) - (a.voteAverage || 0));
    } else if (filterSort === 'release_date.desc') {
      items.sort((a, b) => String(b.year || '').localeCompare(String(a.year || '')));
    } else if (filterSort === 'mdblist_rank') {
      items.sort((a, b) => (a.rank || 0) - (b.rank || 0));
    }
    return { ...row, items };
  }).filter(row => {
    if (selectedRowId !== 'all' && row.id !== selectedRowId) return false;
    return row.items.length > 0;
  });

  return (
    <div className="min-h-screen bg-transparent text-white flex flex-col pb-24 w-full">
      {/* Unified Full-Bleed Backdrop Hero Showcase */}
      <UnifiedHeroShowcase
        slides={unifiedHeroSlides}
        trackingMap={trackingMap}
        onSelectMedia={onSelectMedia}
        onWatchNow={media =>
          navigate(
            media.mediaType === 'tv'
              ? `/sources/tv/${encodeURIComponent(media.id)}/1/1`
              : `/sources/movie/${encodeURIComponent(media.id)}`
          )
        }
        onQuickAction={onQuickAction}
        ariaLabel={`${category.name} Featured Showcase`}
        fallbackBackdropUrl={category.backdropUrl}
        fallbackEyebrow={`${category.shortName} Spotlight`}
        fallbackTitle={category.name}
        fallbackSubtitle={category.tagline || category.description}
        onOpenHeroPicker={() => setIsHeroPickerOpen(true)}
        heroCustomCount={heroCustomCount}
        heroPickerTitle={`Select rows for ${category.name} Hero`}
        brandBadge={
          <div className="inline-flex flex-wrap items-center gap-2 text-xs text-zinc-200">
            <span className="font-display font-bold tracking-tight text-white">{category.name}</span>
            {category.originCountries.length > 0 && (
              <>
                <span aria-hidden="true" className="text-zinc-500">·</span>
                <span className="text-zinc-300">{category.originCountries.join(', ')}</span>
              </>
            )}
            <span aria-hidden="true" className="text-zinc-500">·</span>
            <span className="tabular-nums text-zinc-300">{rows.length} Curated Rows</span>
          </div>
        }

        topBarRight={
          <button
            type="button"
            onClick={() => loadCategory(true)}
            disabled={isRefreshing}
            aria-label="Refresh category catalog"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/50 hover:bg-black/75 backdrop-blur-md border border-white/15 text-zinc-100 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        }
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-8 pt-6 w-full">
        {/* MDBList Dynamic Filters & Sort Bar */}
      <section
        aria-label="MDBList Filters"
        className="mb-6 p-3 sm:p-3.5 rounded-xl bg-[#131510] border border-white/[0.08] flex flex-wrap items-center gap-3"
      >
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-300 pr-1">
          <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400" />
          <span>MDBList &amp; Trakt Filters</span>
        </div>

        {/* Sort Order */}
        <label className="flex items-center gap-1.5 text-xs text-zinc-400">
          <span>Sort</span>
          <select
            value={filterSort}
            onChange={e => setFilterSort(e.target.value)}
            className="bg-[#0b0c09] text-zinc-100 border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs font-medium focus:outline-none focus:border-amber-400 cursor-pointer"
          >
            <option value="">Default (Curated Order)</option>
            <option value="mdblist_rank">MDBList Rank</option>
            <option value="vote_average.desc">IMDb Rating</option>
            <option value="popularity.desc">Most Popular (Votes)</option>
            <option value="release_date.desc">Newest Releases</option>
          </select>
        </label>

        {/* Row Filter */}
        <label className="flex items-center gap-1.5 text-xs text-zinc-400">
          <span>Row Filter</span>
          <select
            value={selectedRowId}
            onChange={e => setSelectedRowId(e.target.value)}
            className="bg-[#0b0c09] text-zinc-100 border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs font-medium focus:outline-none focus:border-amber-400 cursor-pointer max-w-[200px] truncate"
          >
            <option value="all">All Rows ({rows.length})</option>
            {rows.map(r => (
              <option key={r.id} value={r.id}>{r.title}</option>
            ))}
          </select>
        </label>

        {/* Search Filter */}
        <div className="flex items-center gap-1.5 ml-auto">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-500" />
            <input
              type="text"
              placeholder={`Search in ${category.shortName}...`}
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="bg-[#0b0c09] text-zinc-100 placeholder-zinc-500 border border-white/[0.1] rounded-lg pl-8 pr-3 py-1.5 text-xs font-medium focus:outline-none focus:border-amber-400 w-44 sm:w-56"
            />
          </div>
          {(filterSort || selectedRowId !== 'all' || searchQuery) && (
            <button
              type="button"
              onClick={() => { setFilterSort(''); setSelectedRowId('all'); setSearchQuery(''); }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-400/15 hover:bg-amber-300/25 border border-amber-400/30 text-amber-300 text-xs font-semibold transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </section>

      {/* Render All Category Rows */}
      <div className="space-y-4">
        {filteredRows.length === 0 ? (
          <div className="py-16 text-center text-zinc-400 text-sm">
            No titles matched this filter or search query.
          </div>
        ) : (
          filteredRows.map(row => (
            <CategoryRowShelf
              key={row.id}
              row={row}
              categoryId={category.id}
              trackingMap={trackingMap}
              onSelectMedia={onSelectMedia}
              onQuickAction={onQuickAction}
              onOpenNuvio={onOpenNuvio}
              onSeeAll={() => navigate(`/see-all/category/${category.id}/${row.id}`)}
            />
          ))
        )}
      </div>

      {/* Debug: Sources and Request Endpoints */}
      <footer className="mt-12 pt-6 border-t border-white/[0.06] text-xs text-zinc-400">
        <details className="rounded-xl bg-[#131510] border border-white/[0.08] p-4 group">
          <summary className="font-semibold text-zinc-300 cursor-pointer flex items-center justify-between select-none">
            <span>Debug: {category.name} Sources &amp; Request Endpoints</span>
            <span className="text-[10px] font-mono text-zinc-500 uppercase">Click to view details</span>
          </summary>
          <div className="mt-3 space-y-2 font-mono text-[11px] text-zinc-400 break-all">
            {rows.map(r => (
              <div key={r.id} className="p-2 rounded bg-black/40">
                <span className="text-amber-400 font-bold">{r.title}: </span>
                <span>{r.source} &rarr; </span>
                <span className="text-zinc-500">{r.sourceUrl}</span>
              </div>
            ))}
          </div>
        </details>
      </footer>

      <HeroRowPickerModal
        isOpen={isHeroPickerOpen}
        onClose={() => setIsHeroPickerOpen(false)}
        title={category.name}
        config={heroConfig}
        defaultMaxSlides={6}
        sourceRows={heroSourceRows}
        onChangeConfig={handleUpdateHeroConfig}
      />
      </div>
    </div>
  );
};
