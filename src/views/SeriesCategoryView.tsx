import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  RefreshCw,
  Layers,
  Loader2,
  Search,
  X,
  LayoutGrid,
  Rows3,
  Eye,
  EyeOff
} from 'lucide-react';
import { useSecondaryHeroVisibility } from '../hooks/useSecondaryHeroVisibility.js';
import { NormalizedMediaStub, TrackingRecord } from '../types/index.js';
import { MediaCard } from '../components/media/MediaCard.js';
import { MediaImage } from '../components/common/MediaImage.js';
import { apiFetch } from '../services/embeddedLocalServer.js';
import { PosterGlowFrame } from '../components/common/PosterGlowFrame.js';
import {
  HeroRowPickerModal,
  HeroViewConfig,
  loadHeroViewConfig,
  saveHeroViewConfig,
  resolveHeroViewSlides
} from '../components/media/HeroRowPickerModal.js';
import { UnifiedHeroShowcase, UnifiedHeroSlide } from '../components/media/UnifiedHeroShowcase.js';
import { useRouter } from '../router/index.js';
import { api } from '../services/api.js';
import { usePosterOrientation } from '../hooks/usePosterUrlPattern.js';
import { getMediaGridClassName } from '../utils/posterPattern.js';
import { getSeriesFranchisesList, FranchiseCollectionData } from '../../server/franchises-data.js';

interface SeriesCategoryViewProps {
  trackingMap: Record<string, TrackingRecord>;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite', media: NormalizedMediaStub) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
}

type SortKey = 'curated' | 'rating' | 'newest' | 'title';

interface CuratedRowRef {
  collectionId: string;
  folderId: string;
  sourceId: string;
}

interface CatalogRow {
  id: string;
  title: string;
  source?: string;
  items: NormalizedMediaStub[];
  curatedHub?: CuratedRowRef;
}

const CURATED_SERIES_HUB_ROWS: Array<{ id: string; title: string; source: string; curatedHub: CuratedRowRef }> = [
  {
    id: 'hub-discover-trending-tv',
    title: 'Trending Action & Adventure Series',
    source: 'Discover',
    curatedHub: { collectionId: 'collection-UGED6TEZ', folderId: 'folder-4a9b21f7', sourceId: 'src-ZSF2ROLX' }
  },
  {
    id: 'hub-discover-new-tv',
    title: 'New Crime Series',
    source: 'Discover',
    curatedHub: { collectionId: 'collection-UGED6TEZ', folderId: 'folder-F5BC0453', sourceId: 'src-RBOQIIWO' }
  },
  {
    id: 'hub-2020s-tv',
    title: 'Popular 2020s TV Shows',
    source: 'By Decade',
    curatedHub: { collectionId: 'collection-Y2HQBZ5I', folderId: 'folder-N0O4TY4I', sourceId: 'src-EGN6IR0V' }
  },
  {
    id: 'hub-award-winning-tv',
    title: 'Award-Winning TV Series',
    source: 'Awards',
    curatedHub: { collectionId: 'collection-56d0517f', folderId: 'folder-13a3da42', sourceId: 'src-awards-series' }
  },
  {
    id: 'hub-slow-burn-tv',
    title: 'Slow Burn Thrillers',
    source: 'Moods & Vibes',
    curatedHub: { collectionId: 'collection-3UOL2OFV', folderId: 'folder-RSVZ5OM5', sourceId: 'src-QZZBFEEG' }
  },
  {
    id: 'hub-based-on-true-story-tv',
    title: 'True Story Series',
    source: 'Based On',
    curatedHub: { collectionId: 'collection-BASEDON1', folderId: 'folder-BSTRUE01', sourceId: 'src-BTR04POS' }
  },
  {
    id: 'hub-true-crime-series',
    title: 'True Crime Docuseries',
    source: 'Documentaries',
    curatedHub: { collectionId: 'collection-4XMJ04BX', folderId: 'folder-3EO6D18E', sourceId: 'src-Z73BATLJ' }
  },
  {
    id: 'hub-nature-series',
    title: 'Nature & Wildlife Series',
    source: 'Documentaries',
    curatedHub: { collectionId: 'collection-4XMJ04BX', folderId: 'folder-KQU791FW', sourceId: 'src-EDQB4CWF' }
  },
  {
    id: 'hub-east-asian-dramas',
    title: 'East Asian Dramas',
    source: 'Asian Cinema',
    curatedHub: { collectionId: 'collection-R69FJM5K', folderId: 'folder-FZ3RIQ1V', sourceId: 'src-Z3CO8SYH' }
  },
  {
    id: 'hub-trending-anime-tv',
    title: 'Trending Anime Series',
    source: 'Anime Hub',
    curatedHub: { collectionId: 'collection-b530d60c', folderId: 'folder-08IC2WBN', sourceId: 'src-60QLR3CH' }
  }
];

