import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Search,
  ArrowLeft,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  X,
  ArrowUpRight
} from 'lucide-react';
import { NormalizedMediaStub, TrackingRecord } from '../types/index.js';
import { api } from '../services/api.js';
import { useRouter } from '../router/index.js';
import { MediaRow } from '../components/media/MediaRow.js';
import { MediaCard } from '../components/media/MediaCard.js';
import { UnifiedHeroShowcase, UnifiedHeroSlide } from '../components/media/UnifiedHeroShowcase.js';
import { useSecondaryHeroVisibility } from '../hooks/useSecondaryHeroVisibility.js';
import {
  CatalogWatchStatusFilter,
  filterCatalogItems,
} from '../utils/catalogFilters.js';
import {
  ASIAN_COUNTRIES,
  ASIAN_DRAMA_ADDON_ID,
  ASIAN_MOVIE_GENRES,
  ASIAN_OVERVIEW_CATALOGS,
  ASIAN_SEARCH_CATALOGS,
  ASIAN_SERIES_GENRES,
  AsianCatalogDescriptor,
  AsianCountryCode,
  AsianCountryConfig,
  getAsianCountryConfig,
  normalizeAsianAddonMeta
} from '../utils/asianHubCatalogs.js';

interface AsianHubViewProps {
  initialCountry?: string;
  trackingMap: Record<string, TrackingRecord>;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (
    action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite',
    media: NormalizedMediaStub
  ) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
}

type FormatFilter = 'all' | 'series' | 'movie';

interface FeedState {
  items: NormalizedMediaStub[];
  loading: boolean;
  error: string | null;
}

const SEE_ALL_STORAGE_KEY = 'pineapple_see_all_context';
const enrichedHeroMediaCache = new Map<string, NormalizedMediaStub>();

interface StarterAsianHeroSlide {
  country: AsianCountryCode;
  slide: UnifiedHeroSlide;
}

const STARTER_ASIAN_HERO_SLIDES: StarterAsianHeroSlide[] = [
  {
    country: 'kr',
    slide: {
      listLabel: 'Korean Highlight',
      rankNumber: 1,
      media: {
        id: 'tt35685457',
        imdbId: 'tt35685457',
        tmdbId: 256726,
        title: 'Tantara',
        mediaType: 'tv',
        year: 2026,
        voteAverage: 8.3,
        tagline: 'Netflix',
        genres: ['Drama', 'Historical'],
        posterUrl: 'https://images.metahub.space/poster/medium/tt35685457/img',
        backdropUrl: 'https://image.tmdb.org/t/p/original/sBozS6tNw3g3yLXv7xQVKQjza2Z.jpg',
        nativeBackdropUrl: 'https://image.tmdb.org/t/p/original/sBozS6tNw3g3yLXv7xQVKQjza2Z.jpg',
        logoUrl: 'https://image.tmdb.org/t/p/w500/fnjmiEQmZo23SNKWQq2ByFakhze.png',
        overview:
          "In years of crackdowns and fear, Korea's show world kept the lights on and the dream alive — fighting for a stage where grit could turn to glory.",
      },
    },
  },
  {
    country: 'kr',
    slide: {
      listLabel: 'Trending in Asia',
      rankNumber: 2,
      media: {
        id: 'tt39201866',
        imdbId: 'tt39201866',
        tmdbId: 293607,
        title: '100 Days of Deception',
        mediaType: 'tv',
        year: 2026,
        voteAverage: 9.2,
        tagline: 'tvN',
        genres: ['Drama', 'Romance', 'Historical'],
        posterUrl: 'https://images.metahub.space/poster/medium/tt39201866/img',
        backdropUrl: 'https://image.tmdb.org/t/p/original/3SvKCITqMtjgPIhFBjRc4yTAc4H.jpg',
        nativeBackdropUrl: 'https://image.tmdb.org/t/p/original/3SvKCITqMtjgPIhFBjRc4yTAc4H.jpg',
        logoUrl: 'https://image.tmdb.org/t/p/w500/oyoK0ZPwsKf1pBrZZD1mEwQ4aau.png',
        overview:
          "Hoping for freedom, Gyeongseong's top pickpocket infiltrates the colonial government to steal secrets — only to fall for her target's son.",
      },
    },
  },
  {
    country: 'chn',
    slide: {
      listLabel: 'Chinese Fantasy',
      rankNumber: 3,
      media: {
        id: 'tt36721183',
        imdbId: 'tt36721183',
        tmdbId: 284200,
        title: 'Liao Zhai',
        mediaType: 'tv',
        year: 2026,
        voteAverage: 8.1,
        tagline: 'Tencent Video',
        genres: ['Fantasy', 'Supernatural', 'Mystery'],
        posterUrl: 'https://images.metahub.space/poster/medium/tt36721183/img',
        backdropUrl: 'https://image.tmdb.org/t/p/original/o8xpiyAPLeVZSRrjoi2YXAerLov.jpg',
        nativeBackdropUrl: 'https://image.tmdb.org/t/p/original/o8xpiyAPLeVZSRrjoi2YXAerLov.jpg',
        logoUrl: 'https://image.tmdb.org/t/p/w500/ifE7owFGJ89YJbvp4yV60ze1hq5.png',
        overview:
          'Ancient magic and human folly collide across strange tales of spirits, underworld judges, and hidden longing.',
      },
    },
  },
  {
    country: 'chn',
    slide: {
      listLabel: 'Top Rated Asia',
      rankNumber: 4,
      media: {
        id: 'tt36982492',
        imdbId: 'tt36982492',
        tmdbId: 307853,
        title: 'Sunshine through the Rain',
        mediaType: 'tv',
        year: 2026,
        voteAverage: 9.1,
        tagline: 'Mango TV',
        genres: ['Youth', 'Romance', 'Drama'],
        posterUrl: 'https://images.metahub.space/poster/medium/tt36982492/img',
        backdropUrl: 'https://image.tmdb.org/t/p/original/hJmiiC30iBl6yrgb3kfT9BiOzjy.jpg',
        nativeBackdropUrl: 'https://image.tmdb.org/t/p/original/hJmiiC30iBl6yrgb3kfT9BiOzjy.jpg',
        logoUrl: 'https://image.tmdb.org/t/p/w500/yfBDoZ0WO4nTZM9hr9vJZcxmM9B.png',
        overview:
          'Two struggling biology students, initially rivals for a scholarship, find mutual support and solace.',
      },
    },
  },
  {
    country: 'kr',
    slide: {
      listLabel: 'K-Drama Classic',
      rankNumber: 5,
      media: {
        id: 'tmdb-tv-99966',
        tmdbId: 99966,
        title: 'All of Us Are Dead',
        mediaType: 'tv',
        year: 2022,
        voteAverage: 8.3,
        genres: ['Action', 'Drama', 'Sci-fi'],
        posterUrl: 'https://image.tmdb.org/t/p/w500/8gjbGKe5WNOaLrkoeOUPLvZ7V71.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/8j12tohv1NBZNmpU93f47sAKBbw.jpg',
        nativeBackdropUrl: 'https://image.tmdb.org/t/p/w1280/8j12tohv1NBZNmpU93f47sAKBbw.jpg',
        overview:
          'A high school becomes ground zero for a zombie virus outbreak as trapped students fight their way out.',
      },
    },
  },
  {
    country: 'jp',
    slide: {
      listLabel: 'Japanese Highlight',
      rankNumber: 6,
      media: {
        id: 'tt0156214',
        imdbId: 'tt0156214',
        tmdbId: 2661,
        title: 'Kamen Rider',
        mediaType: 'tv',
        year: 1971,
        voteAverage: 8.0,
        genres: ['Action', 'Sci-fi'],
        posterUrl: 'https://images.metahub.space/poster/medium/tt0156214/img',
        backdropUrl: 'https://image.tmdb.org/t/p/original/usLRh1bcbL0Q9X8zf6rL4OV1qrA.jpg',
        nativeBackdropUrl: 'https://image.tmdb.org/t/p/original/usLRh1bcbL0Q9X8zf6rL4OV1qrA.jpg',
        overview:
          'Takeshi Hongo escapes from Shocker and swears to protect the world as a masked hero.',
      },
    },
  },
];

