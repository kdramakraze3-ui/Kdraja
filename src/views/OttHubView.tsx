import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Film,
  Tv,
  Play,
  Info,
  Search,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Star,
  Sparkles,
  ArrowRight,
  Layers,
  Globe,
  Smartphone
} from 'lucide-react';
import {
  ottCatalogService,
  OTT_PLATFORMS,
  OttPlatformMeta,
  FilteredOttRow,
  resolvePlatformSlug
} from '../services/ottService.js';
import { NormalizedMediaStub } from '../types/index.js';
import { useRouter } from '../router/index.js';

interface FilteredRowViewProps {
  row: FilteredOttRow;
  platformColor: string;
  onSelectMedia: (item: NormalizedMediaStub) => void;
  onPlayMedia: (item: NormalizedMediaStub) => void;
  onHoverMedia: (item: NormalizedMediaStub) => void;
  spotlightId?: string;
}

const FilteredRowView: React.FC<FilteredRowViewProps> = ({
  row,
  platformColor,
  onSelectMedia,
  onPlayMedia,
  onHoverMedia,
  spotlightId
}) => {
  const rowRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState<boolean>(false);
  const [canScrollRight, setCanScrollRight] = useState<boolean>(true);

  const updateScrollState = useCallback(() => {
    if (!rowRef.current) return;
    const { scrollLeft, scrollWidth, clientWidth } = rowRef.current;
    setCanScrollLeft(scrollLeft > 10);
    setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 10);
  }, []);

  useEffect(() => {
    const el = rowRef.current;
    if (!el) return;
    el.addEventListener('scroll', updateScrollState, { passive: true });
    updateScrollState();
    return () => el.removeEventListener('scroll', updateScrollState);
  }, [row.items, updateScrollState]);

  const handleScroll = (direction: 'left' | 'right') => {
    if (!rowRef.current) return;
    const scrollAmount = rowRef.current.clientWidth * 0.75;
    rowRef.current.scrollBy({
      left: direction === 'left' ? -scrollAmount : scrollAmount,
      behavior: 'smooth'
    });
  };

  if (!row.items || row.items.length === 0) return null;

  return (
    <div id={`row-${row.id}`} className="relative group/row flex flex-col gap-2.5 py-3 scroll-mt-36">
      {/* Row Header */}
      <div className="flex items-center justify-between gap-4 px-4 sm:px-8">
        <div className="flex items-baseline gap-2.5 min-w-0">
          <h3 className="text-base sm:text-lg font-black font-display text-white tracking-tight truncate">
            {row.title}
          </h3>
          {row.badge && (
            <span
              className="hidden sm:inline text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border"
              style={{
                backgroundColor: `${platformColor}20`,
                borderColor: `${platformColor}40`,
                color: platformColor
              }}
            >
              {row.badge}
            </span>
          )}
          <span className="hidden md:inline text-xs text-stone-400 truncate">
            {row.subtitle}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[11px] font-mono text-stone-400 px-2 py-0.5 rounded-full bg-white/5 border border-white/10">
            {row.items.length} titles
          </span>

          <div className="hidden sm:flex items-center gap-1 pl-2">
            <button
              type="button"
              onClick={() => handleScroll('left')}
              disabled={!canScrollLeft}
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-20 text-white flex items-center justify-center transition-all cursor-pointer border border-white/10"
              aria-label="Scroll left"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleScroll('right')}
              disabled={!canScrollRight}
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-20 text-white flex items-center justify-center transition-all cursor-pointer border border-white/10"
              aria-label="Scroll right"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Row Horizontal Track */}
      <div className="relative w-full">
        {canScrollLeft && (
          <button
            type="button"
            onClick={() => handleScroll('left')}
            className="absolute left-2 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-black/85 hover:bg-black text-white border border-white/20 shadow-2xl backdrop-blur-md flex items-center justify-center opacity-0 group-hover/row:opacity-100 transition-opacity cursor-pointer"
            aria-label="Scroll left"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        {canScrollRight && (
          <button
            type="button"
            onClick={() => handleScroll('right')}
            className="absolute right-2 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-black/85 hover:bg-black text-white border border-white/20 shadow-2xl backdrop-blur-md flex items-center justify-center opacity-0 group-hover/row:opacity-100 transition-opacity cursor-pointer"
            aria-label="Scroll right"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}

        <div
          ref={rowRef}
          className="flex items-stretch gap-3.5 sm:gap-4 overflow-x-auto scrollbar-none px-4 sm:px-8 py-2 scroll-smooth"
        >
          {row.items.map(item => {
            const isSpotlighted = spotlightId === item.id;

            return (
              <div
                key={item.id}
                onClick={() => onSelectMedia(item)}
                onMouseEnter={() => onHoverMedia(item)}
                className={`group relative flex flex-col gap-2 p-1.5 rounded-2xl w-[135px] sm:w-[165px] md:w-[185px] shrink-0 transition-all cursor-pointer border ${
                  isSpotlighted
                    ? 'bg-white/10 border-amber-400/50 shadow-xl ring-1 ring-amber-400/30'
                    : 'bg-white/[0.02] hover:bg-white/[0.08] border-white/10 hover:border-white/20'
                }`}
              >
                <div className="relative aspect-[2/3] rounded-xl overflow-hidden bg-black/40">
                  <img
                    src={item.posterUrl}
                    alt={item.title}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />

                  {/* Rating badge */}
                  {item.voteAverage && item.voteAverage > 0 ? (
                    <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-black/80 backdrop-blur-md text-[10px] font-bold text-amber-300 flex items-center gap-0.5 border border-white/10">
                      <Star className="w-2.5 h-2.5 fill-current" />
                      <span>{item.voteAverage.toFixed(1)}</span>
                    </span>
                  ) : null}

                  {/* Type badge */}
                  <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-black/70 backdrop-blur-md text-[9px] font-mono uppercase text-stone-300 border border-white/10">
                    {item.mediaType === 'tv' ? 'TV' : 'Film'}
                  </span>

                  {/* Hover action overlay */}
                  <div className="absolute inset-0 bg-black/65 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center gap-2 p-2.5 transition-opacity">
                    <button
                      type="button"
                      onClick={e => {
                        e.stopPropagation();
                        onPlayMedia(item);
                      }}
                      className="w-full py-1.5 rounded-lg bg-amber-400 text-zinc-950 font-bold text-xs flex items-center justify-center gap-1 shadow hover:bg-amber-300 transition-colors cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Play</span>
                    </button>
                    <button
                      type="button"
                      onClick={e => {
                        e.stopPropagation();
                        onSelectMedia(item);
                      }}
                      className="w-full py-1.5 rounded-lg bg-white/20 hover:bg-white/30 text-white font-bold text-xs flex items-center justify-center gap-1 border border-white/20 transition-colors cursor-pointer"
                    >
                      <Info className="w-3.5 h-3.5" />
                      <span>Details</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-col gap-0.5 px-0.5">
                  <h4 className="text-xs sm:text-sm font-bold text-white tracking-tight truncate group-hover:text-amber-400 transition-colors">
                    {item.title}
                  </h4>
                  <div className="flex items-center justify-between text-[11px] text-stone-400">
                    <span>{item.year || ''}</span>
                    {item.genres && item.genres[0] && (
                      <span className="truncate max-w-[85px]">{item.genres[0]}</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

interface OttHubViewProps {
  initialPlatform?: string;
  onSelectMedia?: (media: NormalizedMediaStub) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
}

export const OttHubView: React.FC<OttHubViewProps> = ({ initialPlatform, onSelectMedia, onOpenNuvio }) => {
  const { navigate } = useRouter();

  // Active hub / platform ID (default to Netflix if unspecified)
  const resolvedId = resolvePlatformSlug(initialPlatform) || 'nfx';
  const [activeHubId, setActiveHubId] = useState<string>(resolvedId);

  useEffect(() => {
    if (initialPlatform) {
      const match = resolvePlatformSlug(initialPlatform);
      if (match) setActiveHubId(match);
    }
  }, [initialPlatform]);

  const activePlatform = useMemo(
    () => ottCatalogService.getPlatformById(activeHubId),
    [activeHubId]
  );

  // Filter category tab for the hub picker: 'platform' | 'special' | 'global'
  const [hubCategoryTab, setHubCategoryTab] = useState<string>(() => {
    if (activePlatform.category) return activePlatform.category;
    return 'platform';
  });

  // Keep hubCategoryTab in sync with selected platform
  useEffect(() => {
    if (activePlatform.category) {
      setHubCategoryTab(activePlatform.category);
    }
  }, [activePlatform.category]);

  const [typeFilter, setTypeFilter] = useState<'all' | 'movie' | 'series'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [spotlightItem, setSpotlightItem] = useState<NormalizedMediaStub | null>(null);

  // Generated rows for this hub section
  const [curatedRows, setCuratedRows] = useState<FilteredOttRow[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  // Fetch full hub rows for this section
  const loadHubSection = useCallback(
    async (hubId: string, filter: 'all' | 'movie' | 'series', force = false) => {
      setIsLoading(true);
      try {
        const res = await ottCatalogService.fetchHubRows(hubId, filter, force);
        setCuratedRows(res.rows);
        if (res.allItems.length > 0) {
          setSpotlightItem(res.allItems[0]);
        }
      } catch (err) {
        console.error('Failed loading hub section:', err);
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    []
  );

  useEffect(() => {
    loadHubSection(activeHubId, typeFilter);
  }, [activeHubId, typeFilter, loadHubSection]);

  // Filter rows based on live search query
  const displayedRows = useMemo(() => {
    if (!searchQuery.trim()) return curatedRows;
    const q = searchQuery.trim().toLowerCase();
    return curatedRows
      .map(r => ({
        ...r,
        items: r.items.filter(
          it =>
            it.title.toLowerCase().includes(q) ||
            (it.overview && it.overview.toLowerCase().includes(q)) ||
            (Array.isArray(it.genres) && it.genres.some(g => g.toLowerCase().includes(q)))
        )
      }))
      .filter(r => r.items.length > 0);
  }, [curatedRows, searchQuery]);

  const handleSelectMedia = (item: NormalizedMediaStub) => {
    if (onSelectMedia) {
      onSelectMedia(item);
      return;
    }
    const mType = item.mediaType || 'movie';
    navigate(`/details/${mType}/${encodeURIComponent(item.id)}`);
  };

  const handlePlayMedia = (item: NormalizedMediaStub) => {
    const mType = item.mediaType || 'movie';
    navigate(`/sources/${mType}/${encodeURIComponent(item.id)}`);
  };

  const handleSwitchHub = (hubId: string) => {
    setActiveHubId(hubId);
    setSearchQuery('');
    navigate(`/ott/${hubId}`);
  };

  const handleRefresh = () => {
    setIsRefreshing(true);
    ottCatalogService.clearCache();
    loadHubSection(activeHubId, typeFilter, true);
  };

  // Grouped hubs for the category switcher
  const platformsList = useMemo(() => {
    if (hubCategoryTab === 'platform') return OTT_PLATFORMS.filter(p => p.category === 'platform');
    return OTT_PLATFORMS.filter(p => p.category === hubCategoryTab);
  }, [hubCategoryTab]);

  const accentColor = activePlatform.accentColor;

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-zinc-100 flex flex-col pb-24 antialiased">
      {/* Category Ribbon: Anime, K-Drama, C-Drama, J-Drama, Thai Drama, Streaming Platforms, Special, Global */}
      <div className="sticky top-16 z-30 bg-[#08090d]/95 backdrop-blur-xl border-b border-white/10 px-4 sm:px-8 py-2.5 transition-colors">
        <div className="max-w-7xl mx-auto flex flex-col gap-2.5">
          {/* Hub Category Selectors */}
          <div className="flex items-center justify-between gap-3 overflow-x-auto scrollbar-none">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => {
                  setHubCategoryTab('platform');
                  handleSwitchHub('nfx');
                }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 border ${
                  activePlatform.category === 'platform' || hubCategoryTab === 'platform'
                    ? 'bg-red-600 text-white border-red-500 shadow-[0_0_15px_rgba(229,9,20,0.35)]'
                    : 'bg-white/5 hover:bg-white/10 text-stone-400 hover:text-white border-white/5'
                }`}
              >
                <Layers className="w-3.5 h-3.5 text-red-400" />
                <span>Streaming Services (12)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setHubCategoryTab('special');
                  handleSwitchHub('curated');
                }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 border ${
                  activeHubId === 'curated' || hubCategoryTab === 'special'
                    ? 'bg-amber-400 text-zinc-950 border-amber-300 shadow-[0_0_15px_rgba(251,191,36,0.35)]'
                    : 'bg-white/5 hover:bg-white/10 text-stone-400 hover:text-white border-white/5'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                <span>Special Collections</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setHubCategoryTab('global');
                  handleSwitchHub('global');
                }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 border ${
                  activeHubId === 'global' || hubCategoryTab === 'global'
                    ? 'bg-purple-600 text-white border-purple-400 shadow-[0_0_15px_rgba(168,85,247,0.35)]'
                    : 'bg-white/5 hover:bg-white/10 text-stone-400 hover:text-white border-white/5'
                }`}
              >
                <Globe className="w-3.5 h-3.5 text-purple-400" />
                <span>Global Blockbusters</span>
              </button>
            </div>

            {/* In-Section Search Bar */}
            <div className="flex items-center gap-2 shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder={`Search ${activePlatform.name}...`}
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="pl-8 pr-3.5 py-1.5 rounded-xl bg-white/5 border border-white/15 text-xs text-stone-200 placeholder-stone-500 focus:outline-none focus:border-amber-400 transition-colors w-36 sm:w-52"
                />
              </div>

              <button
                type="button"
                onClick={handleRefresh}
                disabled={isRefreshing}
                className="p-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-stone-300 hover:text-white border border-white/10 text-xs font-semibold flex items-center transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                title="Refresh current section"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-amber-400 ${isRefreshing ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Sub-Pills for the active category (12 streaming platforms or row quick-jump links) */}
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-0.5">
            {platformsList.length > 1 ? (
              platformsList.map(p => {
                const isSelected = p.id === activeHubId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSwitchHub(p.id)}
                    className={`px-3 py-1 rounded-xl text-xs font-extrabold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0 border ${
                      isSelected
                        ? 'text-white border-white/30 shadow-lg scale-[1.02]'
                        : 'bg-white/[0.03] hover:bg-white/[0.08] text-stone-400 hover:text-white border-white/10'
                    }`}
                    style={{
                      backgroundColor: isSelected ? `${p.accentColor}25` : undefined,
                      borderColor: isSelected ? p.accentColor : undefined,
                      boxShadow: isSelected ? `0 0 16px ${p.accentColor}35` : undefined
                    }}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: p.accentColor }}
                    />
                    <span>{p.shortName}</span>
                  </button>
                );
              })
            ) : (
              curatedRows.map(r => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    const el = document.getElementById(`row-${r.id}`);
                    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                  }}
                  className="px-2.5 py-1 rounded-xl bg-white/5 hover:bg-white/10 text-stone-300 hover:text-white border border-white/10 text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>{r.title.split('(')[0].trim()}</span>
                  {r.badge && (
                    <span className="ml-1.5 text-[9px] px-1.5 py-0.5 rounded bg-white/10 font-mono text-stone-300">
                      {r.badge}
                    </span>
                  )}
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Dedicated Section Spotlight Hero */}
      {spotlightItem && !searchQuery.trim() && (
        <div className="relative w-full border-b border-white/10 bg-[#07080c] overflow-hidden min-h-[360px] sm:min-h-[420px] flex items-end">
          {spotlightItem.backdropUrl && (
            <img
              src={spotlightItem.backdropUrl}
              alt={spotlightItem.title}
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover object-[70%_25%] brightness-[0.85] contrast-[1.08] saturate-[1.15]"
            />
          )}

          {/* Ambient Glow */}
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none mix-blend-screen opacity-70 transition-all duration-500"
            style={{
              background: `radial-gradient(ellipse 70% 90% at 75% 45%, ${accentColor}55 0%, ${accentColor}18 45%, transparent 75%)`
            }}
          />

          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[var(--bg-canvas)] via-[var(--bg-canvas)]/75 to-transparent"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[var(--bg-canvas)] via-[var(--bg-canvas)]/85 to-transparent"
          />

          {/* Featured Title Details */}
          <div className="relative z-10 w-full max-w-7xl mx-auto px-4 sm:px-8 py-8 sm:py-10 flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="max-w-2xl flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <span
                  className="px-2.5 py-1 rounded-full text-[11px] font-mono font-black uppercase tracking-wider shadow-sm"
                  style={{
                    backgroundColor: `${accentColor}25`,
                    color: accentColor,
                    border: `1px solid ${accentColor}55`
                  }}
                >
                  {activePlatform.name} Featured
                </span>
                <span className="text-xs font-mono text-stone-400 uppercase">
                  {spotlightItem.mediaType === 'tv' ? 'TV Series' : 'Movie'}
                </span>
                {spotlightItem.year && (
                  <span className="text-xs font-mono text-stone-400">· {spotlightItem.year}</span>
                )}
              </div>

              {spotlightItem.logoUrl ? (
                <img
                  src={spotlightItem.logoUrl}
                  alt={spotlightItem.title}
                  className="max-h-16 sm:max-h-20 w-auto object-contain drop-shadow-[0_4px_20px_rgba(0,0,0,0.9)] my-1"
                />
              ) : (
                <h1 className="text-3xl sm:text-5xl font-black font-display text-white tracking-tight drop-shadow-md">
                  {spotlightItem.title}
                </h1>
              )}

              {spotlightItem.voteAverage && spotlightItem.voteAverage > 0 ? (
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-400/20 text-amber-300 border border-amber-400/30">
                    <Star className="w-3.5 h-3.5 fill-current" />
                    <span>{spotlightItem.voteAverage.toFixed(1)} IMDb</span>
                  </span>
                  {spotlightItem.genres && spotlightItem.genres.length > 0 && (
                    <span className="text-stone-300">
                      {spotlightItem.genres.slice(0, 3).join(' · ')}
                    </span>
                  )}
                </div>
              ) : null}

              <p className="text-sm sm:text-base text-stone-200 line-clamp-2 leading-relaxed drop-shadow">
                {spotlightItem.overview || activePlatform.tagline}
              </p>

              <div className="pt-2 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => handlePlayMedia(spotlightItem)}
                  className="px-6 py-2.5 rounded-xl font-black text-xs sm:text-sm text-zinc-950 flex items-center gap-2 shadow-xl hover:scale-105 active:scale-95 transition-all cursor-pointer"
                  style={{ backgroundColor: accentColor }}
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Watch Stream</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectMedia(spotlightItem)}
                  className="px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm bg-white/10 hover:bg-white/20 active:scale-95 text-white border border-white/20 flex items-center gap-2 shadow-md transition-all cursor-pointer"
                >
                  <Info className="w-4 h-4 text-sky-400" />
                  <span>Title Details</span>
                </button>

                {onOpenNuvio && (
                  <button
                    type="button"
                    onClick={() => onOpenNuvio(spotlightItem)}
                    className="px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm bg-emerald-500/15 hover:bg-emerald-500/25 active:scale-95 text-emerald-300 border border-emerald-400/30 flex items-center gap-2 shadow-md transition-all cursor-pointer"
                  >
                    <Smartphone className="w-4 h-4 text-emerald-400" />
                    <span>Open in Nuvio</span>
                  </button>
                )}
              </div>
            </div>

            <div className="hidden md:block shrink-0">
              <div className="w-36 rounded-2xl overflow-hidden border border-white/20 shadow-2xl">
                <img
                  src={spotlightItem.posterUrl}
                  alt={spotlightItem.title}
                  className="w-full aspect-[2/3] object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Expanded Multi-Filter Rows Container */}
      <div className="w-full max-w-7xl mx-auto pt-6 flex flex-col gap-6">
        {isLoading ? (
          <div className="py-24 flex flex-col items-center justify-center gap-3 text-stone-400">
            <div className="w-8 h-8 rounded-full border-2 border-amber-400/20 border-t-amber-400 animate-spin" />
            <span className="text-xs font-mono uppercase tracking-wider text-stone-500">
              Expanding {activePlatform.name} Catalogs Across Every Filter...
            </span>
          </div>
        ) : displayedRows.length === 0 ? (
          <div className="py-24 text-center text-stone-500">
            <p className="text-sm">No titles found for this filter in {activePlatform.name}.</p>
          </div>
        ) : (
          displayedRows.map(row => (
            <FilteredRowView
              key={row.id}
              row={row}
              platformColor={accentColor}
              onSelectMedia={handleSelectMedia}
              onPlayMedia={handlePlayMedia}
              onHoverMedia={setSpotlightItem}
              spotlightId={spotlightItem?.id}
            />
          ))
        )}
      </div>
    </div>
  );
};