const FALLBACK_SERIES_ROWS: CatalogRow[] = [
  {
    id: 'airing-now',
    title: 'Airing Now',
    source: 'Airing Signal',
    items: [
      { id: 'tmdb-tv-93812', tmdbId: 93812, title: 'Dune: Prophecy', mediaType: 'tv', year: 2024, voteAverage: 8.1, posterUrl: 'https://image.tmdb.org/t/p/w500/m1vVbLhJz6h9F6cEv7z6g9Jv0n.jpg', backdropUrl: 'https://image.tmdb.org/t/p/w1280/xOMo8BRK7PfcJv9JCnx7s5200SV.jpg', overview: 'Chronicles the Sisterhood of the Bene Gesserit.' },
      { id: 'tmdb-tv-194764', tmdbId: 194764, title: 'The Penguin', mediaType: 'tv', year: 2024, voteAverage: 8.6, posterUrl: 'https://image.tmdb.org/t/p/w500/n6h5GzG3nF0C1Xz9k5h9l4v9m1a.jpg', backdropUrl: 'https://image.tmdb.org/t/p/w1280/nMKdUUepR0i5zn0y1T4CsSB5chy.jpg', overview: 'Oz Cobb fights for control of Gotham underworld.' },
      { id: 'tmdb-tv-82856', tmdbId: 82856, title: 'The Mandalorian', mediaType: 'tv', year: 2019, voteAverage: 8.4, posterUrl: 'https://image.tmdb.org/t/p/w500/eU1i6eHXlzMOlEq0ku1R07Y9W7r.jpg', backdropUrl: 'https://image.tmdb.org/t/p/w1280/8Z8d8kdQW2z7V7E5bJj1fK3gR3k.jpg', overview: 'A lone gunfighter travels the outer reaches.' },
      { id: 'tmdb-tv-84773', tmdbId: 84773, title: 'The Rings of Power', mediaType: 'tv', year: 2022, voteAverage: 7.3, posterUrl: 'https://image.tmdb.org/t/p/w500/mYLOqiStMxDK3fYZFirgrMt8z5d.jpg', backdropUrl: 'https://image.tmdb.org/t/p/w1280/x2RS3uTcsJJ9Ifj2cgKCgodxpHQ.jpg', overview: 'Legends of the Second Age of Middle-earth.' }
    ]
  },
  {
    id: 'popular-series',
    title: 'Popular Series',
    source: 'Popular TV',
    items: [
      { id: 'tmdb-tv-83867', tmdbId: 83867, title: 'Andor', mediaType: 'tv', year: 2022, voteAverage: 8.2, posterUrl: 'https://image.tmdb.org/t/p/w500/5A2bBvO2hRzX5x6d5c6k1b1x.jpg', backdropUrl: 'https://image.tmdb.org/t/p/w1280/5A2bBvO2hRzX5x6d5c6k1b1x.jpg', overview: 'Sparks of rebellion across the galaxy.' },
      { id: 'tmdb-tv-118956', tmdbId: 118956, title: 'The Continental', mediaType: 'tv', year: 2023, voteAverage: 7.1, posterUrl: 'https://image.tmdb.org/t/p/w500/p1pxsozBvl5wVd4P3h7W9k1k.jpg', backdropUrl: 'https://image.tmdb.org/t/p/w1280/7I6VUdPj6tQECNHdviJkUHD2f89.jpg', overview: '1970s NYC hotel origins.' }
    ]
  }
];

function sortItems(items: NormalizedMediaStub[], sortBy: SortKey): NormalizedMediaStub[] {
  if (sortBy === 'curated') return items;
  const copy = [...items];
  if (sortBy === 'rating') {
    return copy.sort((a, b) => (b.voteAverage || 0) - (a.voteAverage || 0));
  }
  if (sortBy === 'newest') {
    return copy.sort((a, b) => (b.year || 0) - (a.year || 0));
  }
  return copy.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
}