function storeSeeAllContext(
  pathname: string,
  payload: {
    title: string;
    subtitle: string;
    backTo: string;
    items: NormalizedMediaStub[];
  }
) {
  try {
    sessionStorage.setItem(SEE_ALL_STORAGE_KEY, JSON.stringify({ path: pathname, ...payload }));
  } catch {}
}

function getCatalogFeedKey(
  type: 'series' | 'movie',
  catalogId: string,
  genre: string
): string {
  const cleanGenre = genre && genre !== 'All' ? genre : 'All';
  return `${type}:${catalogId}:${cleanGenre}`;
}

const CountryPreviewSection: React.FC<{
  country: AsianCountryConfig;
  formatFilter: FormatFilter;
  selectedGenre: string;
  minRating: number;
  yearFilter: string;
  watchStatus: CatalogWatchStatusFilter;
  feeds: Record<string, FeedState>;
  trackingMap: Record<string, TrackingRecord>;
  onEnsureLoaded: (catalogs: AsianCatalogDescriptor[]) => void;
  onOpenCountry: (code: AsianCountryCode) => void;
  onSeeMore: (catalog: AsianCatalogDescriptor, country: AsianCountryConfig, items: NormalizedMediaStub[]) => void;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: AsianHubViewProps['onQuickAction'];
  onOpenNuvio?: AsianHubViewProps['onOpenNuvio'];
}> = ({
  country,
  formatFilter,
  selectedGenre,
  minRating,
  yearFilter,
  watchStatus,
  feeds,
  trackingMap,
  onEnsureLoaded,
  onOpenCountry,
  onSeeMore,
  onSelectMedia,
  onQuickAction,
  onOpenNuvio
}) => {
  const sectionRef = useRef<HTMLElement | null>(null);
  const [isVisible, setIsVisible] = useState(false);

  // One focused spotlight catalog per country in Overview mode for fast, uncluttered browsing
  const spotlightCatalog = useMemo(() => {
    if (formatFilter === 'movie') {
      return country.catalogs.find(c => c.id === `${country.code}-movie-popular`) || country.catalogs[0];
    }
    if (selectedGenre !== 'All') {
      return country.catalogs.find(c => c.id === `${country.code}-popular`) || country.catalogs[0];
    }
    return country.catalogs.find(c => c.id === `${country.code}-airing`) || country.catalogs[0];
  }, [country, formatFilter, selectedGenre]);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;

    if (typeof IntersectionObserver === 'undefined') {
      setIsVisible(true);
      return;
    }

    const obs = new IntersectionObserver(
      entries => {
        if (entries.some(e => e.isIntersecting)) {
          setIsVisible(true);
          obs.disconnect();
        }
      },
      { rootMargin: '500px 0px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (isVisible && spotlightCatalog) {
      onEnsureLoaded([spotlightCatalog]);
    }
  }, [isVisible, spotlightCatalog, onEnsureLoaded]);

  const activeGenre = spotlightCatalog.supportsGenre ? selectedGenre : 'All';
  const key = getCatalogFeedKey(spotlightCatalog.type, spotlightCatalog.id, activeGenre);
  const feed = feeds[key];
  const rawItems = feed?.items || [];
  const items = filterCatalogItems(
    rawItems,
    {
      query: '',
      format: 'all',
      genre: activeGenre,
      minRating,
      yearFilter,
      watchStatus,
    },
    trackingMap,
    { skipGenreCheck: spotlightCatalog.supportsGenre || activeGenre === 'All' }
  );
  const isLoading = !feed || feed.loading;

  return (
    <section
      ref={sectionRef}
      aria-labelledby={`country-heading-${country.code}`}
      className="border-t border-white/[0.06] pt-6 sm:pt-7"
    >
      <div className="px-3.5 sm:px-7 flex flex-wrap items-center justify-between gap-3 mb-1">
        <div className="min-w-0 flex items-baseline gap-2.5 flex-wrap">
          <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-amber-400 tabular-nums">
            {country.isoLabel}
          </span>
          <h2
            id={`country-heading-${country.code}`}
            className="text-lg sm:text-xl font-bold font-display text-white tracking-tight"
          >
            {country.name}
          </h2>
          <span className="text-xs text-stone-400">{country.nativeLabel}</span>
        </div>

        <button
          type="button"
          onClick={() => onOpenCountry(country.code)}
          className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl bg-white/[0.05] hover:bg-amber-400 hover:text-zinc-950 border border-white/[0.1] hover:border-amber-400 text-xs font-semibold text-stone-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <span>Explore {country.name}</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {!isLoading && feed?.error ? (
        <div className="px-3.5 sm:px-7 py-3">
          <div className="rounded-xl bg-white/[0.03] border border-white/[0.08] px-4 py-3 flex items-center justify-between gap-3">
            <span className="text-xs text-stone-400">
              {spotlightCatalog.title} unavailable right now.
            </span>
            <button
              type="button"
              onClick={() => onEnsureLoaded([spotlightCatalog])}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-400 hover:text-amber-300 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        </div>
      ) : (
        <MediaRow
          key={`${spotlightCatalog.type}-${spotlightCatalog.id}`}
          title={spotlightCatalog.title}
          subtitle={activeGenre !== 'All' ? `${spotlightCatalog.subtitle} · ${activeGenre}` : spotlightCatalog.subtitle}
          items={items}
          trackingMap={trackingMap}
          isLoading={isLoading}
          hasMore={rawItems.length >= 16}
          onSeeMore={() => onSeeMore(spotlightCatalog, country, rawItems)}
          onSelect={onSelectMedia}
          onQuickAction={onQuickAction}
          onOpenNuvio={onOpenNuvio}
        />
      )}
    </section>
  );
};

