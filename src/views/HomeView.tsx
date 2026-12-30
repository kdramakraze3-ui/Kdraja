import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Search,
  Compass,
  RefreshCw,
  ChevronRight,
  AlertCircle,
  Layers,
  SlidersHorizontal,
  Pin,
  Bookmark,
  PlayCircle,
  History
} from 'lucide-react';
import {
  ContinueWatchingItem,
  DynamicEventSummary,
  NormalizedMediaStub,
  NuvioAccountStatus,
  TrackingRecord,
  TrendingSpotlightPayload,
  WatchHistoryEntry
} from '../types/index.js';
import {
  HeroCatalogSourceRef,
  PageLayoutConfig,
  RowConfig,
  createDefaultHeroConfig,
  sortRowsWithPinned
} from '../types/layoutConfig.js';
import { useRouter } from '../router/index.js';
import { api } from '../services/api.js';
import { FolderTile } from '../components/xperience/FolderTile.js';
import { revalidateDynamicCovers } from '../hooks/useDynamicCover.js';
import { refreshStagnantPosters } from '../hooks/usePosterRefreshToken.js';
import {
  EnrichedXperienceGroup,
  selectHomeRootGroups
} from '../utils/xperienceDistribution.js';
import { sortCatalog, SortOption } from '../utils/catalogSort.js';
import { useCustomizablePageLayout } from '../hooks/useCustomizablePageLayout.js';
import { ConfigurableHero } from '../components/customization/ConfigurableHero.js';
import { CustomizationToolbar } from '../components/customization/CustomizationToolbar.js';
import { HeroManagerModal } from '../components/customization/HeroManagerModal.js';
import { RowManagerModal } from '../components/customization/RowManagerModal.js';
import { StyledCatalogRow } from '../components/customization/StyledCatalogRow.js';
import { HubFilterState } from '../components/customization/HubFilterBar.js';
import { ContinueCard } from '../components/media/ContinueCard.js';
import { HomeEventHubSection } from '../components/home/HomeEventHubSection.js';
import { MediaImage } from '../components/common/MediaImage.js';
import { getPosterOrientation } from '../utils/posterPattern.js';

interface HomeViewProps {
  currentProfileName?: string;
  featuredMedia?: NormalizedMediaStub | null;
  trendingSpotlight?: TrendingSpotlightPayload | null;
  nuvioStatus?: NuvioAccountStatus | null;
  isSyncingNuvio?: boolean;
  onSyncNuvio?: () => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
  onSelectMedia?: (media: NormalizedMediaStub) => void;
  onQuickAction?: (
    action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite',
    media: NormalizedMediaStub
  ) => void;
  onShowToast?: (msg: string) => void;
  trackingMap?: Record<string, TrackingRecord>;
  trackingList?: TrackingRecord[];
  watchHistory?: WatchHistoryEntry[];
  focusEventId?: string;
  focusEventHub?: boolean;
  isLoading?: boolean;
  [key: string]: any;
}

interface HomeCatalogDescriptor {
  id: string;
  type: 'movie' | 'series';
  name: string;
  description?: string;
  group?: string;
  groupLabel: string;
  genre?: string | null;
  widgetId?: string;
}

interface HomeRowFeedState {
  items: NormalizedMediaStub[];
  hasMore: boolean;
  loading: boolean;
  loadingMore: boolean;
  error?: string;
}

const DEFAULT_HOME_FILTER: HubFilterState = {
  mediaType: 'all',
  sort: 'default'
};

function getCatalogFeedKey(type: 'movie' | 'series', catalogId: string, genre?: string | null): string {
  const cleanGenre = genre && genre !== 'All' && genre !== 'None' ? genre.trim() : '';
  return cleanGenre ? `${type}:${catalogId}:${cleanGenre}` : `${type}:${catalogId}`;
}

function toContinueWatchingStub(item: ContinueWatchingItem): NormalizedMediaStub {
  const isMovie = item.mediaType === 'movie';
  const preferredBackdrop = isMovie
    ? (item.backdropUrl || item.posterUrl || '')
    : (item.stillUrl || item.backdropUrl || item.posterUrl || '');

  return {
    id: item.mediaId,
    mediaType: isMovie ? 'movie' : 'tv',
    title: item.title,
    voteAverage: 0,
    posterUrl: item.posterUrl || item.backdropUrl || '',
    backdropUrl: preferredBackdrop,
    nativeBackdropUrl: preferredBackdrop,
    logoUrl: item.logoUrl,
    tagline:
      item.currentSeason && item.currentEpisode
        ? `S${item.currentSeason}:E${item.currentEpisode}${item.currentEpisodeTitle ? ` · ${item.currentEpisodeTitle}` : ''}`
        : `${Math.round(item.progressPercent || 0)}% watched`
  };
}