const SeriesRowShelf: React.FC<{
  row: CatalogRow;
  trackingMap: Record<string, TrackingRecord>;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite', media: NormalizedMediaStub) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
  onSeeAll: () => void;
  onLoadMore?: () => void;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  defaultExpanded?: boolean;
}> = ({
  row,
  trackingMap,
  onSelectMedia,
  onQuickAction,
  onOpenNuvio,
  onSeeAll,
  onLoadMore,
  hasMore = true,
  isLoadingMore = false,
  defaultExpanded = false
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const orientation = usePosterOrientation();
  const [isGridMode, setIsGridMode] = useState(defaultExpanded);
  const [canScrollLeft, setCanScrollLeft] = useState(false);

  useEffect(() => {
    setIsGridMode(defaultExpanded);
  }, [defaultExpanded]);

  useEffect(() => {
    const el = trackRef.current;
    if (!el || isGridMode) return;

    const handleScroll = () => {
      setCanScrollLeft(el.scrollLeft > 12);
    };

    handleScroll();
    el.addEventListener('scroll', handleScroll, { passive: true });
    return () => el.removeEventListener('scroll', handleScroll);
  }, [isGridMode, row.items.length]);

  if (!row.items || row.items.length === 0) return null;

  const scrollTrack = (direction: 'left' | 'right') => {
    const el = trackRef.current;
    if (!el) return;
    const distance = el.clientWidth * 0.78;
    el.scrollBy({ left: direction === 'left' ? -distance : distance, behavior: 'smooth' });
  };

  return (
    <section className="py-6 border-t border-[var(--border-subtle)] group/shelf">
      <div className="flex items-end justify-between gap-4 mb-4">
        <div className="min-w-0">
          <div className="flex items-baseline gap-3 flex-wrap">
            <h2 className="text-xl sm:text-2xl font-bold font-display text-white tracking-tight">
              {row.title}
            </h2>
            <span className="text-xs font-mono text-zinc-400 tabular-nums">
              {row.items.length}{hasMore ? '+' : ''} titles
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div
            className="hidden sm:inline-flex items-center rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-0.5"
            role="group"
            aria-label={`Layout for ${row.title}`}
          >
            <button
              type="button"
              onClick={() => setIsGridMode(false)}
              aria-label="Row view"
              aria-pressed={!isGridMode}
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                !isGridMode
                  ? 'bg-[var(--bg-card-hover)] text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Rows3 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setIsGridMode(true)}
              aria-label="Grid view"
              aria-pressed={isGridMode}
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                isGridMode
                  ? 'bg-[var(--bg-card-hover)] text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={onSeeAll}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-300 hover:text-[var(--accent-pineapple)] transition-colors cursor-pointer whitespace-nowrap px-2 py-1"
          >
            <span>See all</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {isGridMode ? (
        <div className="space-y-5">
          <div className={getMediaGridClassName(orientation)}>
            {row.items.map(media => (
              <MediaCard
                key={`${row.id}:${media.id}`}
                media={media}
                tracking={trackingMap[media.id]}
                aspectRatio={orientation === 'landscape' ? 'backdrop' : 'poster'}
                layout="grid"
                onSelect={onSelectMedia}
                onQuickAction={onQuickAction}
                onOpenNuvio={onOpenNuvio}
              />
            ))}
          </div>
          {hasMore && onLoadMore && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={onLoadMore}
                disabled={isLoadingMore}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-card)] hover:border-[var(--accent-pineapple)]/45 text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-60"
              >
                {isLoadingMore ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent-pineapple)]" />
                    <span>Loading more...</span>
                  </>
                ) : (
                  <>
                    <span>Load more {row.title.toLowerCase()}</span>
                    <ChevronRight className="w-3.5 h-3.5 text-zinc-400" />
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="relative">
          {canScrollLeft && (
            <button
              type="button"
              aria-label={`Scroll ${row.title} left`}
              onClick={() => scrollTrack('left')}
              className="hidden sm:flex absolute left-0 top-0 bottom-0 z-20 w-11 row-fade-left items-center justify-center text-white opacity-0 group-hover/shelf:opacity-100 hover:text-[var(--accent-pineapple)] transition-opacity cursor-pointer"
            >
              <ChevronLeft className="w-7 h-7 drop-shadow-md" />
            </button>
          )}

          <div ref={trackRef} className="flex items-stretch gap-3.5 sm:gap-4 overflow-x-auto no-scrollbar scroll-smooth py-3 px-1.5">
            {row.items.slice(0, 20).map(media => (
              <MediaCard
                key={`${row.id}:${media.id}`}
                media={media}
                tracking={trackingMap[media.id]}
                aspectRatio={orientation === 'landscape' ? 'backdrop' : 'poster'}
                layout="row"
                onSelect={onSelectMedia}
                onQuickAction={onQuickAction}
                onOpenNuvio={onOpenNuvio}
              />
            ))}

            {(hasMore || row.items.length >= 12) && (
              <button
                type="button"
                onClick={onSeeAll}
                className={`flex-none ${
                  orientation === 'landscape'
                    ? 'w-[220px] sm:w-[256px] aspect-video'
                    : 'w-[144px] sm:w-[172px] aspect-[2/3]'
                } rounded-2xl bg-[var(--bg-card)] border border-[var(--border-card)] hover:border-[var(--accent-pineapple)]/50 hover:bg-[var(--bg-card-hover)] flex flex-col items-center justify-center gap-2 p-4 text-center cursor-pointer transition-colors select-none`}
              >
                <div className="w-10 h-10 rounded-full bg-[var(--bg-surface)] border border-[var(--border-card)] flex items-center justify-center text-[var(--accent-pineapple)]">
                  <ChevronRight className="w-5 h-5 ml-0.5" />
                </div>
                <span className="text-xs font-semibold text-white whitespace-nowrap">See All</span>
                <span className="text-[11px] text-zinc-400 font-mono">Browse unlimited</span>
              </button>
            )}
          </div>

          <button
            type="button"
            aria-label={`Scroll ${row.title} right`}
            onClick={() => scrollTrack('right')}
            className="hidden sm:flex absolute right-0 top-0 bottom-0 z-20 w-11 row-fade-right items-center justify-center text-white opacity-0 group-hover/shelf:opacity-100 hover:text-[var(--accent-pineapple)] transition-opacity cursor-pointer"
          >
            <ChevronRight className="w-7 h-7 drop-shadow-md" />
          </button>
        </div>
      )}
    </section>
  );
};

