import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { ArrowLeft, RefreshCw, Film, Search, X, ChevronLeft, ChevronRight, LayoutGrid, StretchHorizontal, SlidersHorizontal } from 'lucide-react';
import { NormalizedMediaStub, TrackingRecord } from '../types/index.js';
import { api } from '../services/api.js';
import { MediaCard } from '../components/media/MediaCard.js';
import { useRouter } from '../router/index.js';
import { usePosterOrientation } from '../hooks/usePosterUrlPattern.js';
import { CatalogSortSelect } from '../components/common/CatalogSortSelect.js';
import { sortCatalog, SortOption } from '../utils/catalogSort.js';
import {
  CatalogFormatFilter,
  CatalogWatchStatusFilter,
  countActiveCatalogFilters,
  extractCatalogFilterOptions,
  filterCatalogItems,
} from '../utils/catalogFilters.js';
import {
  ASIAN_COUNTRIES,
  ASIAN_DRAMA_ADDON_ID,
  ASIAN_MOVIE_GENRES,
  ASIAN_SERIES_GENRES,
  findAsianCatalogMeta,
  normalizeAsianAddonMeta
} from '../utils/asianHubCatalogs.js';

interface SeeAllContextPayload {
  path?: string;
  title?: string;
  subtitle?: string;
  items?: NormalizedMediaStub[];
  backTo?: string;
  sort?: SortOption;
}

interface SeeAllViewProps {
  scope?: string;
  rowId?: string;
  brandId?: string;
  categoryId?: string;
  trackingMap: Record<string, TrackingRecord>;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (
    action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite',
    media: NormalizedMediaStub
  ) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
}

const MOVIES_ROW_TITLES: Record<string, { title: string; subtitle: string }> = {
  'in-theaters': { title: 'In Theaters Now', subtitle: 'Currently playing in cinemas worldwide' },
  'trending-week': { title: 'Trending Movies This Week', subtitle: 'Most watched films right now' },
  'popular-movies': { title: 'Popular Movies', subtitle: 'Most popular feature films worldwide' },
  'top-rated-movies': { title: 'Top Rated Movies', subtitle: 'Highest rated cinema of all time' },
  'new-releases': { title: 'New Movie Releases', subtitle: 'Recently released films' },
  'coming-soon': { title: 'Coming Soon', subtitle: 'Upcoming theatrical releases' },
  'platform-netflix': { title: 'Netflix Movies', subtitle: 'Popular feature films on Netflix' },
  'platform-disney': { title: 'Disney+ Movies', subtitle: 'Acclaimed films on Disney+' }
};

const SERIES_ROW_TITLES: Record<string, { title: string; subtitle: string }> = {
  'airing-now': { title: 'Airing Now', subtitle: 'Currently broadcasting television series' },
  'trending-week-tv': { title: 'Trending Series This Week', subtitle: 'Most talked-about shows right now' },
  'popular-series': { title: 'Popular Series', subtitle: 'Top television shows worldwide' },
  'top-rated-series': { title: 'Top Rated Series', subtitle: 'Highest rated television dramas & comedies' },
  'new-series': { title: 'New Series Premieres', subtitle: 'Newly premiered television shows' },
  'platform-netflix-tv': { title: 'Netflix Series', subtitle: 'Popular series on Netflix' },
  'platform-disney-tv': { title: 'Disney+ Series', subtitle: 'Acclaimed series on Disney+' }
};

const DISCOVER_ROW_TITLES: Record<string, { title: string; subtitle: string }> = {
  trending: { title: 'Trending This Week', subtitle: 'Most popular movies & series across the globe' },
  'top-rated': { title: 'Critically Acclaimed', subtitle: 'Highest rated titles by global audiences' },
  'popular-movies': { title: 'Popular Feature Films', subtitle: 'Top movies trending worldwide' },
  'popular-tv': { title: 'Popular Television Series', subtitle: 'Top series trending worldwide' },
  upcoming: { title: 'Upcoming Releases', subtitle: 'Soon to arrive in theaters and on streaming' }
};

function readStoredContext(currentPath: string): SeeAllContextPayload | null {
  const histState = (window.history.state || null) as SeeAllContextPayload | null;
  if (histState && (Array.isArray(histState.items) || histState.title)) {
    return histState;
  }
  try {
    const raw = sessionStorage.getItem('pineapple_see_all_context');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SeeAllContextPayload;
    if (!parsed.path || parsed.path === currentPath) {
      return parsed;
    }
  } catch {}
  return null;
}

function isPaginatedScope(scope: string, rowId: string): boolean {
  if (
    scope === 'xperience' ||
    scope === 'hub' ||
    scope === 'asian-hub' ||
    scope === 'category' ||
    scope === 'custom-collection' ||
    scope === 'brand' ||
    scope === 'movies' ||
    scope === 'series' ||
    scope === 'discover'
  ) {
    return true;
  }
  if (scope === 'home') {
    if (rowId.startsWith('manual-row:')) return true;
    return [
      'digital-releases',
      'new-series',
      'now-playing',
      'popular-movies',
      'popular-series',
      'new-movies',
      'new-anime'
    ].includes(rowId);
  }
  return false;
}



function resolveAsianGenreCatalogTarget(
  addonType: 'movie' | 'series',
  catalogId: string,
  genre: string
): { catalogId: string; redirected: boolean; fallbackLabel?: string } {
  if (!genre || genre === 'All') {
    return { catalogId, redirected: false };
  }
  const meta = findAsianCatalogMeta(addonType, catalogId);
  if (meta.catalog?.supportsGenre) {
    return { catalogId, redirected: false };
  }
  if (catalogId === 'mdl-trending') {
    return { catalogId: 'mdl-top', redirected: true, fallbackLabel: 'Top Rated Dramas' };
  }
  const countryMatch = catalogId.match(/^([a-z]+)-(?:new|upcoming)$/i);
  if (countryMatch && addonType === 'series') {
    return {
      catalogId: `${countryMatch[1].toLowerCase()}-popular`,
      redirected: true,
      fallbackLabel: 'Popular',
    };
  }
  return { catalogId, redirected: false };
}

