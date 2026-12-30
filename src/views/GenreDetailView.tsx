import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  RefreshCw,
  ExternalLink,
  SlidersHorizontal,
  RotateCcw
} from 'lucide-react';
import {
  GenrePageData,
  GenreScopeMode,
  GenreSectionKey,
  GenreSortKey,
  NormalizedMediaStub,
  TrackingRecord
} from '../types/index.js';
import { api } from '../services/api.js';
import { MediaCard } from '../components/media/MediaCard.js';
import {
  HeroRowPickerModal,
  HeroViewConfig,
  HeroRowSourceOption,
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

const SUB_GENRE_OPTIONS: Array<{ slug: string; label: string }> = [
  { slug: 'action', label: 'Action' },
  { slug: 'adventure', label: 'Adventure' },
  { slug: 'animation', label: 'Animation' },
  { slug: 'comedy', label: 'Comedy' },
  { slug: 'crime', label: 'Crime' },
  { slug: 'documentary', label: 'Documentary' },
  { slug: 'drama', label: 'Drama' },
  { slug: 'family', label: 'Family' },
  { slug: 'fantasy', label: 'Fantasy' },
  { slug: 'history', label: 'History' },
  { slug: 'horror', label: 'Horror' },
  { slug: 'k-drama', label: 'K-Drama' },
  { slug: 'martial-arts', label: 'Martial Arts' },
  { slug: 'music', label: 'Music & Musical' },
  { slug: 'mystery', label: 'Mystery' },
  { slug: 'romance', label: 'Romance' },
  { slug: 'romantic-comedy', label: 'Romantic Comedy' },
  { slug: 'science-fiction', label: 'Sci-Fi' },
  { slug: 'sports', label: 'Sports' },
  { slug: 'stand-up-comedy', label: 'Stand-Up Comedy' },
  { slug: 'superhero', label: 'Superhero' },
  { slug: 'thriller', label: 'Thriller' },
  { slug: 'war', label: 'War' },
  { slug: 'western', label: 'Western' }
];

type EraFilterKey = 'all' | '2020s' | '2010s' | '2000s' | 'classic';

function eraToYears(era: EraFilterKey): { minYear?: number; maxYear?: number } {
  switch (era) {
    case '2020s':
      return { minYear: 2020 };
    case '2010s':
      return { minYear: 2010, maxYear: 2019 };
    case '2000s':
      return { minYear: 2000, maxYear: 2009 };
    case 'classic':
      return { maxYear: 1999 };
    default:
      return {};
  }
}

function formatSourceLabel(source?: 'mdblist' | 'trakt' | 'tmdb'): string {
  if (source === 'mdblist' || source === 'trakt') return 'MDBList';
  return 'TMDB Discovery';
}

interface GenreDetailViewProps {
  genreSlug: string;
  initialScope?: GenreScopeMode;
  initialMediaType?: 'all' | 'movie' | 'tv';
  trackingMap: Record<string, TrackingRecord>;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (
    action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite',
    media: NormalizedMediaStub
  ) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
}

interface HorizontalShelfProps {
  title: string;
  subtitle: string;
  sourceNote?: string;
  items: NormalizedMediaStub[];
  trackingMap: Record<string, TrackingRecord>;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (
    action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite',
    media: NormalizedMediaStub
  ) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
  onSeeAll: () => void;
}

const HorizontalShelf: React.FC<HorizontalShelfProps> = ({
  title,
  subtitle,
  sourceNote,
  items,
  trackingMap,
  onSelectMedia,
  onQuickAction,
  onOpenNuvio,
  onSeeAll
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const orientation = usePosterOrientation();
  const isLandscape = orientation === 'landscape';

  if (!items || items.length === 0) return null;

  const scrollTrack = (direction: 'left' | 'right') => {
    const el = trackRef.current;
    if (!el) return;
    const distance = el.clientWidth * 0.78;
    el.scrollBy({ left: direction === 'left' ? -distance : distance, behavior: 'smooth' });
  };

  return (
    <section className="py-6 border-t border-white/[0.06] group/shelf">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-4">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-bold font-display text-white tracking-tight">
            {title}
          </h2>
          <p className="text-xs sm:text-sm text-zinc-400 mt-0.5 flex flex-wrap items-center gap-x-2">
            <span>{subtitle}</span>
            {sourceNote && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-zinc-500">{sourceNote}</span>
              </>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={onSeeAll}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-400 hover:text-amber-300 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto py-1"
        >
          <span>See All</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="relative">
        <button
          type="button"
          onClick={() => scrollTrack('left')}
          aria-label={`Scroll ${title} left`}
          className="hidden sm:flex absolute left-0 top-0 bottom-0 z-20 w-11 bg-gradient-to-r from-[#0b0c09]/95 via-[#0b0c09]/60 to-transparent items-center justify-center text-white opacity-0 group-hover/shelf:opacity-100 transition-opacity duration-200 hover:text-amber-400 cursor-pointer"
        >
          <ChevronLeft className="w-7 h-7" />
        </button>

        <div
          ref={trackRef}
          className="flex items-stretch gap-4 overflow-x-auto no-scrollbar scroll-smooth py-1"
        >
          {items.slice(0, 20).map(media => (
            <MediaCard
              key={`${title}:${media.id}`}
              media={media}
              tracking={trackingMap[media.id]}
              aspectRatio={isLandscape ? 'backdrop' : 'poster'}
              layout="row"
              onSelect={onSelectMedia}
              onQuickAction={onQuickAction}
              onOpenNuvio={onOpenNuvio}
            />
          ))}

          {items.length >= 12 && (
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
          aria-label={`Scroll ${title} right`}
          className="hidden sm:flex absolute right-0 top-0 bottom-0 z-20 w-11 bg-gradient-to-l from-[#0b0c09]/95 via-[#0b0c09]/60 to-transparent items-center justify-center text-white opacity-0 group-hover/shelf:opacity-100 transition-opacity duration-200 hover:text-amber-400 cursor-pointer"
        >
          <ChevronRight className="w-7 h-7" />
        </button>
      </div>
    </section>
  );
};

export const GenreDetailView: React.FC<GenreDetailViewProps> = ({
  genreSlug,
  initialScope,
  initialMediaType,
  trackingMap,
  onSelectMedia,
  onQuickAction,
  onOpenNuvio
}) => {
  const { navigate } = useRouter();
  const [scope, setScope] = useState<GenreScopeMode | undefined>(initialScope);
  const [mediaType, setMediaType] = useState<'all' | 'movie' | 'tv'>(
    initialMediaType || (initialScope === 'anime' ? 'tv' : 'all')
  );
  const [data, setData] = useState<GenrePageData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const heroScopeKey = `genre:${scope || 'all'}:${genreSlug}`;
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

  const heroSourceRows = useMemo<HeroRowSourceOption[]>(() => {
    if (!data) return [];
    const list: HeroRowSourceOption[] = [];
    if (data.top10?.items?.length) {
      list.push({ id: 'top10', label: data.top10.title || 'Top 10 Ranked', items: data.top10.items });
    }
    if (data.trending?.items?.length) {
      list.push({ id: 'trending', label: data.trending.title || 'Trending', items: data.trending.items });
    }
    if (data.airingAnime?.items?.length) {
      list.push({ id: 'airingAnime', label: data.airingAnime.title || 'Currently Airing Anime', items: data.airingAnime.items });
    }
    if (data.popular?.items?.length) {
      list.push({ id: 'popular', label: data.popular.title || 'Popular', items: data.popular.items });
    }
    if (data.recent?.items?.length) {
      list.push({ id: 'recent', label: data.recent.title || 'Recently Released', items: data.recent.items });
    }
    for (const col of data.collections || []) {
      if (col.items?.length) {
        list.push({ id: `collection:${col.id}`, label: col.title, items: col.items });
      }
    }
    return list;
  }, [data]);

  const heroSlides = useMemo(
    () => resolveHeroViewSlides(heroConfig, heroSourceRows, data?.featured || data?.top10?.items || []),
    [heroConfig, heroSourceRows, data?.featured, data?.top10?.items]
  );

  // MDBList Dynamic Filters
  const [filterSort, setFilterSort] = useState<GenreSortKey | undefined>(undefined);
  const [minRating, setMinRating] = useState<number>(0);
  const [era, setEra] = useState<EraFilterKey>('all');
  const [subGenre, setSubGenre] = useState<string>('');

  const top10TrackRef = useRef<HTMLDivElement>(null);
  const subgenreRailRef = useRef<HTMLDivElement>(null);

  const hasActiveFilters = Boolean(filterSort || minRating > 0 || era !== 'all' || subGenre);

  // Keep local scope/mediaType/filters synced when navigating between genre pages
  useEffect(() => {
    setScope(initialScope);
    setMediaType(initialMediaType || (initialScope === 'anime' ? 'tv' : 'all'));
    setFilterSort(undefined);
    setMinRating(0);
    setEra('all');
    setSubGenre('');
  }, [genreSlug, initialScope, initialMediaType]);

  const loadGenrePage = useCallback(
    async (forceRefresh = false) => {
      if (forceRefresh) setIsRefreshing(true);
      else setIsLoading(true);
      setError(null);
      const { minYear, maxYear } = eraToYears(era);
      try {
        const res = await api.getGenrePage(genreSlug, {
          scope,
          mediaType,
          refresh: forceRefresh,
          minRating: minRating > 0 ? minRating : undefined,
          minYear,
          maxYear,
          subGenre: subGenre || undefined,
          sort: filterSort
        });
        setData(res);
        setScope(res.scope);
        setMediaType(res.mediaType);
      } catch (err: any) {
        setError(err?.message || `Unable to load genre "${genreSlug}"`);
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [genreSlug, scope, mediaType, minRating, era, subGenre, filterSort]
  );

  useEffect(() => {
    loadGenrePage(false);
  }, [loadGenrePage]);

  const handleResetFilters = () => {
    setFilterSort(undefined);
    setMinRating(0);
    setEra('all');
    setSubGenre('');
  };



  // Contextual "See All" navigation preserving Genre ID, Name, Scope, Content Type, MDBList Filters, Sort Order, Collection
  const navigateSeeAll = (
    section: GenreSectionKey,
    opts?: {
      source?: 'mdblist' | 'trakt' | 'tmdb';
      sort?: GenreSortKey;
      collectionId?: string;
    }
  ) => {
    if (!data) return;
    const effectiveScope = data.scope;
    const { minYear, maxYear } = eraToYears(era);
    const params = new URLSearchParams();
    params.set('section', section);
    params.set('scope', effectiveScope);
    params.set('type', data.mediaType);
    params.set('source', opts?.source || 'tmdb');
    if (opts?.sort) params.set('sort', opts.sort);
    else if (filterSort) params.set('sort', filterSort);
    else if (section === 'recent') params.set('sort', 'release_date.desc');
    else if (section === 'top10' || section === 'trending') params.set('sort', 'vote_average.desc');
    else params.set('sort', 'popularity.desc');
    if (opts?.collectionId) params.set('collectionId', opts.collectionId);
    if (minRating > 0) params.set('minRating', String(minRating));
    if (minYear) params.set('minYear', String(minYear));
    if (maxYear) params.set('maxYear', String(maxYear));
    if (subGenre) params.set('subGenre', subGenre);

    const basePath =
      effectiveScope === 'anime'
        ? `/anime/genre/${encodeURIComponent(data.genre.slug)}/see-all`
        : `/genre/${encodeURIComponent(data.genre.slug)}/see-all`;
    navigate(`${basePath}?${params.toString()}`);
  };

  const handleScopeSwitch = (nextScope: GenreScopeMode) => {
    if (!data || nextScope === data.scope) return;
    const nextType = nextScope === 'anime' ? 'tv' : 'all';
    if (nextScope === 'anime') {
      navigate(`/anime/genre/${encodeURIComponent(data.genre.slug)}?type=${nextType}`, { replace: true });
    } else {
      navigate(`/genre/${encodeURIComponent(data.genre.slug)}?scope=general&type=${nextType}`, { replace: true });
    }
    setScope(nextScope);
    setMediaType(nextType);
  };

  const handleMediaTypeSwitch = (nextType: 'all' | 'movie' | 'tv') => {
    if (nextType === mediaType) return;
    setMediaType(nextType);
  };

  const scrollTop10 = (dir: 'left' | 'right') => {
    const el = top10TrackRef.current;
    if (!el) return;
    el.scrollBy({ left: dir === 'left' ? -el.clientWidth * 0.78 : el.clientWidth * 0.78, behavior: 'smooth' });
  };

  if (isLoading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-8 py-8 w-full flex flex-col gap-8">
        <div className="h-8 w-64 rounded-lg bg-white/[0.06] animate-pulse" />
        <div className="h-[340px] sm:h-[420px] rounded-2xl bg-[#131510] border border-white/[0.06] animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="aspect-video rounded-xl bg-[#131510] border border-white/[0.05] animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-8 py-20 text-center">
        <h1 className="text-2xl font-bold font-display text-white">Genre Page Unavailable</h1>
        <p className="text-sm text-zinc-400 mt-2">{error || `The genre "${genreSlug}" could not be found or is not accepted by our sources.`}</p>
        <button
          type="button"
          onClick={() => navigate('/genres')}
          className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 text-sm font-semibold transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Back to Genres</span>
        </button>
      </div>
    );
  }

  const displayTitle =
    data.scope === 'anime' && !data.genre.animeFocused && !data.genre.name.toLowerCase().includes('anime')
      ? `${data.genre.name} Anime`
      : data.genre.name;

  const unifiedHeroSlides: UnifiedHeroSlide[] = heroSlides.map((media, idx) => ({
    media,
    listLabel: `Featured in ${displayTitle}`,
    rankNumber: media.rank || idx + 1
  }));

  const heroCustomCount = heroConfig.selectedRowIds.length + heroConfig.pinnedItems.length;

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
        ariaLabel={`${displayTitle} Featured Showcase`}
        fallbackEyebrow={data.genre.classificationLabel}
        fallbackTitle={displayTitle}
        fallbackSubtitle={data.genre.description}
        onOpenHeroPicker={() => setIsHeroPickerOpen(true)}
        heroCustomCount={heroCustomCount}
        heroPickerTitle={`Select rows for ${displayTitle} Hero`}
        brandBadge={
          <div className="inline-flex items-center gap-2 text-xs text-zinc-200">
            <span
              className="inline-block w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: data.genre.accentHex }}
              aria-hidden="true"
            />
            <span className="font-display font-bold tracking-tight text-white">{displayTitle}</span>
            <span aria-hidden="true" className="text-zinc-500">·</span>
            <span className="text-zinc-300">{data.genre.classificationLabel}</span>
          </div>
        }
        topBarLeft={
          <button
            type="button"
            onClick={() => navigate('/genres')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/45 hover:bg-black/70 backdrop-blur-md border border-white/15 text-xs font-semibold text-zinc-100 transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4 text-[var(--accent-pineapple)]" />
            <span>Genres</span>
          </button>
        }
        topBarRight={
          <>
            {data.genre.supportsGeneralScope && data.genre.supportsAnimeScope && (
              <div className="flex items-center gap-1 p-1 bg-black/50 backdrop-blur-md border border-white/15 rounded-xl">
                <button
                  type="button"
                  onClick={() => handleScopeSwitch('general')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    data.scope === 'general' ? 'bg-amber-400 text-zinc-950 font-bold' : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  General
                </button>
                <button
                  type="button"
                  onClick={() => handleScopeSwitch('anime')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    data.scope === 'anime' ? 'bg-amber-400 text-zinc-950 font-bold' : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  Anime
                </button>
              </div>
            )}

            <div className="flex items-center gap-1 p-1 bg-black/50 backdrop-blur-md border border-white/15 rounded-xl">
              {(['all', 'movie', 'tv'] as const).map(tab => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => handleMediaTypeSwitch(tab)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    mediaType === tab ? 'bg-white text-zinc-950' : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  {tab === 'all' ? 'All' : tab === 'movie' ? 'Movies' : 'Series'}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => loadGenrePage(true)}
              disabled={isRefreshing}
              aria-label="Refresh genre page"
              className="p-2 rounded-xl bg-black/50 hover:bg-black/75 backdrop-blur-md border border-white/15 text-zinc-200 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
            </button>
          </>
        }
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-8 pt-6 w-full">
        {/* MDBList Dynamic Filters Bar */}
      <section
        aria-label="MDBList Filters"
        className="mb-6 p-3 sm:p-3.5 rounded-xl bg-[#131510] border border-white/[0.08] flex flex-wrap items-center gap-3"
      >
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-300 pr-1">
          <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400" />
          <span>MDBList Filters</span>
        </div>

        {/* Sort Order */}
        <label className="flex items-center gap-1.5 text-xs text-zinc-400">
          <span>Sort</span>
          <select
            value={filterSort || ''}
            onChange={e => setFilterSort((e.target.value || undefined) as GenreSortKey | undefined)}
            className="bg-[#0b0c09] text-zinc-100 border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs font-medium focus:outline-none focus:border-amber-400 cursor-pointer"
          >
            <option value="">Default (Per Row)</option>
            <option value="mdblist_rank">MDBList Rank</option>
            <option value="vote_average.desc">IMDb Rating</option>
            <option value="mdblist_score">MDBList Score</option>
            <option value="popularity.desc">Most Popular (Votes)</option>
            <option value="release_date.desc">Newest Releases</option>
          </select>
        </label>

        {/* Minimum Rating */}
        <label className="flex items-center gap-1.5 text-xs text-zinc-400">
          <span>Rating</span>
          <select
            value={String(minRating)}
            onChange={e => setMinRating(parseFloat(e.target.value) || 0)}
            className="bg-[#0b0c09] text-zinc-100 border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs font-medium focus:outline-none focus:border-amber-400 cursor-pointer"
          >
            <option value="0">Any Rating</option>
            <option value="6.5">6.5+ IMDb</option>
            <option value="7.5">7.5+ IMDb</option>
            <option value="8">8.0+ IMDb</option>
          </select>
        </label>

        {/* Era / Release Window */}
        <label className="flex items-center gap-1.5 text-xs text-zinc-400">
          <span>Era</span>
          <select
            value={era}
            onChange={e => setEra(e.target.value as EraFilterKey)}
            className="bg-[#0b0c09] text-zinc-100 border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs font-medium focus:outline-none focus:border-amber-400 cursor-pointer"
          >
            <option value="all">All Years</option>
            <option value="2020s">2020s</option>
            <option value="2010s">2010s</option>
            <option value="2000s">2000s</option>
            <option value="classic">Classic (Pre-2000)</option>
          </select>
        </label>

        {/* Secondary Genre Combo (MDBList filter_genre AND) */}
        <label className="flex items-center gap-1.5 text-xs text-zinc-400">
          <span>+ Genre</span>
          <select
            value={subGenre}
            onChange={e => setSubGenre(e.target.value)}
            className="bg-[#0b0c09] text-zinc-100 border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs font-medium focus:outline-none focus:border-amber-400 cursor-pointer"
          >
            <option value="">None</option>
            {SUB_GENRE_OPTIONS.filter(g => g.slug !== data.genre.slug).map(g => (
              <option key={g.slug} value={g.slug}>
                {g.label}
              </option>
            ))}
          </select>
        </label>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={handleResetFilters}
            className="ml-auto inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-400/15 hover:bg-amber-300/25 border border-amber-400/30 text-amber-300 text-xs font-semibold transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset</span>
          </button>
        )}
      </section>

      {/* Subgenres Horizontal Chip Bar */}
      <div className="flex items-center gap-2 pb-3 mb-6">
        <span className="text-xs font-mono font-bold text-zinc-400 uppercase tracking-wider shrink-0 mr-1">
          Subgenres:
        </span>
        <button
          type="button"
          onClick={() => subgenreRailRef.current?.scrollBy({ left: -280, behavior: 'smooth' })}
          aria-label="Scroll subgenres left"
          className="hidden sm:inline-flex items-center justify-center w-8 h-8 rounded-full bg-[#131510] border border-white/10 text-zinc-400 hover:text-white hover:border-white/30 transition-colors cursor-pointer shrink-0"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <div ref={subgenreRailRef} className="flex items-center gap-2 overflow-x-auto no-scrollbar scroll-smooth min-w-0 flex-1">
          <button
            type="button"
            onClick={() => setSubGenre('')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all border cursor-pointer shrink-0 ${
              !subGenre
                ? 'bg-amber-400 text-zinc-950 border-amber-400 font-bold shadow-md'
                : 'bg-[#131510] text-zinc-300 border-white/10 hover:border-white/30 hover:text-white hover:bg-white/5'
            }`}
          >
            All Subgenres
          </button>
          {SUB_GENRE_OPTIONS.filter(g => g.slug !== data.genre.slug).map(opt => {
            const isActive = subGenre === opt.slug;
            return (
              <button
                key={opt.slug}
                type="button"
                onClick={() => setSubGenre(opt.slug)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all border cursor-pointer shrink-0 ${
                  isActive
                    ? 'bg-amber-400 text-zinc-950 border-amber-400 font-bold shadow-md'
                    : 'bg-[#131510] text-zinc-300 border-white/10 hover:border-white/30 hover:text-white hover:bg-white/5'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => subgenreRailRef.current?.scrollBy({ left: 280, behavior: 'smooth' })}
          aria-label="Scroll subgenres right"
          className="hidden sm:inline-flex items-center justify-center w-8 h-8 rounded-full bg-[#131510] border border-white/10 text-zinc-400 hover:text-white hover:border-white/30 transition-colors cursor-pointer shrink-0"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Top 10 Ranked Leaderboard (MDBList & Trakt Primary) */}
      {data.top10.items.length > 0 && (
        <section className="py-6 border-t border-white/[0.06] group/top10">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-5">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400 mb-1">
                <span className="font-semibold text-amber-400">
                  {data.top10.rankingSource === 'MDBList' || data.top10.rankingSource === 'Trakt'
                    ? 'Live Trending Top 10'
                    : 'TMDB Top All Time 10'}
                </span>
                {data.top10.listSlug && data.top10.listUrl && (
                  <>
                    <span aria-hidden="true">·</span>
                    <a
                      href={data.top10.listUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 hover:text-zinc-200 transition-colors"
                    >
                      <span className="font-mono">{data.top10.listSlug}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{data.top10.totalRankedItems} titles</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-bold font-display text-white tracking-tight">
                {data.top10.title}
              </h2>
            </div>

            <button
              type="button"
              onClick={() =>
                navigateSeeAll('top10', {
                  source:
                    data.top10.rankingSource === 'Trakt'
                      ? 'trakt'
                      : data.top10.rankingSource === 'MDBList'
                      ? 'mdblist'
                      : 'tmdb',
                  sort: filterSort || (data.top10.rankingSource === 'MDBList' ? 'mdblist_rank' : 'vote_average.desc')
                })
              }
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-400 hover:text-amber-300 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto py-1"
            >
              <span>See All Rankings</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => scrollTop10('left')}
              aria-label="Scroll Top 10 left"
              className="hidden sm:flex absolute left-0 top-0 bottom-0 z-20 w-11 bg-gradient-to-r from-[#0b0c09]/95 via-[#0b0c09]/60 to-transparent items-center justify-center text-white opacity-0 group-hover/top10:opacity-100 transition-opacity duration-200 hover:text-amber-400 cursor-pointer"
            >
              <ChevronLeft className="w-7 h-7" />
            </button>

            <div
              ref={top10TrackRef}
              className="flex items-stretch gap-5 overflow-x-auto no-scrollbar scroll-smooth py-1"
            >
              {data.top10.items.map((media, idx) => {
                const rank = media.rank || idx + 1;
                return (
                  <div
                    key={`top10:${media.id}`}
                    className="flex-none flex items-end gap-2.5"
                  >
                    <span
                      className="text-4xl sm:text-5xl font-black font-display tabular-nums leading-none text-zinc-700 select-none pb-2 w-11 text-right shrink-0"
                      aria-label={`Rank ${rank}`}
                    >
                      {String(rank).padStart(2, '0')}
                    </span>
                    <MediaCard
                      media={media}
                      tracking={trackingMap[media.id]}
                      layout="row"
                      onSelect={onSelectMedia}
                      onQuickAction={onQuickAction}
                      onOpenNuvio={onOpenNuvio}
                    />
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => scrollTop10('right')}
              aria-label="Scroll Top 10 right"
              className="hidden sm:flex absolute right-0 top-0 bottom-0 z-20 w-11 bg-gradient-to-l from-[#0b0c09]/95 via-[#0b0c09]/60 to-transparent items-center justify-center text-white opacity-0 group-hover/top10:opacity-100 transition-opacity duration-200 hover:text-amber-400 cursor-pointer"
            >
              <ChevronRight className="w-7 h-7" />
            </button>
          </div>
        </section>
      )}

      {/* Trending Titles */}
      <HorizontalShelf
        title={data.trending.title}
        subtitle={data.trending.subtitle}
        sourceNote={formatSourceLabel(data.trending.source)}
        items={data.trending.items}
        trackingMap={trackingMap}
        onSelectMedia={onSelectMedia}
        onQuickAction={onQuickAction}
        onOpenNuvio={onOpenNuvio}
          onSeeAll={() =>
            navigateSeeAll('trending', {
              source: data.trending.source,
              sort: filterSort || 'vote_average.desc'
            })
          }
        />

        {/* Currently Airing Anime (shown when in Anime scope or anime-focused genre) */}
        {data.airingAnime && data.airingAnime.items.length > 0 && (
          <HorizontalShelf
            title={data.airingAnime.title}
            subtitle={data.airingAnime.subtitle}
            sourceNote={formatSourceLabel(data.airingAnime.source)}
            items={data.airingAnime.items}
            trackingMap={trackingMap}
            onSelectMedia={onSelectMedia}
            onQuickAction={onQuickAction}
            onOpenNuvio={onOpenNuvio}
            onSeeAll={() =>
              navigateSeeAll('airing', {
                source: data.airingAnime?.source || 'tmdb',
                sort: data.airingAnime?.source === 'mdblist' ? 'mdblist_rank' : 'popularity.desc'
              })
            }
        />
      )}

      {/* Popular Titles */}
      <HorizontalShelf
        title={data.popular.title}
        subtitle={data.popular.subtitle}
        sourceNote={formatSourceLabel(data.popular.source)}
        items={data.popular.items}
        trackingMap={trackingMap}
        onSelectMedia={onSelectMedia}
        onQuickAction={onQuickAction}
        onOpenNuvio={onOpenNuvio}
        onSeeAll={() =>
          navigateSeeAll('popular', { source: data.popular.source, sort: filterSort || 'popularity.desc' })
        }
      />

      {/* Recently Released Titles */}
      <HorizontalShelf
        title={data.recent.title}
        subtitle={data.recent.subtitle}
        sourceNote={formatSourceLabel(data.recent.source)}
        items={data.recent.items}
        trackingMap={trackingMap}
        onSelectMedia={onSelectMedia}
        onQuickAction={onQuickAction}
        onOpenNuvio={onOpenNuvio}
        onSeeAll={() =>
          navigateSeeAll('recent', { source: data.recent.source, sort: 'release_date.desc' })
        }
      />

      {/* Recommended Curated Collections */}
      {data.collections.map(col => (
        <HorizontalShelf
          key={col.id}
          title={col.title}
          subtitle={col.subtitle}
          sourceNote={col.source === 'tmdb' ? 'Curated Collection' : formatSourceLabel(col.source)}
          items={col.items}
          trackingMap={trackingMap}
          onSelectMedia={onSelectMedia}
          onQuickAction={onQuickAction}
          onOpenNuvio={onOpenNuvio}
          onSeeAll={() =>
            navigateSeeAll('collection', {
              source: col.source,
              collectionId: col.id,
              sort: 'vote_average.desc'
            })
          }
        />
      ))}



      {/* Debug: Data Sources & Request URLs */}
      <footer className="mt-12 pt-6 border-t border-white/[0.06] text-xs text-zinc-400">
        <details className="rounded-xl bg-[#131510] border border-white/[0.08] p-4 group">
          <summary className="font-semibold text-zinc-300 cursor-pointer flex items-center justify-between select-none">
            <span>Debug: Row Sources &amp; Request URLs ({data.genre.name})</span>
            <span className="text-[10px] font-mono text-zinc-500 uppercase">Click to expand</span>
          </summary>
          <div className="mt-3 space-y-2 font-mono text-[11px] text-zinc-400 break-all">
            <div className="p-2 rounded bg-black/40">
              <span className="text-emerald-400 font-bold">Trending: </span>
              <span>{data.trending.source} &rarr; </span>
              <span className="text-zinc-500">{data.trending.sourceUrl || 'N/A'}</span>
            </div>
            <div className="p-2 rounded bg-black/40">
              <span className="text-amber-400 font-bold">Popular: </span>
              <span>{data.popular.source} &rarr; </span>
              <span className="text-zinc-500">{data.popular.sourceUrl || 'N/A'}</span>
            </div>
            <div className="p-2 rounded bg-black/40">
              <span className="text-amber-400 font-bold">Top Rated: </span>
              <span>{data.top10.rankingSource} &rarr; </span>
              <span className="text-zinc-500">{data.top10.sourceUrl || data.top10.listUrl || 'N/A'}</span>
            </div>
            <div className="p-2 rounded bg-black/40">
              <span className="text-sky-400 font-bold">Most Recent: </span>
              <span>{data.recent.source} &rarr; </span>
              <span className="text-zinc-500">{data.recent.sourceUrl || 'N/A'}</span>
            </div>
          </div>
        </details>
      </footer>

      <HeroRowPickerModal
        isOpen={isHeroPickerOpen}
        onClose={() => setIsHeroPickerOpen(false)}
        title={displayTitle}
        config={heroConfig}
        defaultMaxSlides={6}
        sourceRows={heroSourceRows}
        onChangeConfig={handleUpdateHeroConfig}
      />
      </div>
    </div>
  );
};