export const SeriesCategoryView: React.FC<SeriesCategoryViewProps> = ({
  trackingMap,
  onSelectMedia,
  onQuickAction,
  onOpenNuvio
}) => {
  const { navigate } = useRouter();
  const [isSecondaryHeroVisible, , toggleSecondaryHeroVisible] = useSecondaryHeroVisibility();
  const [data, setData] = useState<{
    heroItems: NormalizedMediaStub[];
    rows: CatalogRow[];
    franchises: FranchiseCollectionData[];
  }>({
    heroItems: FALLBACK_SERIES_ROWS[0].items,
    rows: FALLBACK_SERIES_ROWS,
    franchises: getSeriesFranchisesList()
  });
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [activeSection, setActiveSection] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('curated');
  const [rowPages, setRowPages] = useState<Record<string, number>>({});
  const [loadingMoreRows, setLoadingMoreRows] = useState<Record<string, boolean>>({});
  const [hasMoreRows, setHasMoreRows] = useState<Record<string, boolean>>({});
  const [curatedRows, setCuratedRows] = useState<CatalogRow[]>([]);

  const fetchSeriesPage = useCallback((forceRefresh = false) => {
    if (forceRefresh) setIsRefreshing(true);
    const url = forceRefresh ? '/api/pages/series?refresh=true' : '/api/pages/series';
    apiFetch(url)
      .then(async res => {
        const ct = res.headers.get('content-type') || '';
        if (res.ok && ct.includes('application/json')) {
          return res.json();
        }
        const text = await res.text().catch(() => '');
        if (text.includes('<!doctype') || text.includes('<html')) {
          throw new Error('Android static mode');
        }
        return JSON.parse(text);
      })
      .then(json => {
        if (json && Array.isArray(json.rows) && json.rows.length > 0) {
          setData({
            heroItems: Array.isArray(json.heroItems) && json.heroItems.length > 0 ? json.heroItems : json.rows[0].items,
            rows: json.rows,
            franchises: Array.isArray(json.franchises) && json.franchises.length > 0 ? json.franchises : getSeriesFranchisesList()
          });
        }
      })
      .catch(async () => {
        try {
          const recs = await api.getRecommendations({ mediaType: 'tv', mood: 'recent' });
          if (recs && recs.recommendations && recs.recommendations.length > 0) {
            const fallbackItems = recs.recommendations.map(r => ({
              id: `tmdb-tv-${r.tmdbId}`,
              tmdbId: r.tmdbId,
              title: r.title,
              mediaType: 'tv' as const,
              year: r.year,
              voteAverage: r.voteAverage,
              posterUrl: r.posterUrl,
              backdropUrl: r.backdropUrl,
              overview: r.overview
            }));
            setData({
              heroItems: fallbackItems,
              rows: [
                {
                  id: 'popular-series',
                  title: 'Popular Series',
                  source: 'Trending',
                  items: fallbackItems
                }
              ],
              franchises: getSeriesFranchisesList()
            });
          }
        } catch {}
      })
      .finally(() => {
        if (forceRefresh) setIsRefreshing(false);
      });
  }, []);

  useEffect(() => {
    fetchSeriesPage(false);
  }, [fetchSeriesPage]);

  useEffect(() => {
    let mounted = true;
    Promise.all(
      CURATED_SERIES_HUB_ROWS.map(async def => {
        try {
          const res = await api.getCustomCollectionSourceItems(
            def.curatedHub.collectionId,
            def.curatedHub.folderId,
            def.curatedHub.sourceId,
            1
          );
          if (res?.items && res.items.length > 0) {
            return {
              id: def.id,
              title: def.title,
              source: def.source,
              items: res.items,
              curatedHub: def.curatedHub
            } as CatalogRow;
          }
        } catch {
          // Silently omit failing curated row
        }
        return null;
      })
    ).then(resolved => {
      if (mounted) {
        setCuratedRows(resolved.filter((r): r is CatalogRow => r !== null));
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const allRows = useMemo(() => [...data.rows, ...curatedRows], [data.rows, curatedRows]);
  const [heroConfig, setHeroConfig] = useState<HeroViewConfig>(() => loadHeroViewConfig('series', 6));
  const [isHeroPickerOpen, setIsHeroPickerOpen] = useState(false);

  const handleUpdateHeroConfig = useCallback((next: HeroViewConfig) => {
    setHeroConfig(next);
    saveHeroViewConfig('series', next);
  }, []);

  const heroSourceRows = useMemo(
    () => allRows.map(r => ({ id: r.id, label: r.title, items: r.items })),
    [allRows]
  );

  const heroItems = useMemo(
    () => resolveHeroViewSlides(heroConfig, heroSourceRows, data.heroItems || []),
    [heroConfig, heroSourceRows, data.heroItems]
  );

  const unifiedSlides = useMemo<UnifiedHeroSlide[]>(
    () =>
      heroItems.map((media, idx) => ({
        media,
        listLabel: 'Featured Series',
        rankNumber: idx + 1
      })),
    [heroItems]
  );

  const handleHeroPlay = (media: NormalizedMediaStub) => {
    navigate(`/sources/tv/${encodeURIComponent(media.id)}/1/1`);
  };

  const handleLoadMoreRow = async (rowId: string) => {
    if (loadingMoreRows[rowId] || hasMoreRows[rowId] === false) return;
    const nextPage = (rowPages[rowId] || 1) + 1;
    setLoadingMoreRows(prev => ({ ...prev, [rowId]: true }));

    try {
      const curatedTarget = curatedRows.find(r => r.id === rowId);
      if (curatedTarget?.curatedHub) {
        const res = await api.getCustomCollectionSourceItems(
          curatedTarget.curatedHub.collectionId,
          curatedTarget.curatedHub.folderId,
          curatedTarget.curatedHub.sourceId,
          nextPage
        );
        if (res?.items && res.items.length > 0) {
          setCuratedRows(prev =>
            prev.map(r => {
              if (r.id !== rowId) return r;
              const existingIds = new Set(r.items.map(i => i.id));
              const newItems = res.items.filter((i: NormalizedMediaStub) => !existingIds.has(i.id));
              return { ...r, items: [...r.items, ...newItems] };
            })
          );
          setRowPages(prev => ({ ...prev, [rowId]: nextPage }));
          setHasMoreRows(prev => ({ ...prev, [rowId]: Boolean(res.hasMore) }));
        } else {
          setHasMoreRows(prev => ({ ...prev, [rowId]: false }));
        }
        return;
      }

      const res = await apiFetch(`/api/pages/series/row/${encodeURIComponent(rowId)}?page=${nextPage}`);
      const json = await res.json();
      if (json && json.items && json.items.length > 0) {
        setData(prev => ({
          ...prev,
          rows: prev.rows.map(r => {
            if (r.id === rowId) {
              const existingIds = new Set(r.items.map(i => i.id));
              const newItems = json.items.filter((i: NormalizedMediaStub) => !existingIds.has(i.id));
              return { ...r, items: [...r.items, ...newItems] };
            }
            return r;
          })
        }));
        setRowPages(prev => ({ ...prev, [rowId]: nextPage }));
        setHasMoreRows(prev => ({ ...prev, [rowId]: json.hasMore }));
      } else {
        setHasMoreRows(prev => ({ ...prev, [rowId]: false }));
      }
    } catch (err) {
      console.error('[SeriesCategory] Load more error:', err);
    } finally {
      setLoadingMoreRows(prev => ({ ...prev, [rowId]: false }));
    }
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const visibleRows = useMemo(() => {
    if (activeSection === 'franchises') return [];
    return allRows
      .filter(row => activeSection === 'all' || row.id === activeSection)
      .map(row => {
        const filtered = normalizedQuery
          ? row.items.filter(
              item =>
                (item.title || '').toLowerCase().includes(normalizedQuery) ||
                (item.overview || '').toLowerCase().includes(normalizedQuery) ||
                (item.genres || []).some(g => g.toLowerCase().includes(normalizedQuery))
            )
          : row.items;
        return {
          ...row,
          items: sortItems(filtered, sortBy)
        };
      })
      .filter(row => row.items.length > 0);
  }, [allRows, activeSection, normalizedQuery, sortBy]);

  const visibleFranchises = useMemo(() => {
    if (activeSection !== 'all' && activeSection !== 'franchises') return [];
    const list = data.franchises || [];
    if (!normalizedQuery) return list;
    return list.filter(
      f =>
        f.name.toLowerCase().includes(normalizedQuery) ||
        f.subtitle.toLowerCase().includes(normalizedQuery) ||
        f.category.toLowerCase().includes(normalizedQuery)
    );
  }, [data.franchises, activeSection, normalizedQuery]);

  const isFiltered = activeSection !== 'all' || normalizedQuery.length > 0 || sortBy !== 'curated';
  const heroCustomCount = heroConfig.selectedRowIds.length + heroConfig.pinnedItems.length;

  return (
    <div className="min-h-screen bg-transparent text-white flex flex-col pb-24 w-full">
      {/* Unified Full-Bleed Cinema Hero Showcase (Matches Home Principle) */}
      {isSecondaryHeroVisible && (
        <UnifiedHeroShowcase
          slides={unifiedSlides}
          trackingMap={trackingMap}
          onSelectMedia={onSelectMedia}
          onWatchNow={handleHeroPlay}
          onQuickAction={onQuickAction}
          ariaLabel="Featured TV Series Showcase"
          fallbackEyebrow="Television Catalog"
          fallbackTitle="TV Series"
          fallbackSubtitle="Airing now, top rated shows, and curated television collections."
          onOpenHeroPicker={() => setIsHeroPickerOpen(true)}
          heroCustomCount={heroCustomCount}
          heroPickerTitle="Select rows for TV Series Hero"
          topBarRight={
            <>
              <div className="inline-flex items-center rounded-xl bg-black/70 border border-white/15 p-1 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => navigate('/category/movies')}
                  className="px-3 py-1 rounded-lg text-stone-300 hover:text-white transition-colors cursor-pointer"
                >
                  Movies
                </button>
                <button
                  type="button"
                  aria-current="page"
                  className="px-3 py-1 rounded-lg bg-white/18 text-white font-semibold cursor-default"
                >
                  TV Series
                </button>
              </div>

              <button
                type="button"
                onClick={toggleSecondaryHeroVisible}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/70 hover:bg-black/85 border border-white/15 text-stone-200 hover:text-amber-300 transition-colors cursor-pointer text-xs font-semibold whitespace-nowrap"
                title="Hide Hero View"
              >
                <EyeOff className="w-3.5 h-3.5 text-amber-400" />
                <span>Hide Hero</span>
              </button>

              <button
                type="button"
                onClick={() => fetchSeriesPage(true)}
                disabled={isRefreshing}
                aria-label="Refresh series catalog"
                title="Refresh catalog"
                className="p-2 rounded-xl bg-black/70 hover:bg-black/85 border border-white/15 text-stone-200 hover:text-white transition-colors cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-amber-400' : ''}`} />
              </button>
            </>
          }
        />
      )}

      {/* Top Header when Hero is hidden */}
      {!isSecondaryHeroVisible && (
        <div className="max-w-7xl mx-auto px-4 sm:px-8 pt-4 pb-2 w-full flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08]">
          <div className="inline-flex items-center rounded-xl bg-black/45 backdrop-blur-md border border-white/15 p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => navigate('/category/movies')}
              className="px-3 py-1 rounded-lg text-stone-300 hover:text-white transition-colors cursor-pointer"
            >
              Movies
            </button>
            <button
              type="button"
              aria-current="page"
              className="px-3 py-1 rounded-lg bg-white/18 text-white font-semibold cursor-default"
            >
              TV Series
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleSecondaryHeroVisible}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-xs font-semibold text-emerald-400 transition-all cursor-pointer whitespace-nowrap"
              title="Enable Hero View"
            >
              <Eye className="w-3.5 h-3.5 text-emerald-400" />
              <span>Show Hero</span>
            </button>

            <button
              type="button"
              onClick={() => fetchSeriesPage(true)}
              disabled={isRefreshing}
              aria-label="Refresh series catalog"
              title="Refresh catalog"
              className="p-2 rounded-xl bg-black/45 hover:bg-black/70 backdrop-blur-md border border-white/15 text-stone-200 hover:text-white transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-amber-400' : ''}`} />
            </button>
          </div>
        </div>
      )}

      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-8 pt-6 w-full flex flex-col">

      {/* Interactive Catalog Control Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 mb-2">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          <button
            type="button"
            onClick={() => setActiveSection('all')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer border ${
              activeSection === 'all'
                ? 'bg-[var(--bg-card-hover)] text-white border-[var(--accent-pineapple)]/50'
                : 'bg-transparent text-zinc-400 border-transparent hover:text-white hover:bg-[var(--bg-surface)]'
            }`}
          >
            All Series
          </button>

          {allRows.map(row => (
            <button
              key={row.id}
              type="button"
              onClick={() => setActiveSection(row.id)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer border ${
                activeSection === row.id
                  ? 'bg-[var(--bg-card-hover)] text-white border-[var(--accent-pineapple)]/50'
                  : 'bg-transparent text-zinc-400 border-transparent hover:text-white hover:bg-[var(--bg-surface)]'
              }`}
            >
              {row.title}
            </button>
          ))}

          {data.franchises && data.franchises.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveSection('franchises')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer border ${
                activeSection === 'franchises'
                  ? 'bg-[var(--bg-card-hover)] text-white border-[var(--accent-pineapple)]/50'
                  : 'bg-transparent text-zinc-400 border-transparent hover:text-white hover:bg-[var(--bg-surface)]'
              }`}
            >
              Universes
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="relative flex-1 md:w-56">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Filter series..."
              aria-label="Filter TV series"
              className="w-full pl-8 pr-7 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] focus:border-[var(--accent-pineapple)]/50 text-xs text-white placeholder:text-zinc-500 outline-none transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear filter"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <select
            value={sortBy}
            onChange={e => setSortBy(e.target.value as SortKey)}
            aria-label="Sort series"
            className="px-3 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] focus:border-[var(--accent-pineapple)]/50 text-xs text-zinc-200 outline-none cursor-pointer"
          >
            <option value="curated">Curated</option>
            <option value="rating">Top Rated</option>
            <option value="newest">Newest</option>
            <option value="title">A–Z</option>
          </select>
        </div>
      </div>

      {/* Empty Filter Recovery */}
      {visibleRows.length === 0 && visibleFranchises.length === 0 && isFiltered && (
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-10 text-center space-y-3 my-4">
          <p className="text-sm font-semibold text-white">No TV series match "{searchQuery.trim()}"</p>
          <p className="text-xs text-zinc-400">Try another title, genre, or reset your active filters.</p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setActiveSection('all');
              setSortBy('curated');
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-card)] text-xs font-semibold text-white cursor-pointer"
          >
            Reset filters
          </button>
        </div>
      )}

      {/* Curated Series Rows */}
      <div className="space-y-2">
        {visibleRows.map(row => (
          <SeriesRowShelf
            key={row.id}
            row={row}
            trackingMap={trackingMap}
            onSelectMedia={onSelectMedia}
            onQuickAction={onQuickAction}
            onOpenNuvio={onOpenNuvio}
            onSeeAll={() =>
              row.curatedHub
                ? navigate(
                    `/see-all/hub/${encodeURIComponent(row.curatedHub.collectionId)}/${encodeURIComponent(row.curatedHub.folderId)}/${encodeURIComponent(row.curatedHub.sourceId)}`
                  )
                : navigate(`/see-all/series/${row.id}`)
            }
            onLoadMore={() => handleLoadMoreRow(row.id)}
            hasMore={!normalizedQuery && hasMoreRows[row.id] !== false}
            isLoadingMore={loadingMoreRows[row.id]}
            defaultExpanded={activeSection !== 'all' && activeSection !== 'franchises'}
          />
        ))}
      </div>

      {/* Television Universes & Collections */}
      {visibleFranchises.length > 0 && (
        <section className="py-8 border-t border-[var(--border-subtle)] mt-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-6">
            <div>
              <div className="flex items-center gap-2 text-[var(--accent-pineapple)] text-[11px] font-semibold uppercase tracking-[0.14em] mb-1.5 font-mono">
                <Layers className="w-3.5 h-3.5" />
                <span>Television Universes</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-bold font-display text-white tracking-tight">
                TV Collections &amp; Canon
              </h2>
              <p className="text-xs text-zinc-400 mt-1">
                Flagship series, official spin-offs, and interconnected television worlds
              </p>
            </div>
            <span className="text-xs font-mono text-zinc-400 tabular-nums">
              {visibleFranchises.length} collections
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {visibleFranchises.map((f: FranchiseCollectionData) => {
              const tvCount = f.parts.filter(p => p.mediaType === 'tv').length;
              const movieCount = f.parts.filter(p => p.mediaType === 'movie').length;
              const countLabel =
                tvCount > 0 && movieCount > 0
                  ? `${tvCount} Series · ${movieCount} Films`
                  : tvCount > 0
                  ? `${tvCount} Series`
                  : `${f.parts.length} Titles`;

              return (
                <PosterGlowFrame
                  key={f.id}
                  src={f.backdropUrl || f.posterUrl}
                  fallbackSrc={f.posterUrl}
                  className="group relative rounded-2xl bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] overflow-hidden hover:-translate-y-1 flex flex-col justify-between"
                >
                  <button
                    type="button"
                    aria-label={`Open ${f.name} collection`}
                    onClick={() => navigate(`/collection/${f.id}`)}
                    className="absolute inset-0 z-10 w-full h-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 rounded-2xl bg-transparent"
                  />
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-[var(--bg-surface)] pointer-events-none">
                    <MediaImage
                      src={f.backdropUrl || f.posterUrl}
                      alt={f.name}
                      aspectRatio="backdrop"
                      mediaType="tv"
                      title={f.name}
                      className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-500 opacity-90"
                    />
                    <div className="absolute inset-0 hero-vignette-bottom opacity-80" />
                  </div>

                  <div className="p-4 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-mono text-zinc-400 tabular-nums">
                      <span className="text-[var(--accent-pineapple)] font-semibold">{countLabel}</span>
                      <span aria-hidden="true" className="text-zinc-600">·</span>
                      <span className="truncate">{f.category}</span>
                    </div>
                    <h3 className="text-sm font-bold font-display text-white group-hover:text-[var(--accent-pineapple-bright)] transition-colors line-clamp-1">
                      {f.name}
                    </h3>
                    <p className="text-xs text-zinc-400 line-clamp-1">
                      {f.subtitle}
                    </p>
                  </div>
                </PosterGlowFrame>
              );
            })}
          </div>
        </section>
      )}
      </div>

      <HeroRowPickerModal
        isOpen={isHeroPickerOpen}
        onClose={() => setIsHeroPickerOpen(false)}
        title="TV Series"
        config={heroConfig}
        defaultMaxSlides={6}
        sourceRows={heroSourceRows}
        onChangeConfig={handleUpdateHeroConfig}
      />
    </div>
  );
};