export const HomeView: React.FC<HomeViewProps> = ({
  nuvioStatus,
  isSyncingNuvio = false,
  onSyncNuvio,
  onOpenNuvio,
  onSelectMedia,
  onQuickAction,
  onShowToast,
  trackingMap = {},
  trackingList: propTrackingList,
  watchHistory: propWatchHistory,
  focusEventId,
  focusEventHub = false
}) => {
  const { route, navigate } = useRouter();

  useEffect(() => {
    if (!focusEventHub && !focusEventId) return;
    const t = setTimeout(() => {
      const el = document.getElementById('home-event-hub');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 180);
    return () => clearTimeout(t);
  }, [focusEventHub, focusEventId]);
  const [quickSearch, setQuickSearch] = useState('');
  const [allGroups, setAllGroups] = useState<EnrichedXperienceGroup[]>([]);
  const [homeGroups, setHomeGroups] = useState<EnrichedXperienceGroup[]>([]);
  const [homeGroupsLoading, setHomeGroupsLoading] = useState(true);
  const [homeCatalogs, setHomeCatalogs] = useState<HomeCatalogDescriptor[]>([]);
  const [homeOrder, setHomeOrder] = useState<
    Array<
      | { kind: 'group'; id: string; slug: string; title: string; order: number }
      | {
          kind: 'catalog';
          id: string;
          type: 'movie' | 'series';
          name: string;
          order: number;
          aspectRatio?: 'wide' | 'square' | 'poster';
          genre?: string | null;
          widgetId?: string;
        }
    >
  >([]);
  const [homeSyncSource, setHomeSyncSource] = useState<string>('');
  const [liveSyncError, setLiveSyncError] = useState<string | null>(null);
  const [homeConfigHash, setHomeConfigHash] = useState<string>('');
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [rowsState, setRowsState] = useState<Record<string, HomeRowFeedState>>({});
  const [rowsLoading, setRowsLoading] = useState(true);
  const [rawContinueWatching, setRawContinueWatching] = useState<ContinueWatchingItem[]>([]);
  const [continueWatching, setContinueWatching] = useState<NormalizedMediaStub[]>([]);
  const [cwFilterMode, setCwFilterMode] = useState<'all' | 'resume' | 'catchup'>('all');
  const [localTrackingList, setLocalTrackingList] = useState<TrackingRecord[]>([]);
  const [localWatchHistory, setLocalWatchHistory] = useState<WatchHistoryEntry[]>([]);
  const [upcomingItems, setUpcomingItems] = useState<NormalizedMediaStub[]>([]);
  const [watchNextEpisodeHints, setWatchNextEpisodeHints] = useState<Record<string, string>>({});
  const [watchNextEpisodeTargets, setWatchNextEpisodeTargets] = useState<
    Record<string, { season: number; episode: number; title?: string; stillUrl?: string; hint: string }>
  >({});
  const [recommendedItems, setRecommendedItems] = useState<NormalizedMediaStub[]>([]);
  const [rowSorts, setRowSorts] = useState<Record<string, SortOption>>({});
  const [homeFilter, setHomeFilter] = useState<HubFilterState>(DEFAULT_HOME_FILTER);
  const [homeFilterQuery, setHomeFilterQuery] = useState('');
  const [homeGenreFilter, setHomeGenreFilter] = useState('all');
  const [isHeroManagerOpen, setIsHeroManagerOpen] = useState(false);
  const [isRowManagerOpen, setIsRowManagerOpen] = useState(false);
  const loadRunRef = useRef(0);
  const fetchingKeysRef = useRef<Set<string>>(new Set());
  const lastConfigHashRef = useRef<string>('');
  const lastSyncAtRef = useRef<number>(0);
  const syncInFlightRef = useRef<boolean>(false);

  const fetchSingleCatalog = useCallback(
    async (
      cfg: HomeCatalogDescriptor,
      opts?: { skip?: number; append?: boolean; forceRefresh?: boolean }
    ) => {
      const key = getCatalogFeedKey(cfg.type, cfg.id, cfg.genre);
      const skip = opts?.skip || 0;
      const append = Boolean(opts?.append);

      if (!append && !opts?.forceRefresh && fetchingKeysRef.current.has(key)) {
        return;
      }
      fetchingKeysRef.current.add(key);

      setRowsState(prev => ({
        ...prev,
        [key]: {
          items: prev[key]?.items || [],
          hasMore: prev[key]?.hasMore || false,
          loading: !append,
          loadingMore: append,
          error: undefined
        }
      }));

      try {
        const res = await api.getXperienceCatalogItems(cfg.type, cfg.id, {
          skip: skip > 0 ? skip : undefined,
          genre: cfg.genre || undefined,
          forceRefresh: opts?.forceRefresh
        });

        if (res.error) {
          setRowsState(prev => ({
            ...prev,
            [key]: {
              items: prev[key]?.items || [],
              hasMore: false,
              loading: false,
              loadingMore: false,
              error: res.error
            }
          }));
          return;
        }

        const fetchedRaw = res.items || [];
        const seenFetched = new Set<string>();
        const fetched = fetchedRaw.filter(item => {
          if (!item?.id || seenFetched.has(item.id)) return false;
          seenFetched.add(item.id);
          return true;
        });
        setRowsState(prev => {
          const existing = prev[key]?.items || [];
          const merged = append
            ? [...existing, ...fetched.filter(f => !existing.some(e => e.id === f.id))]
            : fetched;
          return {
            ...prev,
            [key]: {
              items: merged,
              hasMore: Boolean(res.hasMore && fetched.length > 0),
              loading: false,
              loadingMore: false
            }
          };
        });
      } catch (err: any) {
        setRowsState(prev => ({
          ...prev,
          [key]: {
            items: prev[key]?.items || [],
            hasMore: false,
            loading: false,
            loadingMore: false,
            error: err?.message || `Failed to load ${cfg.name}`
          }
        }));
      } finally {
        fetchingKeysRef.current.delete(key);
      }
    },
    []
  );

  const loadHomeRows = useCallback(
    async (forceRefresh = false, opts?: { background?: boolean }) => {
      const isBackground = Boolean(opts?.background);
      if (isBackground && syncInFlightRef.current) return;

      const runId = ++loadRunRef.current;
      syncInFlightRef.current = true;
      if (!isBackground) {
        setRowsLoading(true);
        setHomeGroupsLoading(true);
        setCatalogError(null);
      }

      try {
        const config = await api.getXperienceHomeConfig(forceRefresh);
        if (runId !== loadRunRef.current) return;

        lastSyncAtRef.current = Date.now();
        const prevHash = lastConfigHashRef.current;
        const nextHash = config.configHash || '';
        const configChanged = Boolean(prevHash && nextHash && prevHash !== nextHash);

        lastConfigHashRef.current = nextHash;
        setHomeConfigHash(nextHash);

        if (configChanged) {
          api.clearXperienceCatalogClientCache();
        }

        const loadedAllGroups = Array.isArray(config.allGroups) ? config.allGroups : [];
        const loadedHomeGroups = Array.isArray(config.homeGroups)
          ? config.homeGroups
          : selectHomeRootGroups(loadedAllGroups);
        const catalogs: HomeCatalogDescriptor[] = Array.isArray(config.homeCatalogs)
          ? config.homeCatalogs
          : [];
        const loadedHomeOrder = Array.isArray(config.homeOrder) ? config.homeOrder : [];

        setAllGroups(loadedAllGroups);
        setHomeGroups(loadedHomeGroups);
        setHomeGroupsLoading(false);
        setHomeCatalogs(catalogs);
        setHomeOrder(loadedHomeOrder);
        setHomeSyncSource(config.source || '');
        setLiveSyncError(config.liveSyncError || null);

        if (loadedHomeGroups.length > 0) {
          const previewUrls = loadedHomeGroups
            .flatMap(g => g.folders.slice(0, 8).map(f => f.coverImageUrl))
            .filter(Boolean)
            .slice(0, 120);
          if (previewUrls.length > 0) {
            revalidateDynamicCovers(
              previewUrls,
              forceRefresh || configChanged ? { force: true } : { minIntervalMs: 15000 }
            ).catch(() => {});
          }
        }

        if (isBackground && !configChanged && !forceRefresh) {
          return;
        }

        if (catalogs.length === 0) {
          setRowsState(prev => {
            if (!forceRefresh && !configChanged) return prev;
            const next: Record<string, HomeRowFeedState> = {};
            if (prev['movie:trending_today_movies']) {
              next['movie:trending_today_movies'] = prev['movie:trending_today_movies'];
            }
            return next;
          });
          setRowsLoading(false);
          return;
        }

        const activeKeys = new Set(
          catalogs.map(c => getCatalogFeedKey(c.type, c.id, c.genre))
        );
        setRowsState(prev => {
          const next: Record<string, HomeRowFeedState> = {};
          for (const k of Object.keys(prev)) {
            if (!configChanged && !forceRefresh) {
              next[k] = prev[k];
            } else if (activeKeys.has(k) || k === 'movie:trending_today_movies') {
              next[k] = prev[k];
            }
          }
          for (const c of catalogs) {
            const k = getCatalogFeedKey(c.type, c.id, c.genre);
            next[k] = forceRefresh || configChanged
              ? { items: prev[k]?.items || [], hasMore: false, loading: true, loadingMore: false }
              : prev[k] || { items: [], hasMore: false, loading: true, loadingMore: false };
          }
          return next;
        });

        // Rolling worker pool so 10, 20, 45, 60+ synced Xperience rows stream in smoothly without head-of-line blocking
        const CONCURRENCY = 6;
        let nextIndex = 0;
        let completedCount = 0;
        const workerCount = Math.min(CONCURRENCY, catalogs.length);

        await Promise.all(
          Array.from({ length: workerCount }, async () => {
            while (nextIndex < catalogs.length) {
              if (runId !== loadRunRef.current) return;
              const idx = nextIndex++;
              const cfg = catalogs[idx];
              await fetchSingleCatalog(cfg, { forceRefresh: forceRefresh || configChanged }).catch(
                () => {}
              );
              completedCount++;
              if (completedCount >= Math.min(4, catalogs.length) && runId === loadRunRef.current) {
                setRowsLoading(false);
              }
            }
          })
        );
        if (runId === loadRunRef.current) {
          setRowsLoading(false);
        }

        if (!isBackground && forceRefresh && configChanged) {
          onShowToast?.('Homepage synced with latest Xperience configuration');
        }
      } catch (err: any) {
        if (runId === loadRunRef.current && !isBackground) {
          setCatalogError(err?.message || 'Failed to sync Xperience homepage configuration');
        }
      } finally {
        syncInFlightRef.current = false;
        if (runId === loadRunRef.current && !isBackground) {
          setHomeGroupsLoading(false);
          setRowsLoading(false);
        }
      }
    },
    [fetchSingleCatalog, onShowToast]
  );

  const refreshContinueWatching = useCallback(() => {
    api
      .getContinueWatching()
      .then(items => {
        if (Array.isArray(items) && items.length > 0) {
          setRawContinueWatching(items);
          setContinueWatching(items.map(toContinueWatchingStub));
        } else {
          setRawContinueWatching([]);
          setContinueWatching([]);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadHomeRows(true);
    refreshContinueWatching();

    if (!propTrackingList) {
      api
        .getTracking()
        .then(res => {
          if (Array.isArray(res)) setLocalTrackingList(res);
        })
        .catch(() => {});
    }

    if (!propWatchHistory) {
      api
        .getWatchHistory()
        .then(res => {
          if (Array.isArray(res)) setLocalWatchHistory(res);
        })
        .catch(() => {});
    }

    Promise.all([
      api.getDynamicEvents().catch(() => [] as DynamicEventSummary[]),
      api.getUpcoming(1).catch(() => [] as NormalizedMediaStub[])
    ])
      .then(([eventsRes, tmdbUpcoming]) => {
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
              tagline: e.releaseDate ? `Premieres ${e.releaseDate}` : 'Upcoming Premiere',
              voteAverage: 0
            });
          });
        (tmdbUpcoming || []).forEach(item => {
          if (!seen.has(item.id)) {
            seen.add(item.id);
            merged.push(item);
          }
        });
        setUpcomingItems(merged.slice(0, 24));
      })
      .catch(() => {});

    api
      .getRecommendations()
      .then(res => {
        if (Array.isArray(res?.recommendations) && res.recommendations.length > 0) {
          setRecommendedItems(res.recommendations.slice(0, 16));
        }
      })
      .catch(() => {});

    const handleForegroundSync = () => {
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      if (Date.now() - lastSyncAtRef.current < 10_000) return;
      loadHomeRows(true, { background: true });
    };

    const pollTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadHomeRows(true, { background: true });
      }
    }, 60_000);

    const handleMobileNodeReady = () => {
      loadHomeRows(true);
      refreshContinueWatching();
    };

    document.addEventListener('visibilitychange', handleForegroundSync);
    window.addEventListener('focus', handleForegroundSync);
    window.addEventListener('pineapple-mobile-node-ready', handleMobileNodeReady);

    return () => {
      loadRunRef.current++;
      window.clearInterval(pollTimer);
      document.removeEventListener('visibilitychange', handleForegroundSync);
      window.removeEventListener('focus', handleForegroundSync);
      window.removeEventListener('pineapple-mobile-node-ready', handleMobileNodeReady);
    };
  }, [loadHomeRows, refreshContinueWatching, propTrackingList, propWatchHistory]);

  const effectiveTrackingList = useMemo(() => {
    if (Array.isArray(propTrackingList) && propTrackingList.length > 0) return propTrackingList;
    const mapVals = Object.values(trackingMap);
    if (mapVals.length > 0) return mapVals;
    return localTrackingList;
  }, [propTrackingList, trackingMap, localTrackingList]);

  const effectiveWatchHistory = useMemo(
    () => (Array.isArray(propWatchHistory) ? propWatchHistory : localWatchHistory),
    [propWatchHistory, localWatchHistory]
  );

  // Resolve next unwatched TV episode labels & targets for active Watch Next series
  useEffect(() => {
    const candidates: Array<{
      mediaId: string;
      seasonNum: number;
      lastEp: number;
      watchedSet: Set<string>;
    }> = [];
    const seenIds = new Set<string>();

    for (const cw of rawContinueWatching) {
      if (cw.mediaType === 'movie' || cw.nextEpisode || cw.caughtUp) continue;
      if (seenIds.has(cw.mediaId)) continue;
      seenIds.add(cw.mediaId);
      candidates.push({
        mediaId: cw.mediaId,
        seasonNum: cw.currentSeason || 1,
        lastEp: Number(cw.currentEpisode || 0),
        watchedSet: new Set()
      });
    }

    for (const t of effectiveTrackingList) {
      if (t.mediaType !== 'tv' || t.status !== 'watching') continue;
      if (seenIds.has(t.mediaId)) continue;
      seenIds.add(t.mediaId);
      candidates.push({
        mediaId: t.mediaId,
        seasonNum: t.lastWatchedSeason || 1,
        lastEp: Number(t.lastWatchedEpisode || 0),
        watchedSet: new Set(t.watchedEpisodes || [])
      });
    }

    const activeSeries = candidates.slice(0, 12);
    if (activeSeries.length === 0) return;

    let active = true;
    Promise.all(
      activeSeries.map(async rec => {
        const numericIdMatch = rec.mediaId.match(/(\d+)$/);
        if (!numericIdMatch) return null;
        const tmdbId = Number(numericIdMatch[1]);
        const { seasonNum, lastEp, watchedSet } = rec;
        try {
          const seasonData = await api.getSeason(tmdbId, seasonNum);
          const eps = Array.isArray(seasonData?.episodes)
            ? [...seasonData.episodes].sort((a, b) => a.episodeNumber - b.episodeNumber)
            : [];
          let nextEp =
            lastEp > 0
              ? eps.find(ep => ep.episodeNumber > lastEp)
              : eps.find(
                  ep =>
                    !watchedSet.has(
                      `S${String(ep.seasonNumber).padStart(2, '0')}E${String(ep.episodeNumber).padStart(2, '0')}`
                    )
                ) || eps[0];

          // If at the end of the current season, check Season + 1 Episode 1
          if (!nextEp && lastEp > 0) {
            try {
              const nextSeasonData = await api.getSeason(tmdbId, seasonNum + 1);
              const nextEps = Array.isArray(nextSeasonData?.episodes)
                ? [...nextSeasonData.episodes].sort((a, b) => a.episodeNumber - b.episodeNumber)
                : [];
              if (nextEps.length > 0) {
                nextEp = nextEps[0];
              }
            } catch {}
          }

          if (nextEp) {
            return {
              id: rec.mediaId,
              season: nextEp.seasonNumber,
              episode: nextEp.episodeNumber,
              title: nextEp.title || undefined,
              stillUrl: nextEp.stillUrl || undefined,
              hint: `Next S${nextEp.seasonNumber} E${nextEp.episodeNumber}${nextEp.title ? ` · ${nextEp.title}` : ''}`
            };
          }
        } catch {}
        return null;
      })
    ).then(results => {
      if (!active) return;
      const hints: Record<string, string> = {};
      const targets: Record<
        string,
        { season: number; episode: number; title?: string; stillUrl?: string; hint: string }
      > = {};
      results.forEach(r => {
        if (r) {
          hints[r.id] = r.hint;
          targets[r.id] = {
            season: r.season,
            episode: r.episode,
            title: r.title,
            stillUrl: r.stillUrl,
            hint: r.hint
          };
        }
      });
      if (Object.keys(hints).length > 0) {
        setWatchNextEpisodeHints(prev => ({ ...prev, ...hints }));
        setWatchNextEpisodeTargets(prev => ({ ...prev, ...targets }));
      }
    });

    return () => {
      active = false;
    };
  }, [rawContinueWatching, effectiveTrackingList]);

  // Essential Watchlist 2: My List
  const myListItems = useMemo<NormalizedMediaStub[]>(() => {
    return effectiveTrackingList
      .filter(t => t.status === 'plan_to_watch')
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .map(t => ({
        id: t.mediaId,
        mediaType: t.mediaType,
        title: t.title,
        year: t.year,
        genres: t.genres,
        posterUrl: t.posterUrl || t.backdropUrl || '',
        backdropUrl: t.backdropUrl || t.posterUrl || '',
        voteAverage: t.userRating || 0
      }));
  }, [effectiveTrackingList]);

  // Essential Watchlist 3: Watch Next (strictly the next episode of each active TV series)
  const { watchNextItems, watchNextRouteMap } = useMemo(() => {
    const map = new Map<string, NormalizedMediaStub>();
    const routes = new Map<string, { season: number; episode: number }>();

    for (const cw of rawContinueWatching) {
      if (cw.mediaType !== 'movie' || Boolean(cw.nextEpisode)) {
        const resolvedTarget = watchNextEpisodeTargets[cw.mediaId];
        if (cw.caughtUp && !cw.nextEpisode && !resolvedTarget) continue;

        const nextSeason =
          cw.nextEpisode?.seasonNumber ||
          resolvedTarget?.season ||
          cw.currentSeason ||
          1;
        const nextEpisode =
          cw.nextEpisode?.episodeNumber ||
          resolvedTarget?.episode ||
          ((cw.currentEpisode || 0) > 0 ? (cw.currentEpisode || 0) + 1 : 1);
        const nextTitle = cw.nextEpisode?.title || resolvedTarget?.title || '';
        const nextStill = cw.nextEpisode?.stillUrl || resolvedTarget?.stillUrl || cw.stillUrl || '';
        const nextHint = `Next S${nextSeason} E${nextEpisode}${nextTitle ? ` · ${nextTitle}` : ''}`;

        if (cw.mediaType !== 'movie') {
          routes.set(cw.mediaId, { season: nextSeason, episode: nextEpisode });
        }
        map.set(cw.mediaId, {
          id: cw.mediaId,
          mediaType: cw.mediaType === 'movie' ? 'movie' : 'tv',
          title: cw.title,
          posterUrl: cw.posterUrl || cw.backdropUrl || '',
          backdropUrl: nextStill || cw.backdropUrl || cw.posterUrl || '',
          nativeBackdropUrl: nextStill || cw.backdropUrl || '',
          tagline: nextHint,
          nextEpisodeInfo:
            cw.mediaType !== 'movie'
              ? {
                  seasonNumber: nextSeason,
                  episodeNumber: nextEpisode,
                  title: nextTitle || undefined,
                  stillUrl: nextStill || undefined
                }
              : undefined,
          voteAverage: 0
        });
      }
    }

    for (const t of effectiveTrackingList) {
      if (t.status === 'watching' && t.mediaType === 'tv' && !map.has(t.mediaId)) {
        const resolvedTarget = watchNextEpisodeTargets[t.mediaId];
        const nextSeason = resolvedTarget?.season || t.lastWatchedSeason || 1;
        const nextEpisode =
          resolvedTarget?.episode ||
          ((t.lastWatchedEpisode || 0) > 0 ? (t.lastWatchedEpisode || 0) + 1 : 1);
        const nextTitle = resolvedTarget?.title || '';
        const nextStill = resolvedTarget?.stillUrl || t.stillUrl || '';
        const epHint =
          resolvedTarget?.hint ||
          watchNextEpisodeHints[t.mediaId] ||
          `Next S${nextSeason} E${nextEpisode}`;
        routes.set(t.mediaId, { season: nextSeason, episode: nextEpisode });
        map.set(t.mediaId, {
          id: t.mediaId,
          mediaType: t.mediaType,
          title: t.title,
          year: t.year,
          genres: t.genres,
          posterUrl: t.posterUrl || t.backdropUrl || '',
          backdropUrl: nextStill || t.backdropUrl || t.posterUrl || '',
          nativeBackdropUrl: nextStill || t.backdropUrl || '',
          tagline: epHint,
          nextEpisodeInfo: {
            seasonNumber: nextSeason,
            episodeNumber: nextEpisode,
            title: nextTitle || undefined,
            stillUrl: nextStill || undefined
          },
          voteAverage: t.userRating || 0
        });
      }
    }

    return {
      watchNextItems: Array.from(map.values()).slice(0, 20),
      watchNextRouteMap: routes
    };
  }, [rawContinueWatching, effectiveTrackingList, watchNextEpisodeHints, watchNextEpisodeTargets]);

  // Essential Watchlist 4: Recently Watched (deduplicated history)
  const recentlyWatchedItems = useMemo<NormalizedMediaStub[]>(() => {
    const seen = new Set<string>();
    const out: NormalizedMediaStub[] = [];
    const sorted = [...effectiveWatchHistory].sort(
      (a, b) => new Date(b.watchedAt).getTime() - new Date(a.watchedAt).getTime()
    );
    for (const h of sorted) {
      if (!h.mediaId || seen.has(h.mediaId)) continue;
      seen.add(h.mediaId);
      const mType: 'movie' | 'tv' = h.mediaType === 'movie' ? 'movie' : 'tv';
      const dateStr = h.watchedAt ? new Date(h.watchedAt).toLocaleDateString() : '';
      const epStr = h.seasonNumber && h.episodeNumber ? `S${h.seasonNumber} E${h.episodeNumber}` : '';
      out.push({
        id: h.mediaId,
        mediaType: mType,
        title: h.title,
        posterUrl: h.posterUrl || h.backdropUrl || '',
        backdropUrl: h.stillUrl || h.backdropUrl || h.posterUrl || '',
        tagline: [epStr, dateStr].filter(Boolean).join(' · '),
        voteAverage: 0
      });
      if (out.length >= 20) break;
    }
    return out;
  }, [effectiveWatchHistory]);

  // Build Home layout directly from live Xperience configuration (exact interleaved order, titles, descriptions, visibility, Movie/Series sources)
  const defaultHomeLayout: PageLayoutConfig = useMemo(() => {
    const firstCatalogHero = homeCatalogs[0];
    const isLiveSource = homeSyncSource === 'xperience-live';

    const usedRowIds = new Set<string>();
    const allocateRowId = (baseId: string): string => {
      let candidate = baseId;
      let suffix = 2;
      while (usedRowIds.has(candidate)) {
        candidate = `${baseId}-${suffix++}`;
      }
      usedRowIds.add(candidate);
      return candidate;
    };

    const makeGroupRow = (group: EnrichedXperienceGroup): RowConfig => ({
      id: allocateRowId(`home-group-${group.id}`),
      kind: 'folder-group',
      enabled: group.enabled !== false && !group.hidden && group.showInHome !== false && !group.discoverOnly,
      pinned: isLiveSource ? false : Boolean(group.pinToTop),
      featured: false,
      displayTitle: group.title,
      subtitle:
        group.description ||
        `${group.folderCount} folders · ${group.movieSourceCount} Movies · ${group.seriesSourceCount} Series`,
      cardStyle: 'landscape',
      visibleCount: 12,
      density: 'comfortable',
      groupId: group.id,
      groupSlug: group.slug
    });

    const makeCatalogRow = (
      cfg: HomeCatalogDescriptor,
      aspectRatio?: 'wide' | 'square' | 'poster',
      overrideWidgetId?: string
    ): RowConfig => {
      const typeLabel = cfg.type === 'series' ? 'Series' : 'Movies';
      const wId = overrideWidgetId || cfg.widgetId;
      const baseId = wId
        ? `home-cat-${wId.replace(/[^a-zA-Z0-9_-]+/g, '-')}`
        : `home-cat-${cfg.type}-${cfg.id}${cfg.genre ? `-${cfg.genre.replace(/[^a-zA-Z0-9_-]+/g, '-')}` : ''}`;
      return {
        id: allocateRowId(baseId),
        kind: 'xperience-catalog',
        enabled: true,
        pinned: false,
        featured: false,
        displayTitle: `${cfg.name} — ${typeLabel}`,
        subtitle: cfg.description || cfg.groupLabel,
        cardStyle: getPosterOrientation() === 'landscape' ? 'landscape' : aspectRatio === 'poster' ? 'poster' : 'landscape',
        visibleCount: 20,
        density: 'comfortable',
        catalogSource: {
          type: cfg.type,
          catalogId: cfg.id,
          genre: cfg.genre ?? null,
          originalName: cfg.name,
          groupSlug: cfg.group
        }
      };
    };

    const xperienceRows: RowConfig[] = [];
    if (homeOrder.length > 0) {
      const gById = new Map(homeGroups.map(g => [g.id, g]));
      const gBySlug = new Map(homeGroups.map(g => [g.slug.toLowerCase(), g]));
      const usedGroupIds = new Set<string>();
      const usedCatalogIndices = new Set<number>();

      const takeMatchingCatalog = (entry: {
        id: string;
        type: 'movie' | 'series';
        genre?: string | null;
        widgetId?: string;
      }): HomeCatalogDescriptor | undefined => {
        if (entry.widgetId) {
          const idx = homeCatalogs.findIndex(
            (c, i) => !usedCatalogIndices.has(i) && c.widgetId === entry.widgetId
          );
          if (idx >= 0) {
            usedCatalogIndices.add(idx);
            return homeCatalogs[idx];
          }
        }
        const exactIdx = homeCatalogs.findIndex(
          (c, i) =>
            !usedCatalogIndices.has(i) &&
            c.type === entry.type &&
            c.id === entry.id &&
            (c.genre || '') === (entry.genre || '')
        );
        if (exactIdx >= 0) {
          usedCatalogIndices.add(exactIdx);
          return homeCatalogs[exactIdx];
        }
        const looseIdx = homeCatalogs.findIndex(
          (c, i) => !usedCatalogIndices.has(i) && c.type === entry.type && c.id === entry.id
        );
        if (looseIdx >= 0) {
          usedCatalogIndices.add(looseIdx);
          return homeCatalogs[looseIdx];
        }
        return undefined;
      };

      for (const entry of homeOrder) {
        if (entry.kind === 'group') {
          const g = gById.get(entry.id) || gBySlug.get(entry.slug.toLowerCase());
          if (g && !usedGroupIds.has(g.id)) {
            usedGroupIds.add(g.id);
            xperienceRows.push(makeGroupRow(g));
          }
        } else {
          const c = takeMatchingCatalog(entry);
          if (c) {
            xperienceRows.push(makeCatalogRow(c, entry.aspectRatio, entry.widgetId));
          }
        }
      }
      for (const g of homeGroups) {
        if (!usedGroupIds.has(g.id)) xperienceRows.push(makeGroupRow(g));
      }
      homeCatalogs.forEach((c, idx) => {
        if (!usedCatalogIndices.has(idx)) xperienceRows.push(makeCatalogRow(c));
      });
    } else {
      xperienceRows.push(...homeGroups.map(makeGroupRow), ...homeCatalogs.map(c => makeCatalogRow(c)));
    }

    const rows: RowConfig[] = [
      {
        id: 'home-continue-watching',
        kind: 'continue-watching',
        enabled: true,
        pinned: false,
        featured: false,
        displayTitle: 'Continue Watching',
        subtitle: 'Pick up where you left off',
        cardStyle: 'landscape',
        visibleCount: 20,
        density: 'comfortable'
      },
      {
        id: 'home-event-hub',
        kind: 'event-hub',
        enabled: true,
        pinned: false,
        featured: false,
        displayTitle: 'Event Hub',
        subtitle: 'Live releases, premieres, and upcoming schedule',
        cardStyle: 'spotlight',
        visibleCount: 12,
        density: 'comfortable'
      },
      {
        id: 'home-my-list',
        kind: 'my-list',
        enabled: true,
        pinned: false,
        featured: false,
        displayTitle: 'My List',
        subtitle: 'Saved movies & series in your watchlist',
        cardStyle: 'landscape',
        visibleCount: 20,
        density: 'comfortable'
      },
      {
        id: 'home-watch-next',
        kind: 'watch-next',
        enabled: true,
        pinned: false,
        featured: false,
        displayTitle: 'Watch Next',
        subtitle: 'Next episodes and active series',
        cardStyle: 'landscape',
        visibleCount: 20,
        density: 'comfortable'
      },
      {
        id: 'home-recently-watched',
        kind: 'recently-watched',
        enabled: true,
        pinned: false,
        featured: false,
        displayTitle: 'Recently Watched',
        subtitle: 'Your recent playback history',
        cardStyle: 'landscape',
        visibleCount: 20,
        density: 'comfortable'
      },
      {
        id: 'home-upcoming',
        kind: 'upcoming',
        enabled: true,
        pinned: false,
        featured: false,
        displayTitle: 'Upcoming Releases',
        subtitle: 'Premieres and theatrical arrivals',
        cardStyle: 'landscape',
        visibleCount: 20,
        density: 'comfortable'
      },
      ...xperienceRows,
      {
        id: 'home-recommendations',
        kind: 'recommendations',
        enabled: true,
        pinned: false,
        featured: false,
        displayTitle: 'Recommended For You',
        subtitle: 'Based on your watch activity',
        cardStyle: 'landscape',
        visibleCount: 16,
        density: 'comfortable'
      }
    ];

    return {
      scopeKey: 'home',
      ...(homeConfigHash ? { sourceSignature: homeConfigHash } : {}),
      hero: createDefaultHeroConfig({
        visible: true,
        mode: 'auto',
        rotationSeconds: 7,
        sourceType: 'mixed',
        sourceCatalog: firstCatalogHero
          ? {
              type: firstCatalogHero.type,
              catalogId: firstCatalogHero.id,
              displayName: `${firstCatalogHero.name} — ${firstCatalogHero.type === 'series' ? 'Series' : 'Movies'}`,
              genre: firstCatalogHero.genre
            }
          : {
              type: 'movie',
              catalogId: 'trending_today_movies',
              displayName: 'Trending Today — Movies'
            }
      }),
      rows,
      updatedAt: new Date().toISOString()
    };
  }, [homeGroups, homeCatalogs, homeOrder, homeSyncSource, homeConfigHash]);

  const {
    activeLayout,
    draftLayout,
    isEditMode,
    isPreviewMode,
    hasUnsavedChanges,
    enterEditMode,
    togglePreview,
    updateDraftHero,
    updateDraftRows,
    saveChanges,
    cancelChanges,
    restoreDefaults
  } = useCustomizablePageLayout('home', defaultHomeLayout);

  // Allow deep-linking into customization mode via /?customize=1 (e.g. from Profile Menu or Settings)
  useEffect(() => {
    if (route.query?.customize === '1') {
      enterEditMode();
      navigate('/', { replace: true });
    }
  }, [route.query?.customize, enterEditMode, navigate]);

  // Fetch any custom catalog needed by Hero sourceCatalog(s) or user-added xperience-catalog rows
  useEffect(() => {
    const needed: HomeCatalogDescriptor[] = [];
    const seenKeys = new Set<string>();

    const heroSources = [
      ...(activeLayout.hero.sourceCatalog ? [activeLayout.hero.sourceCatalog] : []),
      ...(activeLayout.hero.sourceCatalogs || [])
    ];
    for (const heroSrc of heroSources) {
      if (!heroSrc?.catalogId) continue;
      const heroKey = getCatalogFeedKey(heroSrc.type, heroSrc.catalogId, heroSrc.genre);
      if (!seenKeys.has(heroKey) && !rowsState[heroKey] && !fetchingKeysRef.current.has(heroKey)) {
        seenKeys.add(heroKey);
        needed.push({
          id: heroSrc.catalogId,
          type: heroSrc.type,
          name: heroSrc.displayName,
          groupLabel: heroSrc.groupTitle || 'Hero Spotlight',
          genre: heroSrc.genre
        });
      }
    }

    for (const row of activeLayout.rows) {
      if (row.kind === 'xperience-catalog' && row.enabled && row.catalogSource?.catalogId) {
        const key = getCatalogFeedKey(
          row.catalogSource.type,
          row.catalogSource.catalogId,
          row.catalogSource.genre
        );
        if (!seenKeys.has(key) && !rowsState[key] && !fetchingKeysRef.current.has(key)) {
          seenKeys.add(key);
          needed.push({
            id: row.catalogSource.catalogId,
            type: row.catalogSource.type,
            name: row.catalogSource.originalName || row.displayTitle,
            groupLabel: row.subtitle || 'Xperience Catalog',
            genre: row.catalogSource.genre
          });
        }
      }
    }

    if (needed.length > 0) {
      needed.forEach(cfg => {
        fetchSingleCatalog(cfg);
      });
    }
  }, [activeLayout.hero.sourceCatalog, activeLayout.hero.sourceCatalogs, activeLayout.rows, rowsState, fetchSingleCatalog]);

  const handleSelect = (media: NormalizedMediaStub) => {
    if (onSelectMedia) {
      onSelectMedia(media);
    } else {
      navigate(`/details/${media.mediaType || 'movie'}/${encodeURIComponent(media.id)}`);
    }
  };

  const handleWatchNow = (media: NormalizedMediaStub) => {
    const mType = media.mediaType === 'tv' ? 'tv' : 'movie';
    navigate(
      mType === 'tv'
        ? `/sources/tv/${encodeURIComponent(media.id)}/1/1`
        : `/sources/movie/${encodeURIComponent(media.id)}`
    );
  };

  const handleResumeContinueItem = (cw: ContinueWatchingItem) => {
    if (cw.mediaType === 'movie') {
      navigate(`/sources/movie/${encodeURIComponent(cw.mediaId)}`);
      return;
    }
    const useNext = Boolean(
      cw.nextEpisode && ((cw.progressPercent || 0) >= 90 || (cw.isCatchUp && (cw.progressPercent || 0) > 0))
    );
    const season = useNext ? cw.nextEpisode!.seasonNumber : cw.currentSeason || 1;
    const episode = useNext ? cw.nextEpisode!.episodeNumber : cw.currentEpisode || 1;
    navigate(`/sources/tv/${encodeURIComponent(cw.mediaId)}/${season}/${episode}`);
  };

  const handleAdvanceContinueItem = async (
    cw: ContinueWatchingItem,
    mode: 'episode' | 'catch_up_latest' = 'episode'
  ) => {
    try {
      const useNext = Boolean(cw.nextEpisode && (cw.progressPercent || 0) >= 90);
      const targetSeason = useNext ? cw.nextEpisode!.seasonNumber : cw.currentSeason || 1;
      const targetEpisode = useNext ? cw.nextEpisode!.episodeNumber : cw.currentEpisode || 1;
      const res = await api.advanceContinueWatchingEpisode({
        mediaId: cw.mediaId,
        season: targetSeason,
        episode: targetEpisode,
        mode,
        title: cw.title,
        posterUrl: cw.posterUrl,
        backdropUrl: cw.backdropUrl
      });
      if (Array.isArray(res?.continueWatching)) {
        setRawContinueWatching(res.continueWatching);
        setContinueWatching(res.continueWatching.map(toContinueWatchingStub));
      } else {
        refreshContinueWatching();
      }
      if (res?.caughtUp) {
        onShowToast?.(`All caught up on "${cw.title}"`);
      } else if (res?.nextEpisode) {
        onShowToast?.(`Up next: S${res.nextEpisode.seasonNumber} E${res.nextEpisode.episodeNumber}`);
      }
    } catch {
      onShowToast?.('Failed to update episode progress');
    }
  };

  const handleRemoveContinueItem = async (mediaId: string) => {
    try {
      const res = await api.removeFromContinueWatching(mediaId);
      if (Array.isArray(res?.continueWatching)) {
        setRawContinueWatching(res.continueWatching);
        setContinueWatching(res.continueWatching.map(toContinueWatchingStub));
      } else {
        setRawContinueWatching(prev => prev.filter(x => x.mediaId !== mediaId));
        setContinueWatching(prev => prev.filter(x => x.id !== mediaId));
      }
      onShowToast?.('Removed from Continue Watching');
    } catch {
      onShowToast?.('Failed to remove item');
    }
  };

  const handleMarkWatchedContinueItem = async (cw: ContinueWatchingItem) => {
    try {
      await api.saveTracking({
        mediaId: cw.mediaId,
        mediaType: cw.mediaType === 'movie' ? 'movie' : 'tv',
        title: cw.title,
        posterUrl: cw.posterUrl || '',
        backdropUrl: cw.backdropUrl || '',
        status: 'watched'
      });
      const res = await api.removeFromContinueWatching(cw.mediaId);
      if (Array.isArray(res?.continueWatching)) {
        setRawContinueWatching(res.continueWatching);
        setContinueWatching(res.continueWatching.map(toContinueWatchingStub));
      } else {
        setRawContinueWatching(prev => prev.filter(x => x.mediaId !== cw.mediaId));
        setContinueWatching(prev => prev.filter(x => x.id !== cw.mediaId));
      }
      onShowToast?.(`Marked "${cw.title}" as watched`);
    } catch {
      onShowToast?.('Failed to update status');
    }
  };

  const handleQuickAction = (
    action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite',
    media: NormalizedMediaStub
  ) => {
    if (onQuickAction) {
      onQuickAction(action, media);
    }
  };

  const handleOpenSeeAll = (cfg: HomeCatalogDescriptor, displayTitle?: string) => {
    const key = getCatalogFeedKey(cfg.type, cfg.id, cfg.genre);
    const items = rowsState[key]?.items || [];
    const typeLabel = cfg.type === 'series' ? 'Series' : 'Movies';
    const seeAllRoute = `/see-all/xperience/${cfg.type}/${encodeURIComponent(cfg.id)}`;
    const payload = {
      path: seeAllRoute,
      title: displayTitle || `${cfg.name} — ${typeLabel}`,
      subtitle: `Xperience Home · ${typeLabel} · ${cfg.id}`,
      items,
      backTo: '/'
    };
    try {
      sessionStorage.setItem('pineapple_see_all_context', JSON.stringify(payload));
    } catch {}
    navigate(seeAllRoute, { state: payload });
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickSearch.trim()) return;
    const clean = quickSearch.trim();
    if (clean.startsWith('tmdb-')) {
      const parts = clean.split('-');
      const type = parts[1] === 'tv' ? 'tv' : 'movie';
      navigate(`/details/${type}/${encodeURIComponent(clean)}`);
    } else {
      navigate(`/search?q=${encodeURIComponent(clean)}`);
    }
  };

  const homeActiveFilterCount =
    (homeFilter.mediaType !== 'all' ? 1 : 0) +
    (homeFilter.sort !== 'default' ? 1 : 0) +
    (homeFilterQuery.trim() ? 1 : 0) +
    (homeGenreFilter !== 'all' ? 1 : 0);

  const filterHomeItems = useCallback(
    (items: NormalizedMediaStub[]): NormalizedMediaStub[] => {
      const q = homeFilterQuery.trim().toLowerCase();
      const targetGenre = homeGenreFilter !== 'all' ? homeGenreFilter.toLowerCase() : '';
      const targetType =
        homeFilter.mediaType === 'movie'
          ? 'movie'
          : homeFilter.mediaType === 'series'
          ? 'tv'
          : null;

      if (!q && !targetGenre && !targetType) return items;

      return items.filter(item => {
        if (targetType && item.mediaType !== targetType) return false;
        if (targetGenre) {
          const hasGenre = (item.genres || []).some(
            g => String(g || '').trim().toLowerCase() === targetGenre
          );
          if (!hasGenre) return false;
        }
        if (q) {
          const inTitle = item.title.toLowerCase().includes(q);
          const inYear = item.year ? String(item.year).includes(q) : false;
          const inGenres = (item.genres || []).some(g =>
            String(g || '').toLowerCase().includes(q)
          );
          const inTagline = item.tagline ? item.tagline.toLowerCase().includes(q) : false;
          if (!inTitle && !inYear && !inGenres && !inTagline) return false;
        }
        return true;
      });
    },
    [homeFilter.mediaType, homeFilterQuery, homeGenreFilter]
  );

  // Resolve Hero feed items (from configured sourceCatalog or fallback Home catalogs)
  const heroCatalogItems = useMemo(() => {
    const src = activeLayout.hero.sourceCatalog;
    let base: NormalizedMediaStub[] = [];
    if (src?.catalogId) {
      base = rowsState[getCatalogFeedKey(src.type, src.catalogId, src.genre)]?.items || [];
    }
    if (base.length === 0) {
      base =
        (homeFilter.mediaType === 'series'
          ? rowsState['series:trending_today_series']?.items
          : rowsState['movie:trending_today_movies']?.items) ||
        rowsState['movie:snoak_top100_movies']?.items ||
        rowsState['series:trending_today_series']?.items ||
        homeCatalogs
          .filter(c => homeFilter.mediaType === 'all' || c.type === homeFilter.mediaType)
          .map(c => rowsState[getCatalogFeedKey(c.type, c.id, c.genre)]?.items || [])
          .find(arr => arr.length > 0) ||
        [];
    }
    return sortCatalog(filterHomeItems(base), homeFilter.sort);
  }, [activeLayout.hero.sourceCatalog, rowsState, homeCatalogs, homeFilter.mediaType, homeFilter.sort, filterHomeItems]);

  const heroFeedLoading = useMemo(() => {
    const src = activeLayout.hero.sourceCatalog;
    if (src?.catalogId) {
      const state = rowsState[getCatalogFeedKey(src.type, src.catalogId, src.genre)];
      return Boolean(state?.loading && state.items.length === 0);
    }
    return rowsLoading && heroCatalogItems.length === 0;
  }, [activeLayout.hero.sourceCatalog, rowsState, rowsLoading, heroCatalogItems.length]);

  const orderedEnabledRows = useMemo(() => {
    const seenIds = new Set<string>();
    return sortRowsWithPinned(activeLayout.rows).filter(r => {
      if (!r.enabled || seenIds.has(r.id)) return false;
      seenIds.add(r.id);
      if (homeFilter.mediaType !== 'all' && r.kind === 'xperience-catalog' && r.catalogSource) {
        return r.catalogSource.type === homeFilter.mediaType;
      }
      return true;
    });
  }, [activeLayout.rows, homeFilter.mediaType]);

  const { groupsById, groupsBySlug } = useMemo(() => {
    const byId = new Map<string, EnrichedXperienceGroup>();
    const bySlug = new Map<string, EnrichedXperienceGroup>();
    const source = allGroups.length > 0 ? allGroups : homeGroups;
    for (const g of source) {
      byId.set(g.id, g);
      bySlug.set(g.slug.toLowerCase(), g);
    }
    return { groupsById: byId, groupsBySlug: bySlug };
  }, [allGroups, homeGroups]);

  const homePageCatalogs = useMemo<HeroCatalogSourceRef[]>(() => {
    const out: HeroCatalogSourceRef[] = [];
    const seen = new Set<string>();
    for (const row of activeLayout.rows) {
      if (row.kind !== 'xperience-catalog' || !row.catalogSource?.catalogId) continue;
      const src = row.catalogSource;
      const key = getCatalogFeedKey(src.type, src.catalogId, src.genre);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        type: src.type,
        catalogId: src.catalogId,
        displayName: row.displayTitle || src.originalName || src.catalogId,
        genre: src.genre,
        groupSlug: src.groupSlug,
        folderSlug: src.folderSlug,
        folderTitle: row.subtitle
      });
    }
    for (const hc of homeCatalogs) {
      const key = getCatalogFeedKey(hc.type, hc.id, hc.genre);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        type: hc.type,
        catalogId: hc.id,
        displayName: hc.name,
        genre: hc.genre,
        groupTitle: hc.groupLabel
      });
    }
    return out;
  }, [activeLayout.rows, homeCatalogs]);

  const homeMovieCount = useMemo(
    () => homePageCatalogs.filter(c => c.type === 'movie').length,
    [homePageCatalogs]
  );

  const homeSeriesCount = useMemo(
    () => homePageCatalogs.filter(c => c.type === 'series').length,
    [homePageCatalogs]
  );

  const homeAvailableGenres = useMemo(() => {
    const counts = new Map<string, number>();
    for (const feed of Object.values(rowsState)) {
      for (const item of feed.items || []) {
        for (const g of item.genres || []) {
          const clean = String(g || '').trim();
          if (clean) counts.set(clean, (counts.get(clean) || 0) + 1);
        }
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name]) => name);
  }, [rowsState]);

  const resetHomeMainFilter = useCallback(() => {
    setHomeFilter(DEFAULT_HOME_FILTER);
    setHomeFilterQuery('');
    setHomeGenreFilter('all');
  }, []);

  const getHomeHeroCatalogItems = useCallback(
    (src: HeroCatalogSourceRef): NormalizedMediaStub[] => {
      if (homeFilter.mediaType !== 'all' && src.type !== homeFilter.mediaType) {
        return [];
      }
      const raw = rowsState[getCatalogFeedKey(src.type, src.catalogId, src.genre)]?.items || [];
      return sortCatalog(filterHomeItems(raw), homeFilter.sort);
    },
    [rowsState, homeFilter.mediaType, homeFilter.sort, filterHomeItems]
  );

  const handleSaveLayout = async () => {
    await saveChanges();
    onShowToast?.('Home layout & hero saved');
  };

  const handleRestoreDefaults = async () => {
    await restoreDefaults();
    onShowToast?.('Restored default Home layout');
  };

  return (
    <div className="flex flex-col w-full max-w-[1600px] min-h-screen h-auto mx-auto pb-16 gap-5 overflow-visible animate-smooth-in">
      {/* Configurable Cinematic Hero Banner */}
      <ConfigurableHero
        heroConfig={activeLayout.hero}
        catalogItems={heroCatalogItems}
        getCatalogItems={getHomeHeroCatalogItems}
        fallbackEyebrow="Featured Today"
        fallbackTitle="Pineapple+ Streaming"
        fallbackSubtitle="Stream featured releases, trending titles, and Xperience Home catalogs with Nuvio sync."
        trackingMap={trackingMap}
        onSelectMedia={handleSelect}
        onWatchNow={handleWatchNow}
        onQuickAction={handleQuickAction}
        activeFilterCount={homeActiveFilterCount}
        isEditMode={isEditMode}
        isPreviewMode={isPreviewMode}
        isLoading={heroFeedLoading}
        ariaLabel="Home Featured Showcase"
        topBarLeft={undefined}
        topBarRight={undefined}
        onOpenHeroManager={() => {
          enterEditMode();
          setIsHeroManagerOpen(true);
        }}
        onOpenRowManager={() => {
          enterEditMode();
          setIsRowManagerOpen(true);
        }}
      />

      {/* Sticky Customization Bar (visible when editing or previewing) */}
      <CustomizationToolbar
        scopeLabel="Home"
        isEditMode={isEditMode}
        isPreviewMode={isPreviewMode}
        hasUnsavedChanges={hasUnsavedChanges}
        onEnterEditMode={enterEditMode}
        onTogglePreview={togglePreview}
        onOpenHeroManager={() => setIsHeroManagerOpen(true)}
        onOpenRowManager={() => setIsRowManagerOpen(true)}
        onSaveChanges={handleSaveLayout}
        onCancelChanges={cancelChanges}
        onRestoreDefaults={handleRestoreDefaults}
      />

      {/* Hairline Utility Strip just below Hero Media (Quick Jump + Nuvio Sync + Refresh + Customize) */}
      <div className="px-4 sm:px-7 sm:-mt-2">
        <div className="py-2 sm:py-0 sm:pb-3 border-b border-white/[0.06] flex items-center justify-end sm:justify-between gap-2 sm:gap-3">
          <form onSubmit={handleSearchSubmit} className="hidden sm:flex items-center gap-2 flex-1 min-w-[220px] max-w-md">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Jump to title or TMDB ID..."
                value={quickSearch}
                onChange={e => setQuickSearch(e.target.value)}
                className="w-full h-9 pl-8 pr-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.06] border border-white/[0.08] text-xs text-white placeholder-stone-400 focus:outline-none focus:border-white/40 transition-colors"
              />
            </div>
            <button
              type="submit"
              className="h-9 px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-white text-xs font-semibold border border-white/[0.08] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Go
            </button>
          </form>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-end">
            <span className="text-xs text-stone-400 tabular-nums hidden sm:inline">
              {nuvioStatus?.connected
                ? `Nuvio: ${nuvioStatus.userEmail || 'Connected'}`
                : 'Nuvio Standalone'}
            </span>

            <div className="flex items-center gap-2">
              {onSyncNuvio && nuvioStatus?.connected && (
                <button
                  type="button"
                  onClick={onSyncNuvio}
                  disabled={isSyncingNuvio}
                  className="inline-flex items-center gap-1.5 min-h-[38px] sm:h-9 px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-xs font-semibold text-stone-200 hover:text-white transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-emerald-400 ${isSyncingNuvio ? 'animate-spin' : ''}`} />
                  <span>Sync</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  refreshStagnantPosters();
                  void loadHomeRows(true);
                }}
                disabled={rowsLoading}
                className="inline-flex items-center gap-1.5 min-h-[38px] sm:h-9 px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-xs font-semibold text-stone-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-zinc-200 ${rowsLoading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>

            {!isEditMode && !isPreviewMode && (
              <button
                type="button"
                onClick={enterEditMode}
                className="inline-flex items-center gap-1.5 min-h-[38px] sm:h-9 px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Customize</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Error banner if Xperience Home sync failed with no rows loaded */}
      {catalogError && homeGroups.length === 0 && homeCatalogs.length === 0 && (
        <div className="mx-3.5 sm:mx-7 p-4 rounded-2xl bg-red-500/10 border border-red-500/25 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm text-red-200">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{catalogError}</span>
          </div>
          <button
            type="button"
            onClick={() => loadHomeRows(true)}
            className="px-3.5 py-2 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Notice if live Xperience endpoint failed and snapshot fallback is active */}
      {liveSyncError && (
        <div className="mx-3.5 sm:mx-7 p-3.5 rounded-2xl bg-white/[0.04] border border-white/15 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-zinc-200">
            <AlertCircle className="w-4 h-4 text-zinc-300 shrink-0" />
            <span>Live Xperience sync unavailable ({liveSyncError}). Showing last local configuration.</span>
          </div>
          <button
            type="button"
            onClick={() => loadHomeRows(true)}
            className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Initial Loading Skeletons while fetching live Xperience Home rows */}
      {homeGroupsLoading && homeGroups.length === 0 && homeCatalogs.length === 0 && (
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, rIdx) => (
            <section key={rIdx} className="px-3.5 sm:px-7 py-3 space-y-3">
              <div className="h-6 w-48 rounded-lg bg-white/5 animate-pulse" />
              <div className="flex gap-3.5 overflow-hidden">
                {Array.from({ length: 5 }).map((_, cIdx) => (
                  <div
                    key={cIdx}
                    className="flex-none w-[235px] sm:w-[265px] aspect-video rounded-xl bg-white/[0.04] border border-white/10 animate-pulse"
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Honest empty state when Xperience Home has 0 rows enabled */}
      {!homeGroupsLoading && !catalogError && homeGroups.length === 0 && homeCatalogs.length === 0 && (
        <div className="mx-3.5 sm:mx-7 p-8 rounded-2xl bg-[#0c0d13] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base sm:text-lg font-bold font-display text-white">
              No Xperience Home rows are currently enabled
            </h2>
            <p className="text-xs sm:text-sm text-stone-400">
              Your live Xperience Home configuration currently contains 0 rows. Enable rows or collections in Xperience and refresh, or browse all groups directly.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => loadHomeRows(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh Home</span>
            </button>
          </div>
        </div>
      )}

      {/* Dynamic Ordered Rows (Continue Watching, Xperience Home Groups, Xperience Home Catalogs, Recommendations) */}
      <div
        data-testid="home-dynamic-rows"
        className="flex flex-col w-full h-auto gap-2 overflow-visible"
      >
        {orderedEnabledRows.map(row => {
          // 1. Continue Watching & Catch Up (rich ContinueCard strip or customized StyledCatalogRow)
          if (row.kind === 'continue-watching') {
            if (rawContinueWatching.length === 0) return null;
            if (row.cardStyle === 'grid' || row.cardStyle === 'poster') {
              return (
                <StyledCatalogRow
                  key={row.id}
                  config={row}
                  items={continueWatching}
                  trackingMap={trackingMap}
                  onSelect={handleWatchNow}
                  onQuickAction={handleQuickAction}
                  onOpenNuvio={onOpenNuvio}
                />
              );
            }
            const maxCw = Math.max(4, row.visibleCount || 20);
            const isCatchUpItem = (cw: ContinueWatchingItem) =>
              cw.mediaType !== 'movie' &&
              (Boolean(cw.isCatchUp) || (Boolean(cw.nextEpisode) && (cw.progressPercent || 0) >= 90));
            const catchUpCount = rawContinueWatching.filter(isCatchUpItem).length;
            const visibleCwItems = rawContinueWatching.filter(cw => {
              if (cwFilterMode === 'catchup') return isCatchUpItem(cw);
              if (cwFilterMode === 'resume') return !isCatchUpItem(cw);
              return true;
            });
            const cwRawList = visibleCwItems.length > 0 ? visibleCwItems : rawContinueWatching;
            const seenCwKeys = new Set<string>();
            const displayedCw = cwRawList.filter(cw => {
              const k = `${cw.mediaId}-${cw.currentSeason || 0}-${cw.currentEpisode || 0}`;
              if (seenCwKeys.has(k)) return false;
              seenCwKeys.add(k);
              return true;
            });

            return (
              <section
                key={row.id}
                aria-label={row.displayTitle || 'Continue Watching'}
                className="w-full px-4 sm:px-7 py-3 sm:py-3.5 space-y-2.5 sm:space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <div className="hidden sm:flex items-center gap-2 text-xs font-mono text-zinc-300 font-semibold">
                      {row.pinned && (
                        <Pin className="w-3.5 h-3.5 shrink-0" aria-label="Pinned row" />
                      )}
                      <PlayCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>Resume &amp; Catch Up</span>
                      {catchUpCount > 0 && (
                        <>
                          <span aria-hidden="true" className="text-stone-600">·</span>
                          <span className="text-stone-300 font-normal tabular-nums">
                            {catchUpCount} to catch up
                          </span>
                        </>
                      )}
                    </div>
                    <div className="flex items-baseline gap-2.5 min-w-0">
                      <h2 className="text-lg sm:text-xl md:text-2xl font-bold font-display text-white tracking-tight truncate">
                        {row.displayTitle || 'Continue Watching'}
                      </h2>
                      {row.subtitle && (
                        <span className="text-xs text-stone-400 hidden sm:inline truncate">
                          {row.subtitle}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {catchUpCount > 0 && (
                      <div className="hidden sm:inline-flex items-center gap-0.5 p-0.5 rounded-xl bg-white/[0.05] border border-white/[0.09]">
                        {(
                          [
                            { id: 'all', label: 'All' },
                            { id: 'catchup', label: `Catch Up (${catchUpCount})` },
                            { id: 'resume', label: 'In Progress' }
                          ] as const
                        ).map(opt => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setCwFilterMode(opt.id)}
                            className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                              cwFilterMode === opt.id
                                ? 'bg-white text-zinc-950 font-bold'
                                : 'text-stone-300 hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        navigate(cwFilterMode === 'catchup' ? '/catch-up' : '/continue-watching')
                      }
                      className="inline-flex items-center gap-1 min-h-[34px] px-2.5 sm:px-3 py-1 rounded-xl bg-transparent sm:bg-white/[0.06] hover:bg-white/[0.12] border border-transparent sm:border-white/[0.1] text-xs font-semibold text-stone-200 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <span>See All</span>
                      <ChevronRight className="w-3.5 h-3.5 text-stone-400" />
                    </button>

                    <button
                      type="button"
                      onClick={() => navigate('/watchlist')}
                      className="hidden sm:inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-xs font-semibold text-stone-200 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Bookmark className="w-3.5 h-3.5 text-zinc-200" />
                      <span>My List</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/history')}
                      className="hidden sm:inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-xs font-semibold text-stone-200 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <History className="w-3.5 h-3.5 text-zinc-200" />
                      <span>History</span>
                    </button>
                  </div>
                </div>
                <div className="flex items-stretch gap-3.5 overflow-x-auto pb-2 no-scrollbar">
                  {displayedCw.slice(0, maxCw).map(cw => (
                    <ContinueCard
                      key={`${cw.mediaId}-${cw.currentSeason || 0}-${cw.currentEpisode || 0}`}
                      item={cw}
                      layout="row"
                      onResume={handleResumeContinueItem}
                      onRemove={handleRemoveContinueItem}
                      onAdvanceEpisode={handleAdvanceContinueItem}
                      onMarkWatched={handleMarkWatchedContinueItem}
                    />
                  ))}
                </div>
              </section>
            );
          }

          // 1b. Event Hub Spotlight & Event Essential Watchlist (Single Unified Event Hub)
          if (row.kind === 'event-hub') {
            return (
              <div key={row.id} id="home-event-hub" className="scroll-mt-20">
                <HomeEventHubSection
                  title={row.displayTitle || 'Event Hub'}
                  subtitle={row.subtitle || 'Live releases, premieres, and upcoming schedule'}
                  pinned={row.pinned}
                  initialEventId={focusEventId}
                  trackingMap={trackingMap}
                  onSelectMedia={handleSelect}
                  onQuickAction={handleQuickAction}
                  onOpenNuvio={onOpenNuvio}
                />
              </div>
            );
          }

          // 1c. My List
          if (row.kind === 'my-list') {
            if (myListItems.length === 0) {
              const emptyBackdrop =
                upcomingItems[0]?.backdropUrl ||
                heroCatalogItems[0]?.nativeBackdropUrl ||
                heroCatalogItems[0]?.backdropUrl ||
                '';
              return (
                <section key={row.id} className="w-full px-3.5 sm:px-7 py-2.5">
                  <div className="p-1 sm:p-1.5 rounded-[20px] sm:rounded-[24px] hero-glass-shell">
                    <div className="relative rounded-[15px] sm:rounded-[18px] overflow-hidden bg-[#08090f] border border-white/[0.12]">
                      {emptyBackdrop && (
                        <div aria-hidden="true" className="absolute inset-0 z-0 overflow-hidden">
                          <MediaImage
                            src={emptyBackdrop}
                            alt=""
                            aspectRatio="backdrop"
                            disableCustomPattern
                            className="!aspect-auto w-full h-full object-cover object-center opacity-45 brightness-[0.92] saturate-[1.08]"
                          />
                          <div
                            className="absolute inset-0"
                            style={{
                              background:
                                'linear-gradient(90deg, rgba(6,7,11,0.94) 0%, rgba(6,7,11,0.78) 55%, rgba(6,7,11,0.64) 100%)'
                            }}
                          />
                        </div>
                      )}
                      <div className="relative z-10 px-4 sm:px-6 py-4 sm:py-5 flex flex-wrap items-center justify-between gap-4">
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.14em] text-zinc-300 font-semibold">
                            <Bookmark className="w-3.5 h-3.5 shrink-0" />
                            <span>Personal Queue</span>
                          </div>
                          <h2 className="text-base sm:text-lg font-bold font-display text-white">
                            {row.displayTitle || 'My List'}
                          </h2>
                          <p className="text-xs sm:text-sm text-stone-300 max-w-xl">
                            Save movies and series from any row or details page to keep your watchlist synced here.
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => navigate('/discover')}
                            className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-1.5 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <span>Explore Discover</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => navigate('/watchlist')}
                            className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-black/50 hover:bg-black/70 backdrop-blur-md border border-white/15 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <span>Open Watchlist</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </section>
              );
            }
            const filteredMyList = sortCatalog(filterHomeItems(myListItems), homeFilter.sort);
            if (filteredMyList.length === 0 && homeActiveFilterCount > 0) return null;
            return (
              <StyledCatalogRow
                key={row.id}
                config={row}
                items={filteredMyList}
                trackingMap={trackingMap}
                onSelect={handleSelect}
                onQuickAction={handleQuickAction}
                onOpenNuvio={onOpenNuvio}
                onSeeMore={() => navigate('/watchlist')}
              />
            );
          }

          // 1d. Watch Next
          if (row.kind === 'watch-next') {
            const filteredWatchNext = sortCatalog(filterHomeItems(watchNextItems), homeFilter.sort);
            if (filteredWatchNext.length === 0) return null;
            return (
              <StyledCatalogRow
                key={row.id}
                config={row}
                items={filteredWatchNext}
                trackingMap={trackingMap}
                onSelect={item => {
                  const target = watchNextRouteMap.get(item.id);
                  if (item.mediaType !== 'movie' && target) {
                    navigate(
                      `/sources/tv/${encodeURIComponent(item.id)}/${target.season}/${target.episode}`
                    );
                    return;
                  }
                  handleSelect(item);
                }}
                onQuickAction={handleQuickAction}
                onOpenNuvio={onOpenNuvio}
                onSeeMore={() => navigate('/see-all/home/watch-next')}
              />
            );
          }

          // 1e. Recently Watched
          if (row.kind === 'recently-watched') {
            if (recentlyWatchedItems.length === 0) {
              if (homeActiveFilterCount > 0) return null;
              const historyBackdrop =
                upcomingItems[1]?.backdropUrl ||
                upcomingItems[0]?.backdropUrl ||
                heroCatalogItems[1]?.nativeBackdropUrl ||
                heroCatalogItems[0]?.backdropUrl ||
                '';
              return (
                <section key={row.id} className="w-full px-3.5 sm:px-7 py-2">
                  <div className="relative rounded-2xl overflow-hidden bg-[#090a10] border border-white/[0.1]">
                    {historyBackdrop && (
                      <div aria-hidden="true" className="absolute inset-0 z-0 overflow-hidden">
                        <MediaImage
                          src={historyBackdrop}
                          alt=""
                          aspectRatio="backdrop"
                          disableCustomPattern
                          className="!aspect-auto w-full h-full object-cover object-center opacity-35"
                        />
                        <div
                          className="absolute inset-0"
                          style={{
                            background:
                              'linear-gradient(90deg, rgba(6,7,11,0.95) 0%, rgba(6,7,11,0.82) 60%, rgba(6,7,11,0.72) 100%)'
                          }}
                        />
                      </div>
                    )}
                    <div className="relative z-10 px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-[0.14em] text-zinc-300 font-semibold">
                          <History className="w-3 h-3 shrink-0" />
                          <span>Activity Log</span>
                        </div>
                        <h2 className="text-sm sm:text-base font-bold font-display text-white">
                          {row.displayTitle || 'Recently Watched'}
                        </h2>
                        <p className="text-xs text-stone-300">
                          Movies and episodes you finish or log will appear here automatically.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate('/history')}
                        className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 rounded-xl bg-black/55 hover:bg-black/75 backdrop-blur-md border border-white/15 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <span>Watch History</span>
                        <ChevronRight className="w-3.5 h-3.5 text-zinc-300" />
                      </button>
                    </div>
                  </div>
                </section>
              );
            }
            const filteredRecently = sortCatalog(filterHomeItems(recentlyWatchedItems), homeFilter.sort);
            if (filteredRecently.length === 0) return null;
            return (
              <StyledCatalogRow
                key={row.id}
                config={row}
                items={filteredRecently}
                trackingMap={trackingMap}
                onSelect={handleSelect}
                onQuickAction={handleQuickAction}
                onOpenNuvio={onOpenNuvio}
                onSeeMore={() => navigate('/history')}
              />
            );
          }

          // 1f. Upcoming
          if (row.kind === 'upcoming') {
            const filteredUpcoming = sortCatalog(filterHomeItems(upcomingItems), homeFilter.sort);
            if (filteredUpcoming.length === 0) return null;
            return (
              <StyledCatalogRow
                key={row.id}
                config={row}
                items={filteredUpcoming}
                trackingMap={trackingMap}
                onSelect={handleSelect}
                onQuickAction={handleQuickAction}
                onOpenNuvio={onOpenNuvio}
                onSeeMore={() =>
                  navigate('/see-all/home/upcoming', {
                    state: {
                      title: 'Upcoming Releases',
                      subtitle: 'Upcoming premieres & theatrical drops',
                      items: filteredUpcoming,
                      backTo: '/'
                    }
                  })
                }
              />
            );
          }

          // 2. Recommendations
          if (row.kind === 'recommendations') {
            const filteredRecs = sortCatalog(filterHomeItems(recommendedItems), homeFilter.sort);
            if (filteredRecs.length === 0) return null;
            return (
              <StyledCatalogRow
                key={row.id}
                config={row}
                items={filteredRecs}
                trackingMap={trackingMap}
                onSelect={handleSelect}
                onQuickAction={handleQuickAction}
                onOpenNuvio={onOpenNuvio}
                onSeeMore={() => navigate('/see-all/home/recommendations')}
              />
            );
          }

          // 3. Xperience Root Group Folder Carousel Row
          if (row.kind === 'folder-group' && (row.groupId || row.groupSlug)) {
            const group =
              (row.groupId ? groupsById.get(row.groupId) : undefined) ||
              (row.groupSlug ? groupsBySlug.get(row.groupSlug.toLowerCase()) : undefined);
            if (!group) {
              if (!homeGroupsLoading) return null;
              return (
                <section key={row.id} className="w-full shrink-0 h-auto px-3.5 sm:px-7 py-3 space-y-3">
                  <div className="h-6 w-44 rounded-lg bg-white/5 animate-pulse" />
                  <div className="flex gap-3.5 overflow-hidden">
                    {Array.from({ length: 5 }).map((_, cIdx) => (
                      <div
                        key={cIdx}
                        className="flex-none w-[240px] sm:w-[270px] aspect-video rounded-2xl bg-white/[0.04] border border-white/10 animate-pulse"
                      />
                    ))}
                  </div>
                </section>
              );
            }

            if (group.enabled === false || group.hidden) {
              return null;
            }

            const maxFolders = Math.max(4, row.visibleCount || 12);
            const qFolder = homeFilterQuery.trim().toLowerCase();
            const filteredGroupFolders = group.folders.filter(f => {
              if (homeFilter.mediaType === 'movie' && f.movieCount === 0) return false;
              if (homeFilter.mediaType === 'series' && f.seriesCount === 0) return false;
              if (qFolder) {
                const matchTitle = f.title.toLowerCase().includes(qFolder);
                const matchSrc = f.sources.some(
                  s => s.displayName.toLowerCase().includes(qFolder) || s.catalogId.toLowerCase().includes(qFolder)
                );
                if (!matchTitle && !matchSrc) return false;
              }
              return true;
            });
            const previewFolders = filteredGroupFolders.slice(0, maxFolders);
            if (!homeGroupsLoading && previewFolders.length === 0) {
              return null;
            }
            const densityPadding =
              row.density === 'compact'
                ? 'py-2'
                : row.density === 'spacious'
                ? 'py-6 sm:py-7'
                : 'py-3.5';
            const featuredBox = row.featured
              ? 'rounded-3xl bg-gradient-to-r from-white/[0.06] via-transparent to-transparent border border-white/15 mx-2 sm:mx-5 my-2'
              : '';

            return (
              <section
                key={row.id}
                className={`w-full shrink-0 h-auto overflow-visible px-3.5 sm:px-7 ${densityPadding} ${featuredBox} space-y-3`}
              >
                <div className="flex items-baseline justify-between gap-4">
                  <div className="flex flex-wrap items-baseline gap-2.5 min-w-0">
                    {row.pinned && (
                      <Pin className="w-3.5 h-3.5 text-zinc-200 shrink-0 self-center" aria-label="Pinned row" />
                    )}
                    <h2 className="text-lg sm:text-xl md:text-2xl font-bold font-display text-white tracking-tight">
                      <button
                        type="button"
                        onClick={() => navigate(`/group/${encodeURIComponent(group.slug)}`)}
                        className="hover:text-zinc-200 transition-colors cursor-pointer text-left"
                      >
                        {row.displayTitle || group.title}
                      </button>
                    </h2>
                    <span className="text-xs text-stone-400 tabular-nums hidden sm:inline">
                      {row.subtitle ||
                        `${group.folderCount} folders · ${group.movieSourceCount} Movies · ${group.seriesSourceCount} Series`}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => navigate(`/group/${encodeURIComponent(group.slug)}`)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <span>See all ({group.folderCount})</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {row.cardStyle === 'grid' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
                    {previewFolders.map(folder => (
                      <FolderTile
                        key={folder.id}
                        group={group}
                        folder={folder}
                        onOpen={() =>
                          navigate(
                            `/group/${encodeURIComponent(group.slug)}/folder/${encodeURIComponent(folder.slug)}`
                          )
                        }
                      />
                    ))}
                  </div>
                ) : (
                  <div className="flex items-stretch gap-4 overflow-x-auto py-3 px-1.5 no-scrollbar">
                    {previewFolders.map(folder => (
                      <div
                        key={folder.id}
                        className={`flex-none ${
                          row.cardStyle === 'cinematic'
                            ? 'w-[300px] sm:w-[360px] lg:w-[400px]'
                            : row.cardStyle === 'compact'
                            ? 'w-[205px] sm:w-[235px]'
                            : 'w-[250px] sm:w-[290px] lg:w-[320px]'
                        }`}
                      >
                        <FolderTile
                          group={group}
                          folder={folder}
                          onOpen={() =>
                            navigate(
                              `/group/${encodeURIComponent(group.slug)}/folder/${encodeURIComponent(folder.slug)}`
                            )
                          }
                        />
                      </div>
                    ))}
                    {group.folderCount > previewFolders.length && (
                      <button
                        type="button"
                        onClick={() => navigate(`/group/${encodeURIComponent(group.slug)}`)}
                        className="flex-none w-[185px] rounded-2xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/10 hover:border-white/30 flex flex-col items-center justify-center gap-2 p-4 text-center transition-colors cursor-pointer"
                      >
                        <div className="w-10 h-10 rounded-full bg-white/10 border border-white/25 flex items-center justify-center text-white">
                          <ChevronRight className="w-5 h-5" />
                        </div>
                        <span className="text-xs font-bold text-white">
                          View All {group.folderCount}
                        </span>
                        <span className="text-[11px] text-stone-400 tabular-nums">
                          +{group.folderCount - previewFolders.length} more
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </section>
            );
          }

          // 4. Individual Xperience Catalog Row (with all 6 Display Styles + Independent Sorting)
          if (row.kind === 'xperience-catalog' && row.catalogSource) {
            const src = row.catalogSource;
            const key = getCatalogFeedKey(src.type, src.catalogId, src.genre);
            const feed = rowsState[key] || {
              items: [],
              hasMore: false,
              loading: true,
              loadingMore: false
            };
            const currentSort = rowSorts[row.id] ?? homeFilter.sort;
            const filteredItems = filterHomeItems(feed.items);
            const sortedItems = sortCatalog(filteredItems, currentSort);
            if (
              !feed.loading &&
              sortedItems.length === 0 &&
              (homeFilterQuery.trim() || homeGenreFilter !== 'all')
            ) {
              return null;
            }
            const descriptor: HomeCatalogDescriptor = {
              id: src.catalogId,
              type: src.type,
              name: src.originalName || row.displayTitle,
              group: src.groupSlug,
              groupLabel: row.subtitle || 'Xperience Catalog',
              genre: src.genre
            };

            return (
              <StyledCatalogRow
                key={row.id}
                config={row}
                items={sortedItems}
                trackingMap={trackingMap}
                isLoading={feed.loading && feed.items.length === 0}
                hasMore={feed.hasMore}
                isLoadingMore={feed.loadingMore}
                sort={currentSort}
                onSortChange={nextSort =>
                  setRowSorts(prev => ({ ...prev, [row.id]: nextSort }))
                }
                onSelect={handleSelect}
                onQuickAction={handleQuickAction}
                onOpenNuvio={onOpenNuvio}
                onLoadMore={() =>
                  fetchSingleCatalog(descriptor, {
                    skip: feed.items.length,
                    append: true
                  })
                }
                onSeeMore={() => handleOpenSeeAll(descriptor, row.displayTitle)}
              />
            );
          }

          return null;
        })}
      </div>

      {/* Home Hero Manager Modal */}
      <HeroManagerModal
        isOpen={isHeroManagerOpen}
        scopeLabel="Home"
        pageCatalogs={homePageCatalogs}
        pageCatalogsLabel="Home"
        mainFilter={{
          title: 'Home',
          hasMovies: homeMovieCount > 0,
          hasSeries: homeSeriesCount > 0,
          movieCount: homeMovieCount,
          seriesCount: homeSeriesCount,
          value: homeFilter,
          onChange: next => {
            if (next.sort !== homeFilter.sort) {
              setRowSorts({});
            }
            setHomeFilter(next);
          },
          onReset: resetHomeMainFilter,
          searchQuery: homeFilterQuery,
          onSearchChange: setHomeFilterQuery,
          searchPlaceholder: 'Filter titles on Home...',
          genres: homeAvailableGenres,
          selectedGenre: homeGenreFilter,
          onGenreChange: setHomeGenreFilter
        }}
        draftHero={draftLayout.hero}
        onUpdateDraft={updateDraftHero}
        onPreview={togglePreview}
        onSave={handleSaveLayout}
        onCancel={cancelChanges}
        onRestoreDefaults={handleRestoreDefaults}
        onClose={() => setIsHeroManagerOpen(false)}
      />

      {/* Home Row Manager Modal */}
      <RowManagerModal
        isOpen={isRowManagerOpen}
        scopeLabel="Home"
        allowGroupRows
        draftRows={draftLayout.rows}
        onUpdateDraftRows={updateDraftRows}
        onPreview={togglePreview}
        onSave={handleSaveLayout}
        onCancel={cancelChanges}
        onRestoreDefaults={handleRestoreDefaults}
        onClose={() => setIsRowManagerOpen(false)}
      />
    </div>
  );
};