export const SeeAllView: React.FC<SeeAllViewProps> = ({
  scope = 'collection',
  rowId = '',
  brandId: propBrandId,
  categoryId: propCategoryId,
  trackingMap,
  onSelectMedia,
  onQuickAction,
  onOpenNuvio
}) => {
  const { goBack, route, navigate } = useRouter();
  const effectiveScope = scope || route.params.seeAllScope || 'collection';
  const targetBrandId = propBrandId || route.params.brandId || '';
  const targetCollectionId = route.params.collectionId || '';
  const targetCategoryId =
    propCategoryId || route.params.categoryId || route.pathname.split('/')[3] || 'k-drama';
  const targetRowId = rowId || route.params.seeAllRowId || 'popular';
  const discoverType = (route.query.type === 'movie' || route.query.type === 'tv' ? route.query.type : 'all') as
    | 'all'
    | 'movie'
    | 'tv';

  const orientation = usePosterOrientation();
  const initialStored = useMemo(() => readStoredContext(route.pathname), [route.pathname]);
  const isLandscapeRow =
    (effectiveScope === 'home' && targetRowId === 'trending-essentials') ||
    orientation === 'landscape';

  const [title, setTitle] = useState<string>(initialStored?.title || 'Browse All');
  const [subtitle, setSubtitle] = useState<string>(initialStored?.subtitle || '');
  const [backTo, setBackTo] = useState<string>(
    initialStored?.backTo ||
      (effectiveScope === 'brand' && targetBrandId
        ? `/brand/${encodeURIComponent(targetBrandId)}`
        : effectiveScope === 'category'
        ? `/category/${encodeURIComponent(targetCategoryId)}`
        : effectiveScope === 'movies'
        ? '/movies'
        : effectiveScope === 'series'
        ? '/series'
        : effectiveScope === 'discover'
        ? '/discover'
        : effectiveScope === 'hub' || effectiveScope === 'xperience'
        ? '/hubs'
        : '/')
  );
  const [items, setItems] = useState<NormalizedMediaStub[]>(initialStored?.items || []);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState<boolean>(isPaginatedScope(effectiveScope, targetRowId));
  const [isLoading, setIsLoading] = useState<boolean>(!(initialStored?.items && initialStored.items.length > 0));
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filterQuery, setFilterQuery] = useState('');
  const [formatFilter, setFormatFilter] = useState<CatalogFormatFilter>('all');
  const [genreFilter, setGenreFilter] = useState<string>(route.query.genre || 'All');
  const [minRating, setMinRating] = useState<number>(Number(route.query.minRating || '0') || 0);
  const [yearFilter, setYearFilter] = useState<string>(route.query.year || 'all');
  const [watchStatus, setWatchStatus] = useState<CatalogWatchStatusFilter>(
    route.query.status === 'unwatched' || route.query.status === 'watchlist' || route.query.status === 'watched'
      ? route.query.status
      : 'all'
  );
  const [catalogSorts, setCatalogSorts] = useState<Record<string, SortOption>>({});
  const sortOption: SortOption = catalogSorts[route.pathname] ?? initialStored?.sort ?? 'default';
  const handleSortChange = useCallback(
    (nextSort: SortOption) => {
      setCatalogSorts(prev => ({ ...prev, [route.pathname]: nextSort }));
    },
    [route.pathname]
  );

  const asianAddonType: 'movie' | 'series' = route.params.catalogType === 'series' ? 'series' : 'movie';
  const asianCatalogId = route.params.catalogId || targetRowId;
  const asianCatalogMeta = useMemo(
    () => (effectiveScope === 'asian-hub' ? findAsianCatalogMeta(asianAddonType, asianCatalogId) : { country: null, catalog: null }),
    [effectiveScope, asianAddonType, asianCatalogId]
  );
  const asianGenreTarget = useMemo(
    () => resolveAsianGenreCatalogTarget(asianAddonType, asianCatalogId, genreFilter),
    [asianAddonType, asianCatalogId, genreFilter]
  );
  const usesServerAsianGenre = Boolean(
    effectiveScope === 'asian-hub' && (asianCatalogMeta.catalog?.supportsGenre || asianGenreTarget.redirected)
  );
  const initialQueryGenreRef = useRef<string>(route.query.genre || 'All');
  const hasUserChangedGenreRef = useRef<boolean>(false);

  useEffect(() => {
    setGenreFilter(route.query.genre || 'All');
    initialQueryGenreRef.current = route.query.genre || 'All';
    hasUserChangedGenreRef.current = false;
    setMinRating(Number(route.query.minRating || '0') || 0);
    setYearFilter(route.query.year || 'all');
    setWatchStatus(
      route.query.status === 'unwatched' || route.query.status === 'watchlist' || route.query.status === 'watched'
        ? route.query.status
        : 'all'
    );
    setFormatFilter('all');
    setFilterQuery('');
  }, [route.pathname, route.query.genre, route.query.minRating, route.query.year, route.query.status]);

  const [viewMode, setViewMode] = useState<'row' | 'grid'>('row');
  const observerRef = useRef<HTMLDivElement | null>(null);
  const rowContainerRef = useRef<HTMLDivElement | null>(null);
  const emptyPageStreakRef = useRef(0);

  const scrollRow = useCallback((dir: 'left' | 'right') => {
    const el = rowContainerRef.current;
    if (!el) return;
    const distance = Math.max(300, el.clientWidth * 0.75);
    el.scrollBy({ left: dir === 'left' ? -distance : distance, behavior: 'smooth' });
  }, []);

  const loadInitial = useCallback(async () => {
    const stored = readStoredContext(route.pathname);
    const activeAsianGenre = usesServerAsianGenre ? genreFilter : route.query.genre || 'All';
    const genreChanged = hasUserChangedGenreRef.current || (usesServerAsianGenre && genreFilter !== initialQueryGenreRef.current);
    const hasInitialItems = Boolean(stored?.items && stored.items.length > 0 && !genreChanged);
    if (!hasInitialItems) {
      setIsLoading(true);
    }
    setError(null);
    emptyPageStreakRef.current = 0;

    try {
      if (effectiveScope === 'asian-hub') {
        const addonType = asianAddonType;
        const catalogId = asianGenreTarget.catalogId;
        const metaInfo = asianCatalogMeta;
        const defaultBack = metaInfo.country
          ? `/asian-hub/${metaInfo.country.code}`
          : route.query.country
          ? `/asian-hub/${route.query.country}`
          : '/asian-hub';
        setTitle(
          stored?.title ||
            (metaInfo.country && metaInfo.catalog
              ? `${metaInfo.country.name} · ${metaInfo.catalog.title}`
              : metaInfo.catalog?.title || asianCatalogId)
        );
        const baseSub = stored?.subtitle || metaInfo.catalog?.subtitle || 'Asian Drama & Movies Addon';
        setSubtitle(
          activeAsianGenre !== 'All'
            ? asianGenreTarget.redirected && asianGenreTarget.fallbackLabel
              ? `${baseSub} · ${activeAsianGenre} (via ${asianGenreTarget.fallbackLabel})`
              : `${metaInfo.catalog?.subtitle || 'Asian Hub Catalog'} · ${activeAsianGenre}`
            : baseSub
        );
        setBackTo(stored?.backTo || defaultBack);
        const res = await api.fetchAddonCatalog(ASIAN_DRAMA_ADDON_ID, addonType, catalogId, 0, activeAsianGenre);
        const fallbackType = addonType === 'movie' ? 'movie' : 'tv';
        const normalized = (res.items || [])
          .map(raw => normalizeAsianAddonMeta(raw, fallbackType))
          .filter((item): item is NormalizedMediaStub => Boolean(item));
        setItems(normalized);
        setHasMore(normalized.length >= 16);
        setPage(1);
        return;
      }

      if (effectiveScope === 'xperience') {
        const xpType: 'movie' | 'series' = route.params.catalogType === 'series' ? 'series' : 'movie';
        const xpCatalogId = route.params.catalogId || targetRowId;
        const res = await api.getXperienceCatalogItems(xpType, xpCatalogId, { skip: 0 });
        if (res.error) {
          setError(res.error);
          setHasMore(false);
          return;
        }
        const typeLabel = xpType === 'series' ? 'Series' : 'Movies';
        setTitle(stored?.title || `${res.catalog?.name || 'Catalog'} — ${typeLabel}`);
        setSubtitle(
          stored?.subtitle ||
            `${res.catalog?.groupLabel ? `${res.catalog.groupLabel} · ` : ''}${typeLabel}${
              xpCatalogId.startsWith('custom::') ? '' : ` · ${xpCatalogId}`
            }`
        );
        setBackTo(stored?.backTo || '/hubs');
        setItems(res.items || []);
        setHasMore(Boolean(res.hasMore && (res.items || []).length > 0));
        setPage(1);
        return;
      }

      if ((effectiveScope === 'custom-collection' || effectiveScope === 'hub') && targetCollectionId && targetRowId.includes('::')) {
        const [folderId, sourceId] = targetRowId.split('::');
        const res = await api.getCustomCollectionSourceItems(targetCollectionId, folderId, sourceId, 1);
        setTitle(stored?.title || `${res.folder.title} · ${res.source.title}`);
        setSubtitle(
          stored?.subtitle ||
            `${res.collection.name} · ${res.source.mediaType === 'TV' ? 'Series' : res.source.mediaType === 'ALL' ? 'Mixed' : 'Movie'}`
        );
        if (stored?.backTo) setBackTo(stored.backTo);
        if (Array.isArray(res.items) && res.items.length > 0) {
          setItems(res.items);
        }
        setHasMore(Boolean(res.hasMore));
        setPage(1);
        return;
      }

      if (effectiveScope === 'category') {
        const res = await api.getCategoryRow(targetCategoryId, targetRowId, 1);
        setTitle(`${res.category.name} · ${res.row.title}`);
        setSubtitle(`Full catalog view · Source: ${res.row.source}`);
        setBackTo(`/category/${encodeURIComponent(targetCategoryId)}`);
        setItems(res.row.items || []);
        setHasMore(Boolean(res.row.hasMore ?? (res.row.items || []).length >= 12));
        setPage(1);
        return;
      }

      if (effectiveScope === 'movies') {
        const meta = MOVIES_ROW_TITLES[targetRowId];
        setTitle(stored?.title || meta?.title || targetRowId.replace(/-/g, ' '));
        setSubtitle(stored?.subtitle || meta?.subtitle || 'Movies catalog');
        setBackTo(stored?.backTo || '/movies');
        const res = await api.getMoviesPageRow(targetRowId, 1);
        if (res.items.length > 0) setItems(res.items);
        setHasMore(Boolean(res.hasMore));
        setPage(1);
        return;
      }

      if (effectiveScope === 'series') {
        const meta = SERIES_ROW_TITLES[targetRowId];
        setTitle(stored?.title || meta?.title || targetRowId.replace(/-/g, ' '));
        setSubtitle(stored?.subtitle || meta?.subtitle || 'TV Series catalog');
        setBackTo(stored?.backTo || '/series');
        const res = await api.getSeriesPageRow(targetRowId, 1);
        if (res.items.length > 0) setItems(res.items);
        setHasMore(Boolean(res.hasMore));
        setPage(1);
        return;
      }

      if (effectiveScope === 'discover') {
        const meta = DISCOVER_ROW_TITLES[targetRowId];
        setTitle(stored?.title || meta?.title || 'Discover Catalog');
        setSubtitle(stored?.subtitle || meta?.subtitle || 'Explore all titles');
        setBackTo(stored?.backTo || '/discover');
        let res: NormalizedMediaStub[] = [];
        if (targetRowId === 'trending') {
          res = await api.getTrending(discoverType, 'week', 1);
        } else if (targetRowId === 'top-rated') {
          res = await api.getTopRated(discoverType === 'tv' ? 'tv' : 'movie', 1);
        } else if (targetRowId === 'popular-movies') {
          res = await api.getPopular('movie', 1);
        } else if (targetRowId === 'popular-tv') {
          res = await api.getPopular('tv', 1);
        } else if (targetRowId === 'upcoming') {
          res = await api.getUpcoming(1);
        } else {
          res = await api.getTrending(discoverType, 'week', 1);
        }
        if (res.length > 0) setItems(res);
        setHasMore(res.length >= 10);
        setPage(1);
        return;
      }

      if (effectiveScope === 'brand' && targetBrandId) {
        setBackTo(stored?.backTo || `/brand/${encodeURIComponent(targetBrandId)}`);
        const metaPromise = api.getBrandMeta(targetBrandId).catch(() => null);

        if (targetRowId.startsWith('specialty:')) {
          const specialtyId = targetRowId.slice('specialty:'.length);
          const [meta, row] = await Promise.all([
            metaPromise,
            api.getBrandSpecialtyRow(targetBrandId, specialtyId, false, 1)
          ]);
          const spMeta = meta?.specialtyRows?.find(r => r.id === specialtyId);
          const rowTitle = spMeta?.title || row.title || specialtyId;
          setTitle(stored?.title || (meta ? `${meta.shortName} · ${rowTitle}` : rowTitle));
          setSubtitle(stored?.subtitle || spMeta?.subtitle || (row.listName ? `${row.listName}` : 'Full curated catalog'));
          if (Array.isArray(row.items) && row.items.length > 0) {
            setItems(row.items);
          }
          setHasMore(Boolean(row.hasMore ?? row.items.length >= 12));
          setPage(1);
          return;
        }

        const [mediaPart, rowPart] = targetRowId.split(':');
        const mediaType: 'movie' | 'tv' = mediaPart === 'tv' ? 'tv' : 'movie';
        const rowType: 'popular' | 'top' | 'recent' =
          rowPart === 'top' || rowPart === 'recent' ? rowPart : 'popular';

        const [meta, row] = await Promise.all([
          metaPromise,
          api.getBrandRow(targetBrandId, mediaType, rowType, false, 1)
        ]);
        const rowTitle = row.title || `${rowType} ${mediaType === 'tv' ? 'Series' : 'Movies'}`;
        setTitle(stored?.title || (meta ? `${meta.shortName} · ${rowTitle}` : rowTitle));
        setSubtitle(stored?.subtitle || (row.listName ? `${row.listName}` : 'Full brand catalog'));
        if (Array.isArray(row.items) && row.items.length > 0) {
          setItems(row.items);
        }
        setHasMore(Boolean(row.hasMore ?? row.items.length >= 12));
        setPage(1);
        return;
      }

      if (effectiveScope === 'home') {
        setBackTo('/');
        if (targetRowId.startsWith('manual-row:')) {
          const res = await api.getManualHomeRowItems(targetRowId, 1);
          const providerLabel =
            res.row?.provider === 'mdblist'
              ? 'MDBList'
              : res.row?.provider === 'trakt'
              ? 'Trakt'
              : 'TMDB';
          setTitle(stored?.title || res.row?.title || 'Manual Row');
          setSubtitle(stored?.subtitle || res.row?.subtitle || `${providerLabel} · Manual Row`);
          if (Array.isArray(res.items) && res.items.length > 0) {
            setItems(res.items);
          }
          setHasMore(Boolean(res.hasMore));
          setPage(1);
          return;
        }
        if (targetRowId === 'top-10-movies') {
          setTitle(stored?.title || 'Top 10 Movies Today');
          setSubtitle(stored?.subtitle || 'Live daily trending films');
          const res = await api.getLiveTop10Movies();
          if (res.length > 0) setItems(res);
          setHasMore(false);
          return;
        }
        if (targetRowId === 'top-10-series') {
          setTitle(stored?.title || 'Top 10 Series Today');
          setSubtitle(stored?.subtitle || 'Live daily trending series');
          const res = await api.getLiveTop10Series();
          if (res.length > 0) setItems(res);
          setHasMore(false);
          return;
        }
        if (targetRowId === 'top-10-anime') {
          setTitle(stored?.title || 'Top 10 Anime Today');
          setSubtitle(stored?.subtitle || 'Live daily trending anime');
          const res = await api.getLiveTop10Anime();
          if (res.length > 0) setItems(res);
          setHasMore(false);
          return;
        }
        if (targetRowId === 'digital-releases') {
          setTitle(stored?.title || 'New Digital Releases');
          setSubtitle(stored?.subtitle || 'Now available to stream on digital & OTT');
          const res = await api.getLiveDigitalReleases(1);
          if (res.length > 0) {
            setItems(res);
          }
          setHasMore(res.length >= 10);
          setPage(1);
          return;
        }
        if (targetRowId === 'new-series') {
          setTitle(stored?.title || 'Most Recent Series');
          setSubtitle(stored?.subtitle || 'Newly released and currently airing shows');
          const res = await api.getLiveNewSeries(1);
          if (res.length > 0) {
            setItems(res);
          }
          setHasMore(res.length >= 10);
          setPage(1);
          return;
        }
        if (targetRowId === 'now-playing') {
          setTitle(stored?.title || 'In Theaters');
          setSubtitle(stored?.subtitle || 'Currently playing in cinemas worldwide');
          const res = await api.getNowPlayingTheaters(1);
          if (res.length > 0) setItems(res);
          setHasMore(res.length >= 12);
          setPage(1);
          return;
        }
        if (targetRowId === 'popular-movies') {
          setTitle(stored?.title || 'Trending Movies');
          setSubtitle(stored?.subtitle || 'Blockbusters & critically acclaimed cinema');
          const res = await api.getPopularMovies(1);
          if (res.length > 0) setItems(res);
          setHasMore(res.length >= 12);
          setPage(1);
          return;
        }
        if (targetRowId === 'popular-series') {
          setTitle(stored?.title || 'Trending Series');
          setSubtitle(stored?.subtitle || 'Top watched television broadcasts & originals');
          const res = await api.getPopularSeries(1);
          if (res.length > 0) setItems(res);
          setHasMore(res.length >= 12);
          setPage(1);
          return;
        }
        if (targetRowId === 'new-movies') {
          setTitle(stored?.title || 'New Movies');
          setSubtitle(stored?.subtitle || 'Recently released cinema');
          const res = await api.getLiveNewMovies(1);
          if (res.length > 0) setItems(res);
          setHasMore(res.length >= 10);
          setPage(1);
          return;
        }
        if (targetRowId === 'new-anime') {
          setTitle(stored?.title || 'Fresh & Airing Anime');
          setSubtitle(stored?.subtitle || 'Current broadcast season & recent releases');
          const res = await api.getLiveNewAnime(1);
          if (res.length > 0) setItems(res);
          setHasMore(res.length >= 10);
          setPage(1);
          return;
        }
        if (targetRowId === 'top-movie-pirated') {
          setTitle(stored?.title || 'Top Movie Pirated');
          setSubtitle(stored?.subtitle || 'Top trending pirate & release lists imported by MDBList');
          const res = await api.getTopMoviePirated();
          if (res.length > 0) setItems(res);
          setHasMore(false);
          return;
        }
        if (targetRowId === 'recommendations') {
          setTitle(stored?.title || 'Recommended For You');
          setSubtitle(stored?.subtitle || 'Personalized picks based on your watch history and favorites');
          const res = await api.getRecommendations();
          if (Array.isArray(res?.recommendations) && res.recommendations.length > 0) {
            setItems(res.recommendations);
          }
          setHasMore(false);
          return;
        }
        if (targetRowId === 'trending-essentials') {
          setTitle(stored?.title || 'Trending Essentials');
          setSubtitle(stored?.subtitle || 'Featured cinema & streaming highlights');
          if (!hasInitialItems) {
            const res = await api.getTrending('all', 'week', 1);
            if (res.length > 0) setItems(res);
          }
          setHasMore(false);
          return;
        }
        if (targetRowId === 'watchlist') {
          setTitle(stored?.title || 'Your Watchlist');
          setSubtitle(stored?.subtitle || 'Titles saved to your watchlist');
          if (!hasInitialItems) {
            const track = await api.getTracking();
            const wl: NormalizedMediaStub[] = (track || [])
              .filter(t => t.status === 'plan_to_watch')
              .map(t => ({
                id: t.mediaId,
                title: t.title,
                mediaType: t.mediaType,
                posterUrl: t.posterUrl,
                backdropUrl: t.backdropUrl,
                year: t.year,
                genres: t.genres,
                voteAverage: t.userRating || 8.0
              }));
            setItems(wl);
          }
          setHasMore(false);
          return;
        }
        if (targetRowId === 'watch-next') {
          setTitle(stored?.title || 'Watch Next');
          setSubtitle(stored?.subtitle || 'Next episodes of active series');
          if (!hasInitialItems) {
            const [track, cw] = await Promise.all([
              api.getTracking({ status: 'watching' }).catch(() => []),
              api.getContinueWatching().catch(() => [])
            ]);
            const map = new Map<string, NormalizedMediaStub>();
            (cw || []).forEach(c => {
              if (c.mediaType === 'movie' && !c.nextEpisode) return;
              if (c.caughtUp && !c.nextEpisode) return;
              const nextSeason = c.nextEpisode?.seasonNumber || c.currentSeason || 1;
              const nextEpisode =
                c.nextEpisode?.episodeNumber ||
                ((c.currentEpisode || 0) > 0 ? (c.currentEpisode || 0) + 1 : 1);
              const nextTitle = c.nextEpisode?.title || '';
              const nextStill = c.nextEpisode?.stillUrl || c.stillUrl || '';
              map.set(c.mediaId, {
                id: c.mediaId,
                title: c.title,
                mediaType: c.mediaType === 'movie' ? 'movie' : 'tv',
                posterUrl: c.posterUrl || c.backdropUrl || '',
                backdropUrl: nextStill || c.backdropUrl || c.posterUrl || '',
                nativeBackdropUrl: nextStill || c.backdropUrl || '',
                tagline: `Next S${nextSeason} E${nextEpisode}${nextTitle ? ` · ${nextTitle}` : ''}`,
                nextEpisodeInfo:
                  c.mediaType !== 'movie'
                    ? {
                        seasonNumber: nextSeason,
                        episodeNumber: nextEpisode,
                        title: nextTitle || undefined,
                        stillUrl: nextStill || undefined
                      }
                    : undefined,
                voteAverage: 0
              });
            });
            (track || []).forEach(t => {
              if (t.mediaType === 'tv' && !map.has(t.mediaId)) {
                const nextSeason = t.lastWatchedSeason || 1;
                const nextEpisode =
                  (t.lastWatchedEpisode || 0) > 0 ? (t.lastWatchedEpisode || 0) + 1 : 1;
                map.set(t.mediaId, {
                  id: t.mediaId,
                  title: t.title,
                  mediaType: t.mediaType,
                  posterUrl: t.posterUrl,
                  backdropUrl: t.stillUrl || t.backdropUrl,
                  year: t.year,
                  genres: t.genres,
                  tagline: `Next S${nextSeason} E${nextEpisode}`,
                  nextEpisodeInfo: {
                    seasonNumber: nextSeason,
                    episodeNumber: nextEpisode,
                    stillUrl: t.stillUrl || undefined
                  },
                  voteAverage: t.userRating || 0
                });
              }
            });
            setItems(Array.from(map.values()));
          }
          setHasMore(false);
          return;
        }
        if (targetRowId === 'upcoming') {
          setTitle(stored?.title || 'Upcoming Releases');
          setSubtitle(stored?.subtitle || 'Upcoming premieres & theatrical drops');
          if (!hasInitialItems) {
            const [eventsRes, tmdbUpcoming] = await Promise.all([
              api.getDynamicEvents().catch(() => []),
              api.getUpcoming(1).catch(() => [])
            ]);
            const seen = new Set<string>();
            const merged: NormalizedMediaStub[] = [];
            (eventsRes || [])
              .filter(e => e.status === 'upcoming')
              .forEach(e => {
                const mType: 'movie' | 'tv' = e.mediaType === 'tv' ? 'tv' : 'movie';
                const id = e.tmdbId ? `tmdb-${mType}-${e.tmdbId}` : e.id;
                if (seen.has(id)) return;
                seen.add(id);
                merged.push({
                  id,
                  tmdbId: e.tmdbId,
                  title: e.title,
                  mediaType: mType,
                  posterUrl: e.officialPosterUrl || e.posterUrl || '',
                  backdropUrl: e.backdropUrl || e.officialPosterUrl || e.posterUrl || '',
                  releaseDate: e.releaseDate || undefined,
                  voteAverage: 0
                });
              });
            (tmdbUpcoming || []).forEach(item => {
              if (!seen.has(item.id)) {
                seen.add(item.id);
                merged.push(item);
              }
            });
            setItems(merged);
          }
          setHasMore(false);
          return;
        }

      }

      if (effectiveScope === 'essentials') {
        const tierLabels: Record<string, { title: string; subtitle: string }> = {
          core: { title: 'Core', subtitle: 'Essential must-watch titles before diving in' },
          'if-you-have-time': { title: 'If You Have Time', subtitle: 'Important backstory & character arcs' },
          completionist: { title: "If You're a Completionist", subtitle: 'Every canonical chapter & crossover tie-in' }
        };
        const fallbackMeta = tierLabels[targetRowId] || { title: 'Essential Watchlist', subtitle: 'Curated event watch guide' };
        setTitle(stored?.title || fallbackMeta.title);
        setSubtitle(stored?.subtitle || fallbackMeta.subtitle);
        setBackTo(stored?.backTo || '/?focusEventHub=1#home-event-hub');
        if (Array.isArray(stored?.items) && stored.items.length > 0) {
          setItems(stored.items);
        } else {
          const spotlight = await api.getTrendingSpotlight({ eventId: route.query.eventId });
          const matchedTier = (spotlight.essentialSections || []).find(s => s.id === targetRowId);
          if (matchedTier) {
            setTitle(matchedTier.title);
            setSubtitle(matchedTier.subtitle || fallbackMeta.subtitle);
            setItems(matchedTier.items || []);
          } else {
            setItems(spotlight.essentials || []);
          }
        }
        setHasMore(false);
        return;
      }

      // Generic / collection scope preserving passed items
      if (stored) {
        if (stored.title) setTitle(stored.title);
        if (stored.subtitle) setSubtitle(stored.subtitle);
        if (stored.backTo) setBackTo(stored.backTo);
        if (Array.isArray(stored.items)) setItems(stored.items);
      }
      setHasMore(false);
    } catch (err: any) {
      if (!hasInitialItems) {
        setError(err?.message || 'Failed to load titles');
      }
    } finally {
      setIsLoading(false);
    }
  }, [
    effectiveScope,
    targetBrandId,
    targetCollectionId,
    targetCategoryId,
    targetRowId,
    discoverType,
    route.pathname,
    route.params.catalogType,
    route.params.catalogId,
    route.query.eventId,
    route.query.genre,
    route.query.country,
    asianAddonType,
    asianCatalogId,
    asianCatalogMeta,
    asianGenreTarget,
    usesServerAsianGenre,
    genreFilter
  ]);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  const loadMore = useCallback(async () => {
    if (isLoadingMore || !hasMore || isLoading) return;
    setIsLoadingMore(true);
    const nextPage = page + 1;
    try {
      let newItems: NormalizedMediaStub[] = [];
      let more = false;

      if (effectiveScope === 'asian-hub') {
        const addonType = asianAddonType;
        const catalogId = asianGenreTarget.catalogId;
        const activeGenre = usesServerAsianGenre ? genreFilter : route.query.genre || 'All';
        const res = await api.fetchAddonCatalog(ASIAN_DRAMA_ADDON_ID, addonType, catalogId, items.length, activeGenre);
        const fallbackType = addonType === 'movie' ? 'movie' : 'tv';
        newItems = (res.items || [])
          .map(raw => normalizeAsianAddonMeta(raw, fallbackType))
          .filter((item): item is NormalizedMediaStub => Boolean(item));
        more = newItems.length >= 16;
      } else if (effectiveScope === 'xperience') {
        const xpType: 'movie' | 'series' = route.params.catalogType === 'series' ? 'series' : 'movie';
        const xpCatalogId = route.params.catalogId || targetRowId;
        const res = await api.getXperienceCatalogItems(xpType, xpCatalogId, { skip: items.length });
        newItems = res.items || [];
        more = Boolean(res.hasMore && newItems.length > 0);
      } else if ((effectiveScope === 'custom-collection' || effectiveScope === 'hub') && targetCollectionId && targetRowId.includes('::')) {
        const [folderId, sourceId] = targetRowId.split('::');
        const res = await api.getCustomCollectionSourceItems(targetCollectionId, folderId, sourceId, nextPage);
        newItems = res.items || [];
        more = Boolean(res.hasMore);
      } else if (effectiveScope === 'category') {
        const res = await api.getCategoryRow(targetCategoryId, targetRowId, nextPage);
        newItems = res.row.items || [];
        more = Boolean(res.row.hasMore ?? newItems.length >= 12);
      } else if (effectiveScope === 'movies') {
        const res = await api.getMoviesPageRow(targetRowId, nextPage);
        newItems = res.items || [];
        more = Boolean(res.hasMore);
      } else if (effectiveScope === 'series') {
        const res = await api.getSeriesPageRow(targetRowId, nextPage);
        newItems = res.items || [];
        more = Boolean(res.hasMore);
      } else if (effectiveScope === 'discover') {
        if (targetRowId === 'trending') {
          newItems = await api.getTrending(discoverType, 'week', nextPage);
        } else if (targetRowId === 'top-rated') {
          newItems = await api.getTopRated(discoverType === 'tv' ? 'tv' : 'movie', nextPage);
        } else if (targetRowId === 'popular-movies') {
          newItems = await api.getPopular('movie', nextPage);
        } else if (targetRowId === 'popular-tv') {
          newItems = await api.getPopular('tv', nextPage);
        } else if (targetRowId === 'upcoming') {
          newItems = await api.getUpcoming(nextPage);
        } else {
          newItems = await api.getTrending(discoverType, 'week', nextPage);
        }
        more = newItems.length >= 10;
      } else if (effectiveScope === 'brand' && targetBrandId) {
        if (targetRowId.startsWith('specialty:')) {
          const specialtyId = targetRowId.slice('specialty:'.length);
          const row = await api.getBrandSpecialtyRow(targetBrandId, specialtyId, false, nextPage);
          newItems = row.items || [];
          more = Boolean(row.hasMore ?? newItems.length >= 12);
        } else {
          const [mediaPart, rowPart] = targetRowId.split(':');
          const mediaType: 'movie' | 'tv' = mediaPart === 'tv' ? 'tv' : 'movie';
          const rowType: 'popular' | 'top' | 'recent' =
            rowPart === 'top' || rowPart === 'recent' ? rowPart : 'popular';
          const row = await api.getBrandRow(targetBrandId, mediaType, rowType, false, nextPage);
          newItems = row.items || [];
          more = Boolean(row.hasMore ?? newItems.length >= 12);
        }
      } else if (effectiveScope === 'home') {
        if (targetRowId.startsWith('manual-row:')) {
          const res = await api.getManualHomeRowItems(targetRowId, nextPage);
          newItems = res.items || [];
          more = Boolean(res.hasMore);
        } else if (targetRowId === 'digital-releases') {
          newItems = await api.getLiveDigitalReleases(nextPage);
          more = newItems.length >= 10;
        } else if (targetRowId === 'new-series') {
          newItems = await api.getLiveNewSeries(nextPage);
          more = newItems.length >= 10;
        } else if (targetRowId === 'now-playing') {
          newItems = await api.getNowPlayingTheaters(nextPage);
          more = newItems.length >= 12;
        } else if (targetRowId === 'popular-movies') {
          newItems = await api.getPopularMovies(nextPage);
          more = newItems.length >= 12;
        } else if (targetRowId === 'popular-series') {
          newItems = await api.getPopularSeries(nextPage);
          more = newItems.length >= 12;
        } else if (targetRowId === 'new-movies') {
          newItems = await api.getLiveNewMovies(nextPage);
          more = newItems.length >= 10;
        } else if (targetRowId === 'new-anime') {
          newItems = await api.getLiveNewAnime(nextPage);
          more = newItems.length >= 10;
        }
      }

      if (newItems.length > 0) {
        let addedCount = 0;
        setItems(prev => {
          const seen = new Set(prev.map(p => p.id));
          const fresh = newItems.filter(p => !seen.has(p.id));
          addedCount = fresh.length;
          return [...prev, ...fresh];
        });
        setPage(nextPage);
        if (addedCount === 0) {
          emptyPageStreakRef.current += 1;
          setHasMore(more && emptyPageStreakRef.current < 2);
        } else {
          emptyPageStreakRef.current = 0;
          setHasMore(more);
        }
      } else {
        setHasMore(false);
      }
    } catch {
      setHasMore(false);
    } finally {
      setIsLoadingMore(false);
    }
  }, [
    effectiveScope,
    targetBrandId,
    targetCollectionId,
    targetCategoryId,
    targetRowId,
    discoverType,
    route.params.catalogType,
    route.params.catalogId,
    route.query.genre,
    asianAddonType,
    asianCatalogId,
    asianGenreTarget,
    usesServerAsianGenre,
    genreFilter,
    page,
    hasMore,
    isLoading,
    isLoadingMore,
    items.length
  ]);

  useEffect(() => {
    const el = observerRef.current;
    const container = rowContainerRef.current;
    if (!el || isLoading) return;
    const observer = new IntersectionObserver(
      entries => {
        if (!entries[0].isIntersecting) return;
        if (hasMore && !isLoadingMore) {
          loadMore();
        }
      },
      { root: viewMode === 'row' ? container : null, rootMargin: '400px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [loadMore, hasMore, isLoadingMore, isLoading, viewMode]);

  const sortedItems = useMemo(() => {
    return sortCatalog(items, sortOption);
  }, [items, sortOption]);

  const filterOptions = useMemo(() => extractCatalogFilterOptions(items), [items]);

  const genreDropdownOptions = useMemo(() => {
    if (effectiveScope === 'asian-hub') {
      return asianAddonType === 'movie' ? [...ASIAN_MOVIE_GENRES] : [...ASIAN_SERIES_GENRES];
    }
    return filterOptions.genres;
  }, [effectiveScope, asianAddonType, filterOptions.genres]);

  const activeFilters = useMemo(
    () => ({
      query: filterQuery,
      format: formatFilter,
      genre: genreFilter,
      minRating,
      yearFilter,
      watchStatus,
    }),
    [filterQuery, formatFilter, genreFilter, minRating, yearFilter, watchStatus]
  );

  const activeFilterCount = useMemo(
    () => countActiveCatalogFilters(activeFilters),
    [activeFilters]
  );

  const displayedItems = useMemo(() => {
    return filterCatalogItems(sortedItems, activeFilters, trackingMap, {
      skipGenreCheck: usesServerAsianGenre,
    });
  }, [sortedItems, activeFilters, trackingMap, usesServerAsianGenre]);

  const handleSelectGenre = useCallback((nextGenre: string) => {
    hasUserChangedGenreRef.current = true;
    setGenreFilter(nextGenre);
  }, []);

  const handleResetFilters = useCallback(() => {
    hasUserChangedGenreRef.current = true;
    setFilterQuery('');
    setFormatFilter('all');
    setGenreFilter('All');
    setMinRating(0);
    setYearFilter('all');
    setWatchStatus('all');
  }, []);

  const switchAsianCountryCatalog = useCallback(
    (countryCode: string) => {
      if (!asianCatalogMeta.country || !asianCatalogMeta.catalog) {
        navigate(`/asian-hub/${countryCode}`);
        return;
      }
      const nextCatalogId = asianCatalogMeta.catalog.id.replace(
        new RegExp(`^${asianCatalogMeta.country.code}-`),
        `${countryCode}-`
      );
      const nextMeta = findAsianCatalogMeta(asianAddonType, nextCatalogId);
      const params = new URLSearchParams();
      params.set('country', countryCode);
      if (genreFilter !== 'All' && nextMeta.catalog?.supportsGenre) params.set('genre', genreFilter);
      if (minRating > 0) params.set('minRating', String(minRating));
      if (yearFilter !== 'all') params.set('year', yearFilter);
      if (watchStatus !== 'all') params.set('status', watchStatus);
      const qs = params.toString();
      navigate(
        `/see-all/asian-hub/${asianAddonType}/${encodeURIComponent(nextCatalogId)}${qs ? `?${qs}` : ''}`
      );
    },
    [asianCatalogMeta, asianAddonType, genreFilter, minRating, yearFilter, watchStatus, navigate]
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-8 py-8 w-full pb-24">
      {/* Header with Back button and instant search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => goBack(backTo)}
            className="p-2.5 rounded-xl bg-[var(--bg-surface)] border border-white/[0.08] text-zinc-300 hover:text-white hover:border-amber-400/40 transition-colors cursor-pointer shrink-0"
            aria-label="Go back"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-extrabold font-display text-white tracking-tight truncate">
              {title}
            </h1>
            <p className="text-xs sm:text-sm text-zinc-400 mt-0.5 truncate tabular-nums">
              {subtitle ? `${subtitle} · ` : ''}
              {items.length}{hasMore ? '+' : ''} titles
            </p>
          </div>
        </div>

        <div className="relative w-full sm:w-72 shrink-0">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            aria-label="Filter loaded titles"
            value={filterQuery}
            onChange={e => setFilterQuery(e.target.value)}
            placeholder="Search titles, genres, year..."
            className="w-full min-h-[38px] pl-8 pr-8 py-2 rounded-xl bg-[var(--bg-surface)] border border-white/[0.08] text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-400"
          />
          {filterQuery && (
            <button
              type="button"
              onClick={() => setFilterQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-white cursor-pointer"
              aria-label="Clear filter"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Filters Toolbar (Format, Genre, Rating, Year, Watch Status, + Asian Country Jump) */}
      <section
        aria-label="Catalog Filters"
        className="rounded-2xl bg-[var(--bg-surface)] border border-white/[0.08] p-3 sm:p-4 mb-5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-300 mr-1 whitespace-nowrap shrink-0">
              <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400" />
              <span>Filters</span>
            </span>

            {filterOptions.formats.length > 1 && (
              <div className="inline-flex items-center rounded-xl bg-[#050507] border border-white/[0.08] p-0.5">
                {(
                  [
                    { id: 'all', label: 'All Types' },
                    { id: 'tv', label: 'Series' },
                    { id: 'movie', label: 'Movies' }
                  ] as const
                ).map(tab => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFormatFilter(tab.id)}
                    className={`min-h-[30px] px-2.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      formatFilter === tab.id
                        ? 'bg-amber-400 text-zinc-950 font-bold'
                        : 'text-stone-400 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

            {genreDropdownOptions.length > 0 && (
              <select
                aria-label="Filter by genre"
                value={genreFilter}
                onChange={e => handleSelectGenre(e.target.value)}
                className="min-h-[36px] px-3 rounded-xl bg-[#050507] border border-white/[0.1] text-xs font-semibold text-white focus:border-amber-400 focus:outline-none cursor-pointer"
              >
                <option value="All">All Genres</option>
                {genreDropdownOptions.map(g => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            )}

            {(filterOptions.hasRatings || effectiveScope === 'asian-hub') && (
              <select
                aria-label="Filter by minimum rating"
                value={String(minRating)}
                onChange={e => setMinRating(Number(e.target.value) || 0)}
                className="min-h-[36px] px-3 rounded-xl bg-[#050507] border border-white/[0.1] text-xs font-semibold text-white focus:border-amber-400 focus:outline-none cursor-pointer tabular-nums"
              >
                <option value="0">Any Rating</option>
                <option value="6">★ 6.0+</option>
                <option value="7">★ 7.0+</option>
                <option value="8">★ 8.0+</option>
                <option value="8.5">★ 8.5+</option>
              </select>
            )}

            <select
              aria-label="Filter by release year"
              value={yearFilter}
              onChange={e => setYearFilter(e.target.value)}
              className="min-h-[36px] px-3 rounded-xl bg-[#050507] border border-white/[0.1] text-xs font-semibold text-white focus:border-amber-400 focus:outline-none cursor-pointer tabular-nums"
            >
              <option value="all">All Years</option>
              {filterOptions.years.slice(0, 6).map(yr => (
                <option key={yr} value={String(yr)}>
                  {yr}
                </option>
              ))}
              <option value="2020s">2020s</option>
              <option value="2010s">2010s</option>
              <option value="classic">Pre-2010</option>
            </select>

            <select
              aria-label="Filter by watch status"
              value={watchStatus}
              onChange={e => setWatchStatus(e.target.value as CatalogWatchStatusFilter)}
              className="min-h-[36px] px-3 rounded-xl bg-[#050507] border border-white/[0.1] text-xs font-semibold text-white focus:border-amber-400 focus:outline-none cursor-pointer"
            >
              <option value="all">All Status</option>
              <option value="unwatched">Unwatched</option>
              <option value="watchlist">In My List</option>
              <option value="watched">Watched</option>
            </select>
          </div>

          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="min-h-[34px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-xs font-semibold text-amber-300 transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums"
            >
              Reset Filters ({activeFilterCount})
            </button>
          )}
        </div>

        {/* Quick Country Switcher inside Asian Hub See All */}
        {effectiveScope === 'asian-hub' && asianCatalogMeta.country && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-2 border-t border-white/[0.06]">
            {ASIAN_COUNTRIES.map(c => {
              const isCurrent = asianCatalogMeta.country?.code === c.code;
              return (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => switchAsianCountryCatalog(c.code)}
                  className={`min-h-[30px] px-2.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isCurrent
                      ? 'bg-amber-400 text-zinc-950 font-bold'
                      : 'bg-[#050507] text-stone-300 hover:text-white border border-white/[0.06]'
                  }`}
                >
                  {c.isoLabel} · {c.name}
                </button>
              );
            })}
          </div>
        )}

        {/* Quick Genre Chips for fast single-tap filtering */}
        {genreDropdownOptions.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-2 border-t border-white/[0.06]">
            {['All', ...genreDropdownOptions.slice(0, 10)].map(g => (
              <button
                key={g}
                type="button"
                onClick={() => handleSelectGenre(g)}
                className={`min-h-[30px] px-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  genreFilter === g
                    ? 'bg-white/[0.15] text-amber-300 font-semibold'
                    : 'text-stone-400 hover:text-white hover:bg-white/[0.05]'
                }`}
              >
                {g === 'All' ? 'All Genres' : g}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Control bar: count, horizontal scroll arrows, view mode toggle, sort */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-3">
          <span className="text-xs font-medium text-stone-400 tabular-nums">
            {displayedItems.length} {displayedItems.length === 1 ? 'title' : 'titles'}
            {activeFilterCount > 0 ? ` filtered from ${items.length}` : ''}
          </span>
          {viewMode === 'row' && displayedItems.length > 3 && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => scrollRow('left')}
                className="p-1.5 rounded-lg bg-[var(--bg-surface)] border border-white/[0.08] hover:border-amber-400/40 text-zinc-300 hover:text-white transition-colors cursor-pointer"
                title="Scroll left"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollRow('right')}
                className="p-1.5 rounded-lg bg-[var(--bg-surface)] border border-white/[0.08] hover:border-amber-400/40 text-zinc-300 hover:text-white transition-colors cursor-pointer"
                title="Scroll right"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          {/* View mode toggle (Singular Row vs Grid) */}
          <div className="flex items-center p-1 rounded-xl bg-[var(--bg-surface)] border border-white/[0.08]">
            <button
              type="button"
              onClick={() => setViewMode('row')}
              className={`p-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                viewMode === 'row'
                  ? 'bg-amber-400 text-zinc-950 font-bold shadow'
                  : 'text-zinc-400 hover:text-white'
              }`}
              title="Singular Horizontal Row"
            >
              <StretchHorizontal className="w-4 h-4" />
              <span className="hidden sm:inline">Row</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`p-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                viewMode === 'grid'
                  ? 'bg-amber-400 text-zinc-950 font-bold shadow'
                  : 'text-zinc-400 hover:text-white'
              }`}
              title="Grid View"
            >
              <LayoutGrid className="w-4 h-4" />
              <span className="hidden sm:inline">Grid</span>
            </button>
          </div>

          <CatalogSortSelect
            value={sortOption}
            onChange={handleSortChange}
            catalogLabel={title}
          />
        </div>
      </div>

      {isLoading ? (
        <div className="flex gap-3 sm:gap-4 overflow-x-auto no-scrollbar pb-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className={`flex-none ${
                isLandscapeRow
                  ? 'w-[228px] sm:w-[264px] md:w-[300px] aspect-[16/9]'
                  : 'w-[144px] sm:w-[164px] md:w-[184px] aspect-[2/3]'
              } rounded-2xl bg-[var(--bg-surface)] border border-white/[0.06] animate-pulse`}
            />
          ))}
        </div>
      ) : error ? (
        <div className="py-16 text-center rounded-2xl bg-[var(--bg-surface)] border border-white/[0.07]">
          <p className="text-sm text-zinc-300">{error}</p>
          <button
            type="button"
            onClick={loadInitial}
            className="mt-4 px-4 py-2 text-xs font-semibold rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 transition-colors cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : displayedItems.length === 0 ? (
        <div className="py-16 text-center rounded-2xl bg-[var(--bg-surface)] border border-white/[0.07] space-y-3">
          <Film className="w-10 h-10 text-zinc-600 mx-auto" />
          <h3 className="text-lg font-bold text-white font-display">
            {activeFilterCount > 0 ? 'No titles match the active filters' : 'No titles available'}
          </h3>
          <p className="text-xs text-zinc-400">
            {activeFilterCount > 0
              ? 'Reset filters or loosen rating and year criteria to see more titles.'
              : 'Check back later or return to the hub.'}
          </p>
          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="mt-2 px-4 py-2 text-xs font-bold rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 transition-colors cursor-pointer"
            >
              Reset All Filters
            </button>
          )}
        </div>
      ) : viewMode === 'row' ? (
        /* Singular Horizontal Row */
        <div className="relative group/singular-row my-2">
          {/* Left floating arrow */}
          <button
            type="button"
            onClick={() => scrollRow('left')}
            aria-label="Scroll left"
            className="hidden sm:flex absolute -left-4 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-black/85 hover:bg-black border border-white/20 text-white items-center justify-center transition-all opacity-0 group-hover/singular-row:opacity-100 shadow-[0_4px_24px_rgba(0,0,0,0.85)] cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          {/* Single continuous horizontal scroll track */}
          <div
            ref={rowContainerRef}
            className="flex items-stretch gap-3 sm:gap-4 overflow-x-auto no-scrollbar scroll-smooth pb-4 px-1"
          >
            {displayedItems.map((media, idx) => (
              <MediaCard
                key={`${media.id}-${idx}`}
                media={media}
                tracking={trackingMap[media.id]}
                aspectRatio={isLandscapeRow ? 'backdrop' : 'poster'}
                layout="row"
                onSelect={m => {
                  if (m.nextEpisodeInfo && m.mediaType !== 'movie') {
                    navigate(
                      `/sources/tv/${encodeURIComponent(m.id)}/${m.nextEpisodeInfo.seasonNumber}/${m.nextEpisodeInfo.episodeNumber}`
                    );
                    return;
                  }
                  onSelectMedia(m);
                }}
                onQuickAction={onQuickAction}
                onOpenNuvio={onOpenNuvio}
              />
            ))}

            {/* Sentinel at the right edge for infinite horizontal scroll */}
            <div ref={observerRef} className="shrink-0 min-w-[70px] flex items-center justify-center">
              {isLoadingMore ? (
                <div className="flex flex-col items-center gap-2 p-3 text-amber-400">
                  <RefreshCw className="w-5 h-5 animate-spin" />
                  <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">Loading...</span>
                </div>
              ) : hasMore ? (
                <button
                  type="button"
                  onClick={() => loadMore()}
                  className="px-4 py-2.5 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-elevated)] border border-white/[0.1] text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap shadow-md"
                >
                  Load More
                </button>
              ) : null}
            </div>
          </div>

          {/* Right floating arrow */}
          <button
            type="button"
            onClick={() => scrollRow('right')}
            aria-label="Scroll right"
            className="hidden sm:flex absolute -right-4 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-black/85 hover:bg-black border border-white/20 text-white items-center justify-center transition-all opacity-0 group-hover/singular-row:opacity-100 shadow-[0_4px_24px_rgba(0,0,0,0.85)] cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      ) : (
        /* Alternative Grid View */
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 sm:gap-4 pb-4">
            {displayedItems.map((media, idx) => (
              <MediaCard
                key={`${media.id}-${idx}`}
                media={media}
                tracking={trackingMap[media.id]}
                aspectRatio={isLandscapeRow ? 'backdrop' : 'poster'}
                layout="grid"
                onSelect={m => {
                  if (m.nextEpisodeInfo && m.mediaType !== 'movie') {
                    navigate(
                      `/sources/tv/${encodeURIComponent(m.id)}/${m.nextEpisodeInfo.seasonNumber}/${m.nextEpisodeInfo.episodeNumber}`
                    );
                    return;
                  }
                  onSelectMedia(m);
                }}
                onQuickAction={onQuickAction}
                onOpenNuvio={onOpenNuvio}
              />
            ))}
          </div>

          <div ref={observerRef} className="py-8 flex justify-center items-center">
            {isLoadingMore ? (
              <div className="flex items-center gap-2 text-xs text-zinc-400">
                <RefreshCw className="w-4 h-4 animate-spin text-amber-400" />
                <span>Loading more titles...</span>
              </div>
            ) : hasMore ? (
              <button
                type="button"
                onClick={() => loadMore()}
                className="px-6 py-2.5 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-elevated)] border border-white/[0.1] text-xs font-semibold text-white transition-colors cursor-pointer"
              >
                Load More
              </button>
            ) : (
              <span className="text-xs text-zinc-500 font-mono tabular-nums">
                Showing all {displayedItems.length} titles
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
};