export const AsianHubView: React.FC<AsianHubViewProps> = ({
  initialCountry,
  trackingMap,
  onSelectMedia,
  onQuickAction,
  onOpenNuvio
}) => {
  const { navigate } = useRouter();
  const [isSecondaryHeroVisible] = useSecondaryHeroVisibility();

  const resolvedCountry = useMemo(() => getAsianCountryConfig(initialCountry), [initialCountry]);
  const [activeCountry, setActiveCountry] = useState<'all' | AsianCountryCode>(
    resolvedCountry?.code || 'all'
  );

  useEffect(() => {
    setActiveCountry(resolvedCountry?.code || 'all');
  }, [resolvedCountry]);

  const [formatFilter, setFormatFilter] = useState<FormatFilter>('all');
  const [selectedGenre, setSelectedGenre] = useState<string>('All');
  const [minRating, setMinRating] = useState<number>(0);
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [watchStatus, setWatchStatus] = useState<CatalogWatchStatusFilter>('all');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState<boolean>(false);
  const [feeds, setFeeds] = useState<Record<string, FeedState>>({});
  const [isRefreshingHero, setIsRefreshingHero] = useState<boolean>(false);
  const [enrichedHeroMap, setEnrichedHeroMap] = useState<Record<string, NormalizedMediaStub>>({});
  const inFlightKeysRef = useRef<Set<string>>(new Set());

  // Search within Asian Drama & Movies addon
  const [searchInput, setSearchInput] = useState<string>('');
  const [submittedSearch, setSubmittedSearch] = useState<string>('');
  const [searchSeriesItems, setSearchSeriesItems] = useState<NormalizedMediaStub[]>([]);
  const [searchMovieItems, setSearchMovieItems] = useState<NormalizedMediaStub[]>([]);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const selectedCountryConfig = useMemo(
    () => (activeCountry === 'all' ? null : ASIAN_COUNTRIES.find(c => c.code === activeCountry) || null),
    [activeCountry]
  );

  const availableGenres = useMemo(() => {
    if (formatFilter === 'movie') return ASIAN_MOVIE_GENRES;
    return ASIAN_SERIES_GENRES;
  }, [formatFilter]);

  useEffect(() => {
    if (selectedGenre !== 'All' && !(availableGenres as readonly string[]).includes(selectedGenre)) {
      setSelectedGenre('All');
    }
  }, [availableGenres, selectedGenre]);

  const loadCatalog = useCallback(
    async (catalog: AsianCatalogDescriptor, force = false) => {
      const effectiveGenre = catalog.supportsGenre ? selectedGenre : 'All';
      const key = getCatalogFeedKey(catalog.type, catalog.id, effectiveGenre);
      if (!force && inFlightKeysRef.current.has(key)) return;

      let shouldSkip = false;
      setFeeds(prev => {
        const existing = prev[key];
        if (!force && existing && !existing.error && (existing.loading || existing.items.length > 0)) {
          shouldSkip = true;
          return prev;
        }
        return {
          ...prev,
          [key]: { items: existing?.items || [], loading: true, error: null }
        };
      });
      if (shouldSkip) return;

      inFlightKeysRef.current.add(key);
      try {
        const res = await api.fetchAddonCatalog(
          ASIAN_DRAMA_ADDON_ID,
          catalog.type,
          catalog.id,
          0,
          effectiveGenre
        );
        const fallbackType = catalog.type === 'movie' ? 'movie' : 'tv';
        const normalized = (res.items || [])
          .map(raw => normalizeAsianAddonMeta(raw, fallbackType))
          .filter((item): item is NormalizedMediaStub => Boolean(item));

        setFeeds(prev => ({
          ...prev,
          [key]: { items: normalized, loading: false, error: null }
        }));
      } catch (err: any) {
        setFeeds(prev => ({
          ...prev,
          [key]: {
            items: prev[key]?.items || [],
            loading: false,
            error: err?.message || 'Unable to load catalog'
          }
        }));
      } finally {
        inFlightKeysRef.current.delete(key);
      }
    },
    [selectedGenre]
  );

  const ensureCatalogsLoaded = useCallback(
    (catalogs: AsianCatalogDescriptor[]) => {
      for (const cat of catalogs) {
        void loadCatalog(cat, false);
      }
    },
    [loadCatalog]
  );

  // Load Pan-Asian overview rows or active country catalogs cleanly
  useEffect(() => {
    if (activeCountry === 'all') {
      ensureCatalogsLoaded(ASIAN_OVERVIEW_CATALOGS);
      // Warm up top Korea & China spotlight rows for instant above-the-fold scroll
      ensureCatalogsLoaded([
        ASIAN_COUNTRIES[0].catalogs[0],
        ASIAN_COUNTRIES[1].catalogs[0],
      ]);
      return;
    }

    const country = ASIAN_COUNTRIES.find(c => c.code === activeCountry);
    if (!country) return;

    const visibleCats = country.catalogs.filter(c =>
      formatFilter === 'all' ? true : c.type === formatFilter
    );
    ensureCatalogsLoaded(visibleCats);
  }, [activeCountry, formatFilter, ensureCatalogsLoaded]);

  const handleSelectCountry = useCallback(
    (target: 'all' | AsianCountryCode) => {
      setActiveCountry(target);
      if (target === 'all') {
        navigate('/asian-hub');
      } else {
        navigate(`/asian-hub/${encodeURIComponent(target)}`);
      }
    },
    [navigate]
  );

  const handleRunSearch = useCallback(
    async (e?: React.FormEvent) => {
      if (e) e.preventDefault();
      const q = searchInput.trim();
      setSubmittedSearch(q);
      if (!q) {
        setSearchSeriesItems([]);
        setSearchMovieItems([]);
        setSearchError(null);
        return;
      }

      setIsSearching(true);
      setSearchError(null);
      try {
        const [seriesRes, movieRes] = await Promise.all([
          api.fetchAddonCatalog(ASIAN_DRAMA_ADDON_ID, 'series', ASIAN_SEARCH_CATALOGS.series, 0, 'All', q),
          api.fetchAddonCatalog(ASIAN_DRAMA_ADDON_ID, 'movie', ASIAN_SEARCH_CATALOGS.movie, 0, 'All', q)
        ]);
        setSearchSeriesItems(
          (seriesRes.items || [])
            .map(m => normalizeAsianAddonMeta(m, 'tv'))
            .filter((x): x is NormalizedMediaStub => Boolean(x))
        );
        setSearchMovieItems(
          (movieRes.items || [])
            .map(m => normalizeAsianAddonMeta(m, 'movie'))
            .filter((x): x is NormalizedMediaStub => Boolean(x))
        );
      } catch (err: any) {
        setSearchError(err?.message || 'Search failed. Please try again.');
      } finally {
        setIsSearching(false);
      }
    },
    [searchInput]
  );

  const handleClearSearch = useCallback(() => {
    setSearchInput('');
    setSubmittedSearch('');
    setSearchSeriesItems([]);
    setSearchMovieItems([]);
    setSearchError(null);
  }, []);

  const handleOpenSeeMore = useCallback(
    (catalog: AsianCatalogDescriptor, country: AsianCountryConfig | null, items: NormalizedMediaStub[]) => {
      const effectiveGenre = catalog.supportsGenre ? selectedGenre : 'All';
      const params = new URLSearchParams();
      if (country) params.set('country', country.code);
      if (effectiveGenre !== 'All') params.set('genre', effectiveGenre);
      if (minRating > 0) params.set('minRating', String(minRating));
      if (yearFilter !== 'all') params.set('year', yearFilter);
      if (watchStatus !== 'all') params.set('status', watchStatus);
      const qs = params.toString();
      const pathname = `/see-all/asian-hub/${catalog.type}/${encodeURIComponent(catalog.id)}`;
      const fullPath = qs ? `${pathname}?${qs}` : pathname;
      const backTo = country ? `/asian-hub/${country.code}` : '/asian-hub';

      const statePayload = {
        path: pathname,
        title: country ? `${country.name} · ${catalog.title}` : catalog.title,
        subtitle:
          effectiveGenre !== 'All'
            ? `${catalog.subtitle} · ${effectiveGenre}`
            : catalog.subtitle,
        backTo,
        items
      };
      storeSeeAllContext(pathname, statePayload);
      navigate(fullPath, { state: statePayload });
    },
    [navigate, selectedGenre, minRating, yearFilter, watchStatus]
  );

  // Featured hero slide candidates pulled dynamically from live addon catalog items
  const rawHeroSlides = useMemo<UnifiedHeroSlide[]>(() => {
    const picked: UnifiedHeroSlide[] = [];
    const seen = new Set<string>();

    if (selectedCountryConfig) {
      const visibleCats = selectedCountryConfig.catalogs.filter(c =>
        formatFilter === 'all' ? true : c.type === formatFilter
      );
      for (const cat of visibleCats) {
        const effGenre = cat.supportsGenre ? selectedGenre : 'All';
        const feed = feeds[getCatalogFeedKey(cat.type, cat.id, effGenre)];
        if (!feed?.items?.length) continue;
        for (const candidate of feed.items) {
          if (seen.has(candidate.id) || (!candidate.backdropUrl && !candidate.posterUrl)) continue;
          seen.add(candidate.id);
          picked.push({
            media: candidate,
            listLabel: cat.title,
            rankNumber: picked.length + 1,
          });
          if (picked.length >= 6) return picked;
        }
      }
      return picked;
    }

    const sources: Array<{ cat: AsianCatalogDescriptor; label: string }> = [
      { cat: ASIAN_OVERVIEW_CATALOGS[0], label: 'Trending in Asia' },
      { cat: ASIAN_OVERVIEW_CATALOGS[1], label: 'Top Rated Asia' },
      { cat: ASIAN_COUNTRIES[0].catalogs[0], label: 'Korean Airing' },
      { cat: ASIAN_COUNTRIES[1].catalogs[0], label: 'Chinese Airing' },
    ];
    for (const src of sources) {
      if (formatFilter === 'movie' && src.cat.type !== 'movie') continue;
      const effGenre = src.cat.supportsGenre ? selectedGenre : 'All';
      const feed = feeds[getCatalogFeedKey(src.cat.type, src.cat.id, effGenre)];
      if (!feed?.items?.length) continue;
      for (const candidate of feed.items) {
        if (seen.has(candidate.id) || (!candidate.backdropUrl && !candidate.posterUrl)) continue;
        seen.add(candidate.id);
        picked.push({
          media: candidate,
          listLabel: src.label,
          rankNumber: picked.length + 1,
        });
        if (picked.length >= 6) return picked;
      }
    }
    return picked;
  }, [selectedCountryConfig, feeds, selectedGenre, formatFilter]);

  // Enrich top 4 hero slide items with clean TMDB widescreen backdrops & clearlogos when missing
  const rawHeroSignature = useMemo(() => rawHeroSlides.slice(0, 4).map(s => s.media.id).join('|'), [rawHeroSlides]);
  useEffect(() => {
    if (rawHeroSlides.length === 0) return;
    let cancelled = false;

    const enrichSlides = async () => {
      const candidates = rawHeroSlides.slice(0, 4);
      await Promise.all(
        candidates.map(async slide => {
          const item = slide.media;
          if (enrichedHeroMediaCache.has(item.id)) {
            const cached = enrichedHeroMediaCache.get(item.id)!;
            if (!cancelled) {
              setEnrichedHeroMap(prev => (prev[item.id] ? prev : { ...prev, [item.id]: cached }));
            }
            return;
          }

          const hasCleanTmdbBackdrop = Boolean(
            (item.nativeBackdropUrl && item.nativeBackdropUrl.includes('image.tmdb.org')) ||
              (item.backdropUrl && item.backdropUrl.includes('image.tmdb.org'))
          );
          if (hasCleanTmdbBackdrop && item.logoUrl && item.overview) {
            return;
          }

          try {
            const lookupId = item.tmdbId ? `tmdb-${item.mediaType}-${item.tmdbId}` : item.id;
            const detail = await api.getDetails(item.mediaType, lookupId);
            if (!detail || cancelled) return;

            const merged: NormalizedMediaStub = {
              ...item,
              tmdbId: detail.tmdbId || item.tmdbId,
              imdbId: detail.imdbId || item.imdbId,
              nativeBackdropUrl: detail.nativeBackdropUrl || detail.backdropUrl || item.nativeBackdropUrl,
              backdropUrl: detail.backdropUrl || detail.nativeBackdropUrl || item.backdropUrl,
              posterUrl: item.posterUrl || detail.posterUrl || '',
              nativePosterUrl: detail.nativePosterUrl || item.nativePosterUrl,
              logoUrl: item.logoUrl || detail.logoUrl,
              overview: item.overview || detail.overview,
              genres: item.genres?.length ? item.genres : detail.genres,
              voteAverage: item.voteAverage > 0 ? item.voteAverage : detail.voteAverage || 0,
              tagline: item.tagline || detail.tagline,
              year: item.year || detail.year,
            };
            enrichedHeroMediaCache.set(item.id, merged);
            if (!cancelled) {
              setEnrichedHeroMap(prev => ({ ...prev, [item.id]: merged }));
            }
          } catch {
            // Keep original addon metadata fallback gracefully
          }
        })
      );
    };

    void enrichSlides();
    return () => {
      cancelled = true;
    };
  }, [rawHeroSignature, rawHeroSlides]);

  const starterSlides = useMemo<UnifiedHeroSlide[]>(() => {
    const pool = selectedCountryConfig
      ? STARTER_ASIAN_HERO_SLIDES.filter(entry => entry.country === selectedCountryConfig.code)
      : STARTER_ASIAN_HERO_SLIDES;
    const chosen = pool.length > 0 ? pool : STARTER_ASIAN_HERO_SLIDES;
    return chosen.map((entry, idx) => ({
      ...entry.slide,
      rankNumber: idx + 1,
    }));
  }, [selectedCountryConfig]);

  const unifiedHeroSlides = useMemo<UnifiedHeroSlide[]>(() => {
    const sourceSlides = rawHeroSlides.length > 0 ? rawHeroSlides : starterSlides;
    return sourceSlides.map(slide => ({
      ...slide,
      media: enrichedHeroMap[slide.media.id] || slide.media,
    }));
  }, [rawHeroSlides, starterSlides, enrichedHeroMap]);

  const handleRefreshVisible = useCallback(async () => {
    setIsRefreshingHero(true);
    try {
      const targets = selectedCountryConfig
        ? selectedCountryConfig.catalogs.slice(0, 4)
        : ASIAN_OVERVIEW_CATALOGS;
      await Promise.all(targets.map(cat => loadCatalog(cat, true)));
    } finally {
      setIsRefreshingHero(false);
    }
  }, [selectedCountryConfig, loadCatalog]);

  const handleHeroPlay = useCallback(
    (media: NormalizedMediaStub) => {
      const targetId = media.tmdbId ? `tmdb-${media.mediaType}-${media.tmdbId}` : media.id;
      navigate(
        media.mediaType === 'tv'
          ? `/sources/tv/${encodeURIComponent(targetId)}/1/1`
          : `/sources/movie/${encodeURIComponent(targetId)}`
      );
    },
    [navigate]
  );

  const advancedFilterCount = useMemo(() => {
    let count = 0;
    if (minRating > 0) count += 1;
    if (yearFilter !== 'all') count += 1;
    if (watchStatus !== 'all') count += 1;
    return count;
  }, [minRating, yearFilter, watchStatus]);

  const activeExtraFilters = useMemo(() => {
    let count = advancedFilterCount;
    if (formatFilter !== 'all') count += 1;
    if (selectedGenre !== 'All') count += 1;
    return count;
  }, [advancedFilterCount, formatFilter, selectedGenre]);

  const resetAllFilters = useCallback(() => {
    setFormatFilter('all');
    setSelectedGenre('All');
    setMinRating(0);
    setYearFilter('all');
    setWatchStatus('all');
  }, []);

  const visibleCountryCatalogs = useMemo(() => {
    if (!selectedCountryConfig) return [];
    return selectedCountryConfig.catalogs.filter(c =>
      formatFilter === 'all' ? true : c.type === formatFilter
    );
  }, [selectedCountryConfig, formatFilter]);

  const isFilteredEmptyInCountry = useMemo(() => {
    if (!selectedCountryConfig || visibleCountryCatalogs.length === 0) return false;
    const allLoaded = visibleCountryCatalogs.every(c => {
      const effGenre = c.supportsGenre ? selectedGenre : 'All';
      const feed = feeds[getCatalogFeedKey(c.type, c.id, effGenre)];
      return feed && !feed.loading;
    });
    if (!allLoaded) return false;
    return visibleCountryCatalogs.every(c => {
      const effGenre = c.supportsGenre ? selectedGenre : 'All';
      const feed = feeds[getCatalogFeedKey(c.type, c.id, effGenre)];
      const filtered = filterCatalogItems(
        feed?.items || [],
        {
          query: '',
          format: 'all',
          genre: effGenre,
          minRating,
          yearFilter,
          watchStatus,
        },
        trackingMap,
        { skipGenreCheck: c.supportsGenre || effGenre === 'All' }
      );
      return filtered.length === 0 && !feed?.error;
    });
  }, [selectedCountryConfig, visibleCountryCatalogs, feeds, selectedGenre, minRating, yearFilter, watchStatus, trackingMap]);

  const overviewTrending = feeds[getCatalogFeedKey('series', 'mdl-trending', 'All')];
  const overviewTop = feeds[getCatalogFeedKey('series', 'mdl-top', selectedGenre)];

  return (
    <div className="min-h-screen bg-[#050507] text-zinc-100 pb-20">
      {/* Unified Cinematic Full-Bleed Hero Showcase */}
      {isSecondaryHeroVisible && (
        <UnifiedHeroShowcase
          slides={unifiedHeroSlides}
          trackingMap={trackingMap}
          onSelectMedia={onSelectMedia}
          onWatchNow={handleHeroPlay}
          onQuickAction={onQuickAction}
          autoAdvanceMs={8000}
          isLoading={false}
          fallbackBackdropUrl={starterSlides[0]?.media.backdropUrl}
          ariaLabel={
            selectedCountryConfig
              ? `${selectedCountryConfig.name} Asian Hub Spotlight`
              : 'Asian Hub Featured Spotlight'
          }
          fallbackEyebrow={
            selectedCountryConfig
              ? `Asian Hub · ${selectedCountryConfig.name}`
              : 'Asian Hub'
          }
          fallbackTitle={selectedCountryConfig ? selectedCountryConfig.name : 'Asian Drama & Cinema'}
          fallbackSubtitle={
            selectedCountryConfig
              ? selectedCountryConfig.tagline
              : 'Dramas and cinema across Korea, China, Japan, Thailand, Taiwan, Hong Kong, and the Philippines.'
          }
          brandBadge={
            <div className="inline-flex items-center gap-2 text-xs text-stone-200">
              <span className="font-display font-bold tracking-tight text-white">
                {selectedCountryConfig ? selectedCountryConfig.name : 'Asian Hub'}
              </span>
              {selectedCountryConfig && (
                <>
                  <span aria-hidden="true" className="text-white/40">·</span>
                  <span className="text-stone-300">{selectedCountryConfig.nativeLabel}</span>
                </>
              )}
            </div>
          }
          topBarLeft={
            selectedCountryConfig ? (
              <button
                type="button"
                onClick={() => handleSelectCountry('all')}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-black/55 hover:bg-black/80 border border-white/15 text-xs font-semibold text-stone-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>All Countries</span>
              </button>
            ) : undefined
          }
          topBarRight={
            <button
              type="button"
              onClick={() => void handleRefreshVisible()}
              disabled={isRefreshingHero}
              aria-label="Refresh Asian Hub catalogs"
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-black/55 hover:bg-black/80 border border-white/15 text-xs font-semibold text-stone-100 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingHero ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          }
        />
      )}

      {/* Streamlined Workspace Navigation & Filter Bar */}
      <div className="max-w-7xl mx-auto px-3.5 sm:px-7 pt-5 pb-2 space-y-3.5">
        {!isSecondaryHeroVisible && (
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h1
                style={{ textWrap: 'balance' } as React.CSSProperties}
                className="text-2xl sm:text-3xl font-black font-display tracking-tight text-white"
              >
                {selectedCountryConfig ? `${selectedCountryConfig.name} Hub` : 'Asian Hub'}
              </h1>
              <p className="text-xs sm:text-sm text-stone-400 mt-0.5">
                {selectedCountryConfig
                  ? selectedCountryConfig.tagline
                  : 'Dramas and cinema across 7 Asian regions.'}
              </p>
            </div>
            {selectedCountryConfig && (
              <button
                type="button"
                onClick={() => handleSelectCountry('all')}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-xs font-semibold text-stone-200 cursor-pointer whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>All Countries</span>
              </button>
            )}
          </div>
        )}

        {/* Country Selector Bar */}
        <div
          role="tablist"
          aria-label="Filter Asian Hub by country"
          className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeCountry === 'all'}
            onClick={() => handleSelectCountry('all')}
            className={`min-h-[40px] px-4 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
              activeCountry === 'all'
                ? 'bg-[#f5b800] text-zinc-950 border-[#f5b800]'
                : 'bg-[#0c0d13] text-stone-300 border-white/[0.08] hover:text-white hover:border-white/25'
            }`}
          >
            All Countries
          </button>

          {ASIAN_COUNTRIES.map(country => {
            const isSelected = activeCountry === country.code;
            return (
              <button
                key={country.code}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => handleSelectCountry(country.code)}
                className={`min-h-[40px] px-3.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 border flex items-center gap-2 ${
                  isSelected
                    ? 'bg-[#f5b800] text-zinc-950 border-[#f5b800] font-bold'
                    : 'bg-[#0c0d13] text-stone-300 border-white/[0.08] hover:text-white hover:border-white/25'
                }`}
              >
                <span
                  className={`text-[10px] font-mono tabular-nums ${
                    isSelected ? 'text-zinc-900' : 'text-stone-500'
                  }`}
                >
                  {country.isoLabel}
                </span>
                <span>{country.name}</span>
              </button>
            );
          })}
        </div>

        {/* Unified Single-Row Search & Filter Toolbar */}
        <div className="rounded-2xl bg-[#0c0d13] border border-white/[0.08] p-3 space-y-2.5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            {/* Search Form */}
            <form onSubmit={handleRunSearch} className="flex items-center gap-2 flex-1 max-w-lg">
              <label htmlFor="asian-hub-search" className="sr-only">
                Search Asian dramas and movies
              </label>
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="asian-hub-search"
                  type="search"
                  value={searchInput}
                  onChange={e => setSearchInput(e.target.value)}
                  placeholder="Search Asian dramas & movies..."
                  className="w-full min-h-[40px] pl-10 pr-9 rounded-xl bg-[#050507] border border-white/[0.1] focus:border-amber-400/60 focus:outline-none text-xs sm:text-sm text-white placeholder:text-stone-500"
                />
                {searchInput && (
                  <button
                    type="button"
                    aria-label="Clear Asian Hub search"
                    onClick={handleClearSearch}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                disabled={isSearching}
                className="min-h-[40px] px-4 rounded-xl bg-white/[0.08] hover:bg-amber-400 hover:text-zinc-950 border border-white/[0.1] text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                {isSearching ? 'Searching...' : 'Search'}
              </button>
            </form>

            {/* Primary Controls: Format Tabs + Genre + Expandable Filters */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center rounded-xl bg-[#050507] border border-white/[0.08] p-1">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'series', label: 'Dramas' },
                    { id: 'movie', label: 'Movies' }
                  ] as const
                ).map(tab => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFormatFilter(tab.id)}
                    className={`min-h-[32px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      formatFilter === tab.id
                        ? 'bg-amber-400 text-zinc-950 font-bold'
                        : 'text-stone-400 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <select
                aria-label="Filter Asian Hub by genre"
                value={selectedGenre}
                onChange={e => setSelectedGenre(e.target.value)}
                className="min-h-[40px] px-3 rounded-xl bg-[#050507] border border-white/[0.1] text-xs font-semibold text-white focus:border-amber-400/60 focus:outline-none cursor-pointer"
              >
                <option value="All">All Genres</option>
                {availableGenres.map(g => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>

              <button
                type="button"
                aria-expanded={showAdvancedFilters || advancedFilterCount > 0}
                onClick={() => setShowAdvancedFilters(prev => !prev)}
                className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                  showAdvancedFilters || advancedFilterCount > 0
                    ? 'bg-amber-400/15 border-amber-400/40 text-amber-300'
                    : 'bg-[#050507] border-white/[0.1] text-stone-300 hover:text-white hover:border-white/25'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>{advancedFilterCount > 0 ? `Filters (${advancedFilterCount})` : 'Filters'}</span>
              </button>

              {activeExtraFilters > 0 && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="min-h-[40px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-xs font-semibold text-amber-300 cursor-pointer whitespace-nowrap shrink-0 tabular-nums"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          {/* On-Demand Secondary Filters (Rating, Era, Watch Status) */}
          {(showAdvancedFilters || advancedFilterCount > 0) && (
            <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-white/[0.06]">
              <select
                aria-label="Filter Asian Hub by minimum rating"
                value={String(minRating)}
                onChange={e => setMinRating(Number(e.target.value) || 0)}
                className="min-h-[38px] px-3 rounded-xl bg-[#050507] border border-white/[0.1] text-xs font-semibold text-white focus:border-amber-400/60 focus:outline-none cursor-pointer tabular-nums"
              >
                <option value="0">Any Rating</option>
                <option value="7">★ 7.0+</option>
                <option value="8">★ 8.0+</option>
                <option value="8.5">★ 8.5+</option>
              </select>

              <select
                aria-label="Filter Asian Hub by release era"
                value={yearFilter}
                onChange={e => setYearFilter(e.target.value)}
                className="min-h-[38px] px-3 rounded-xl bg-[#050507] border border-white/[0.1] text-xs font-semibold text-white focus:border-amber-400/60 focus:outline-none cursor-pointer tabular-nums"
              >
                <option value="all">All Years</option>
                <option value="2026">2026</option>
                <option value="2025">2025</option>
                <option value="2020s">2020s</option>
                <option value="2010s">2010s</option>
                <option value="classic">Pre-2010</option>
              </select>

              <select
                aria-label="Filter Asian Hub by watch status"
                value={watchStatus}
                onChange={e => setWatchStatus(e.target.value as CatalogWatchStatusFilter)}
                className="min-h-[38px] px-3 rounded-xl bg-[#050507] border border-white/[0.1] text-xs font-semibold text-white focus:border-amber-400/60 focus:outline-none cursor-pointer"
              >
                <option value="all">All Status</option>
                <option value="unwatched">Unwatched</option>
                <option value="watchlist">In My List</option>
                <option value="watched">Watched</option>
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Addon Search Results Mode */}
      {submittedSearch && (
        <section
          aria-label="Asian Hub Search Results"
          className="max-w-7xl mx-auto px-3.5 sm:px-7 py-4 space-y-6"
        >
          <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
            <div>
              <h2 className="text-lg sm:text-xl font-bold font-display text-white">
                Search results for &ldquo;{submittedSearch}&rdquo;
              </h2>
              <p className="text-xs text-stone-400 tabular-nums mt-0.5">
                {searchSeriesItems.length} dramas · {searchMovieItems.length} movies
              </p>
            </div>
            <button
              type="button"
              onClick={handleClearSearch}
              className="min-h-[38px] px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-stone-200 cursor-pointer whitespace-nowrap shrink-0"
            >
              Back to Countries
            </button>
          </div>

          {searchError && (
            <div className="rounded-xl bg-rose-950/40 border border-rose-500/30 p-4 flex items-center justify-between gap-3">
              <span className="text-xs sm:text-sm text-rose-200">{searchError}</span>
              <button
                type="button"
                onClick={() => handleRunSearch()}
                className="min-h-[38px] px-3.5 rounded-lg bg-rose-500/25 text-xs font-semibold text-white cursor-pointer whitespace-nowrap shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {isSearching ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {Array.from({ length: 10 }).map((_, idx) => (
                <div
                  key={idx}
                  className="aspect-video rounded-xl bg-white/[0.04] border border-white/[0.06] animate-pulse"
                />
              ))}
            </div>
          ) : searchSeriesItems.length === 0 && searchMovieItems.length === 0 ? (
            <div className="rounded-2xl bg-[#0c0d13] border border-white/[0.08] p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-white">No Asian dramas or movies matched &ldquo;{submittedSearch}&rdquo;.</p>
              <p className="text-xs text-stone-400">Try a shorter title or clear search to browse by country.</p>
            </div>
          ) : (
            <div className="space-y-8">
              {searchSeriesItems.length > 0 && formatFilter !== 'movie' && (
                <div className="space-y-3">
                  <h3 className="text-base sm:text-lg font-bold font-display text-white tabular-nums">
                    Asian Dramas · {searchSeriesItems.length}
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
                    {searchSeriesItems.map(item => (
                      <MediaCard
                        key={`search-tv-${item.id}`}
                        media={item}
                        tracking={trackingMap[item.id]}
                        layout="grid"
                        onSelect={onSelectMedia}
                        onQuickAction={onQuickAction}
                        onOpenNuvio={onOpenNuvio}
                      />
                    ))}
                  </div>
                </div>
              )}

              {searchMovieItems.length > 0 && formatFilter !== 'series' && (
                <div className="space-y-3">
                  <h3 className="text-base sm:text-lg font-bold font-display text-white tabular-nums">
                    Asian Movies · {searchMovieItems.length}
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
                    {searchMovieItems.map(item => (
                      <MediaCard
                        key={`search-movie-${item.id}`}
                        media={item}
                        tracking={trackingMap[item.id]}
                        layout="grid"
                        onSelect={onSelectMedia}
                        onQuickAction={onQuickAction}
                        onOpenNuvio={onOpenNuvio}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Main Pan-Asian Overview (1 spotlight row per country) */}
      {!submittedSearch && activeCountry === 'all' && (
        <div className="max-w-7xl mx-auto space-y-4">
          {formatFilter !== 'movie' && (
            <div className="space-y-1">
              {ASIAN_OVERVIEW_CATALOGS.map(cat => {
                const effGenre = cat.supportsGenre ? selectedGenre : 'All';
                const key = getCatalogFeedKey(cat.type, cat.id, effGenre);
                const feed = feeds[key];
                const rawItems = feed?.items || [];
                const items = filterCatalogItems(
                  rawItems,
                  {
                    query: '',
                    format: 'all',
                    genre: effGenre,
                    minRating,
                    yearFilter,
                    watchStatus,
                  },
                  trackingMap,
                  { skipGenreCheck: cat.supportsGenre || effGenre === 'All' }
                );
                const isLoading = !feed || feed.loading;

                if (!isLoading && feed?.error) {
                  return (
                    <div key={cat.id} className="px-3.5 sm:px-7 py-2">
                      <div className="rounded-xl bg-[#0c0d13] border border-white/[0.08] p-4 flex items-center justify-between gap-3">
                        <span className="text-xs text-stone-400">{cat.title} failed to load.</span>
                        <button
                          type="button"
                          onClick={() => void loadCatalog(cat, true)}
                          className="text-xs font-semibold text-amber-400 hover:text-amber-300 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Retry
                        </button>
                      </div>
                    </div>
                  );
                }

                return (
                  <MediaRow
                    key={cat.id}
                    title={cat.title}
                    subtitle={effGenre !== 'All' ? `${cat.subtitle} · ${effGenre}` : cat.subtitle}
                    items={items}
                    trackingMap={trackingMap}
                    isLoading={isLoading}
                    hasMore={cat.id === 'mdl-top' && rawItems.length >= 16}
                    onSeeMore={
                      cat.id === 'mdl-top' || rawItems.length > 0
                        ? () => handleOpenSeeMore(cat, null, rawItems)
                        : undefined
                    }
                    onSelect={onSelectMedia}
                    onQuickAction={onQuickAction}
                    onOpenNuvio={onOpenNuvio}
                  />
                );
              })}

              {!overviewTrending?.loading &&
                !overviewTop?.loading &&
                !overviewTrending?.items?.length &&
                !overviewTop?.items?.length && (
                  <div className="px-3.5 sm:px-7">
                    <div className="rounded-xl bg-[#0c0d13] border border-white/[0.08] p-5 text-xs text-stone-400 flex items-center justify-between gap-3">
                      <span>Pan-Asian highlight catalogs returned no titles for this filter.</span>
                      <button
                        type="button"
                        onClick={() => {
                          resetAllFilters();
                          void loadCatalog(ASIAN_OVERVIEW_CATALOGS[0], true);
                        }}
                        className="text-amber-400 font-semibold cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Reset Filters
                      </button>
                    </div>
                  </div>
                )}
            </div>
          )}

          {ASIAN_COUNTRIES.map(country => (
            <CountryPreviewSection
              key={country.code}
              country={country}
              formatFilter={formatFilter}
              selectedGenre={selectedGenre}
              minRating={minRating}
              yearFilter={yearFilter}
              watchStatus={watchStatus}
              feeds={feeds}
              trackingMap={trackingMap}
              onEnsureLoaded={ensureCatalogsLoaded}
              onOpenCountry={handleSelectCountry}
              onSeeMore={(cat, c, items) => handleOpenSeeMore(cat, c, items)}
              onSelectMedia={onSelectMedia}
              onQuickAction={onQuickAction}
              onOpenNuvio={onOpenNuvio}
            />
          ))}
        </div>
      )}

      {/* Focused Single-Country View (all 7 country feeds) */}
      {!submittedSearch && selectedCountryConfig && (
        <div className="max-w-7xl mx-auto space-y-1">
          {isFilteredEmptyInCountry ? (
            <div className="px-3.5 sm:px-7 py-8">
              <div className="rounded-2xl bg-[#0c0d13] border border-white/[0.08] p-8 text-center space-y-3">
                <p className="text-sm font-semibold text-white">
                  No titles found in {selectedCountryConfig.name} for the current filters.
                </p>
                <p className="text-xs text-stone-400">
                  Switch back to All Genres or reset rating and year filters.
                </p>
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="min-h-[40px] px-4 rounded-xl bg-[#f5b800] text-zinc-950 font-bold text-xs cursor-pointer"
                >
                  Show All {selectedCountryConfig.name} Catalogs
                </button>
              </div>
            </div>
          ) : (
            visibleCountryCatalogs.map(cat => {
              const effGenre = cat.supportsGenre ? selectedGenre : 'All';
              const key = getCatalogFeedKey(cat.type, cat.id, effGenre);
              const feed = feeds[key];
              const rawItems = feed?.items || [];
              const items = filterCatalogItems(
                rawItems,
                {
                  query: '',
                  format: 'all',
                  genre: effGenre,
                  minRating,
                  yearFilter,
                  watchStatus,
                },
                trackingMap,
                { skipGenreCheck: cat.supportsGenre || effGenre === 'All' }
              );
              const isLoading = !feed || feed.loading;

              if (!isLoading && feed?.error) {
                return (
                  <div key={cat.id} className="px-3.5 sm:px-7 py-2">
                    <div className="rounded-xl bg-[#0c0d13] border border-white/[0.08] p-4 flex items-center justify-between gap-3">
                      <span className="text-xs text-stone-400">
                        Failed to load {cat.title}: {feed.error}
                      </span>
                      <button
                        type="button"
                        onClick={() => void loadCatalog(cat, true)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-400 hover:text-amber-300 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Retry</span>
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <MediaRow
                  key={`${cat.type}-${cat.id}-${effGenre}`}
                  title={cat.title}
                  subtitle={effGenre !== 'All' ? `${cat.subtitle} · ${effGenre}` : cat.subtitle}
                  items={items}
                  trackingMap={trackingMap}
                  isLoading={isLoading}
                  hasMore={rawItems.length >= 16}
                  onSeeMore={() => handleOpenSeeMore(cat, selectedCountryConfig, rawItems)}
                  onSelect={onSelectMedia}
                  onQuickAction={onQuickAction}
                  onOpenNuvio={onOpenNuvio}
                />
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
