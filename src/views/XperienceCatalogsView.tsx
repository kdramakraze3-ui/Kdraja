import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Compass,
  Search,
  RefreshCw,
  Film,
  Tv,
  SlidersHorizontal,
  ChevronDown,
  AlertCircle,
  Sparkles,
  X
} from 'lucide-react';
import { NormalizedMediaStub, TrackingRecord } from '../types/index.js';
import { api } from '../services/api.js';
import { MediaRow } from '../components/media/MediaRow.js';
import { useRouter } from '../router/index.js';

export interface XperienceCatalogItem {
  id: string;
  type: 'movie' | 'series';
  name: string;
  group: string;
  groupLabel: string;
  genres: string[];
  requiresGenre: boolean;
  supportsSkip: boolean;
}

interface XperienceCatalogsViewProps {
  trackingMap: Record<string, TrackingRecord>;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite', media: NormalizedMediaStub) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
  initialGroup?: string;
  initialCatalogId?: string;
  initialCatalogType?: 'movie' | 'series';
  mode?: 'catalogs' | 'genres';
}

interface RowFeedState {
  items: NormalizedMediaStub[];
  hasMore: boolean;
  loading: boolean;
  loadingMore: boolean;
  error?: string;
}

const ROWS_PER_BATCH = 6;

export const XperienceCatalogsView: React.FC<XperienceCatalogsViewProps> = ({
  trackingMap,
  onSelectMedia,
  onQuickAction,
  onOpenNuvio,
  initialGroup,
  initialCatalogId,
  initialCatalogType,
  mode = 'catalogs'
}) => {
  const { navigate } = useRouter();
  const isGenreMode = mode === 'genres';

  const [catalogs, setCatalogs] = useState<XperienceCatalogItem[]>([]);
  const [groups, setGroups] = useState<Array<{ id: string; label: string; count: number }>>([]);
  const [directoryLoading, setDirectoryLoading] = useState(true);
  const [directoryError, setDirectoryError] = useState<string | null>(null);

  const [selectedGroup, setSelectedGroup] = useState<string>(
    isGenreMode ? 'genres' : initialGroup || 'all'
  );
  const [mediaFilter, setMediaFilter] = useState<'all' | 'movie' | 'series'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Optional single focused row + genre sub-filter
  const [focusedCatalog, setFocusedCatalog] = useState<XperienceCatalogItem | null>(null);
  const [selectedGenre, setSelectedGenre] = useState<string>('All');
  const [visibleRowLimit, setVisibleRowLimit] = useState<number>(ROWS_PER_BATCH);

  // Cache of loaded landscape rows keyed by `${type}:${id}:${genre}`
  const [rowFeeds, setRowFeeds] = useState<Record<string, RowFeedState>>({});

  useEffect(() => {
    if (isGenreMode) {
      setSelectedGroup('genres');
      setFocusedCatalog(null);
    } else if (initialGroup) {
      setSelectedGroup(initialGroup);
    }
  }, [isGenreMode, initialGroup]);

  const loadDirectory = useCallback(
    async (forceRefresh = false) => {
      setDirectoryLoading(true);
      setDirectoryError(null);
      try {
        const dir = await api.getXperienceDirectory(forceRefresh);
        const list = dir.catalogs || [];
        setCatalogs(list);
        setGroups((dir.groups || []).filter(g => g.id !== 'collections' && g.count > 0));

        if (initialCatalogId) {
          const match =
            list.find(
              c =>
                c.id === initialCatalogId &&
                (!initialCatalogType || c.type === initialCatalogType)
            ) || list.find(c => c.id === initialCatalogId);
          if (match) {
            setFocusedCatalog(match);
          }
        }
      } catch (err: any) {
        setDirectoryError(err?.message || 'Unable to load Xperience catalog directory.');
      } finally {
        setDirectoryLoading(false);
      }
    },
    [initialCatalogId, initialCatalogType]
  );

  useEffect(() => {
    loadDirectory(false);
  }, [loadDirectory]);

  const filteredCatalogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const seen = new Set<string>();
    return catalogs.filter(c => {
      const effectiveGroup = isGenreMode ? 'genres' : selectedGroup;
      if (effectiveGroup !== 'all' && c.group !== effectiveGroup) return false;
      if (mediaFilter !== 'all' && c.type !== mediaFilter) return false;
      if (q) {
        const matches =
          c.name.toLowerCase().includes(q) ||
          c.groupLabel.toLowerCase().includes(q) ||
          c.id.toLowerCase().includes(q);
        if (!matches) return false;
      }
      const dedupeKey = effectiveGroup === 'all' ? `${c.type}:${c.id}` : `${c.type}:${c.id}:${c.group || ''}`;
      if (seen.has(dedupeKey)) return false;
      seen.add(dedupeKey);
      return true;
    });
  }, [catalogs, isGenreMode, selectedGroup, mediaFilter, searchQuery]);

  // Prioritize clean flagship rows at the front when browsing genres/all
  const orderedCatalogs = useMemo(() => {
    if (isGenreMode || selectedGroup === 'genres') {
      const base = filteredCatalogs.filter(c => c.id !== 'discover_all_movies' && c.id !== 'discover_all_series');
      const discover = filteredCatalogs.filter(c => c.id === 'discover_all_movies' || c.id === 'discover_all_series');
      // Sort core genre rows (e.g. genre_action_movies) ahead of _latest_ and _toprated_
      const primary = base.filter(c => !c.id.includes('_latest_') && !c.id.includes('_toprated_'));
      const variants = base.filter(c => c.id.includes('_latest_') || c.id.includes('_toprated_'));
      return [...primary, ...variants, ...discover];
    }
    if (selectedGroup === 'all') {
      const groupPriority: Record<string, number> = {
        featured: 0,
        streaming: 1,
        genres: 2,
        studios: 3,
        networks: 4,
        anime: 5,
        awards: 6,
        themed: 7,
        decades: 8,
        world: 9,
        bingecat: 10,
        creators: 11
      };
      const flagshipIds = new Map<string, number>([
        ['trending_movies', 0],
        ['trending_series', 1],
        ['trakt_trending_movies', 2],
        ['trakt_trending_series', 3],
        ['trending_imdb_top100_movies', 4],
        ['trending_imdb_top100_series', 5],
        ['aicat_streamservice_10648454', 6],
        ['aicat_streamservice_10648455', 7]
      ]);
      return [...filteredCatalogs].sort((a, b) => {
        const fa = flagshipIds.get(a.id);
        const fb = flagshipIds.get(b.id);
        if (fa !== undefined || fb !== undefined) {
          return (fa ?? 999) - (fb ?? 999);
        }
        const aDiscover = a.id === 'discover_all_movies' || a.id === 'discover_all_series';
        const bDiscover = b.id === 'discover_all_movies' || b.id === 'discover_all_series';
        if (aDiscover !== bDiscover) return aDiscover ? 1 : -1;
        const pa = groupPriority[a.group] ?? 50;
        const pb = groupPriority[b.group] ?? 50;
        if (pa !== pb) return pa - pb;
        return 0;
      });
    }
    return filteredCatalogs;
  }, [filteredCatalogs, isGenreMode, selectedGroup]);

  const visibleRowCatalogs = useMemo(() => {
    if (focusedCatalog) return [focusedCatalog];
    return orderedCatalogs.slice(0, visibleRowLimit);
  }, [focusedCatalog, orderedCatalogs, visibleRowLimit]);

  const fetchCatalogRow = useCallback(
    async (cat: XperienceCatalogItem, genre: string, skip = 0, append = false, forceRefresh = false) => {
      const key = `${cat.type}:${cat.id}:${genre}`;
      setRowFeeds(prev => ({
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
        const res = await api.getXperienceCatalogItems(cat.type, cat.id, {
          skip: skip > 0 ? skip : undefined,
          genre: genre !== 'All' ? genre : undefined,
          forceRefresh
        });
        const rawItems = res.items || [];
        const seenItemIds = new Set<string>();
        const nextItems = rawItems.filter(item => {
          if (!item?.id || seenItemIds.has(item.id)) return false;
          seenItemIds.add(item.id);
          return true;
        });
        setRowFeeds(prev => {
          const existing = prev[key]?.items || [];
          const merged = append
            ? [...existing, ...nextItems.filter(n => !existing.some(e => e.id === n.id))]
            : nextItems;
          return {
            ...prev,
            [key]: {
              items: merged,
              hasMore: Boolean(res.hasMore && nextItems.length > 0),
              loading: false,
              loadingMore: false
            }
          };
        });
      } catch (err: any) {
        setRowFeeds(prev => ({
          ...prev,
          [key]: {
            items: prev[key]?.items || [],
            hasMore: false,
            loading: false,
            loadingMore: false,
            error: err?.message || 'Failed to load row'
          }
        }));
      }
    },
    []
  );

  // Load any visible row not yet cached
  useEffect(() => {
    visibleRowCatalogs.forEach(cat => {
      const activeGenre = focusedCatalog?.id === cat.id ? selectedGenre : 'All';
      const key = `${cat.type}:${cat.id}:${activeGenre}`;
      const state = rowFeeds[key];
      if (!state) {
        fetchCatalogRow(cat, activeGenre, 0, false, false);
      }
    });
  }, [visibleRowCatalogs, focusedCatalog, selectedGenre, rowFeeds, fetchCatalogRow]);

  const handleRefreshVisible = () => {
    loadDirectory(true);
    visibleRowCatalogs.forEach(cat => {
      const activeGenre = focusedCatalog?.id === cat.id ? selectedGenre : 'All';
      fetchCatalogRow(cat, activeGenre, 0, false, true);
    });
  };

  return (
    <div className="min-h-screen w-full max-w-[1600px] mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6 animate-smooth-in">
      {/* Header */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-white/10">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold tracking-wider text-zinc-400">
            {isGenreMode ? 'Xperience Genres · Landscape Rows' : 'Xperience Addon · Landscape Rows'}
          </p>
          <h1 className="text-2xl sm:text-4xl font-black font-display text-white tracking-tight">
            {isGenreMode ? 'Genres' : 'Xperience Catalogs'}
          </h1>
          <p className="text-xs sm:text-sm text-stone-400 max-w-2xl leading-relaxed">
            {isGenreMode
              ? 'Scroll horizontal 16:9 landscape rows across Action, Adventure, Comedy, Crime, Drama, Fantasy, Horror, Sci-Fi, Thriller, and more.'
              : 'Browse streaming platforms, genres, studios, TV networks, anime rankings, awards, decades, and world cinema as horizontal landscape rows.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <span className="text-xs font-mono tabular-nums text-stone-400">
            {orderedCatalogs.length} rows available
          </span>
          <span aria-hidden="true" className="text-stone-700">·</span>
          <button
            type="button"
            onClick={handleRefreshVisible}
            disabled={directoryLoading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-stone-200 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-zinc-200 ${directoryLoading ? 'animate-spin' : ''}`} />
            <span>Refresh Rows</span>
          </button>
        </div>
      </header>

      {/* Search & Filter Toolbar */}
      <section className="space-y-3.5">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => {
                setSearchQuery(e.target.value);
                setFocusedCatalog(null);
                setVisibleRowLimit(ROWS_PER_BATCH);
              }}
              placeholder={
                isGenreMode
                  ? 'Filter genre rows (e.g. Action, Horror, Sci-Fi, Romance)...'
                  : 'Filter Xperience rows (e.g. Netflix, Oscar, Anime, A24, 90s, Horror)...'
              }
              className="w-full h-10 pl-10 pr-4 rounded-xl bg-white/5 border border-white/10 text-xs sm:text-sm text-white placeholder-stone-500 focus:outline-none focus:border-white/40 transition-colors"
            />
          </div>

          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-white/5 border border-white/10 shrink-0 self-start">
            {(
              [
                { id: 'all', label: 'All Types', icon: Sparkles },
                { id: 'movie', label: 'Movies', icon: Film },
                { id: 'series', label: 'Series', icon: Tv }
              ] as const
            ).map(tab => {
              const Icon = tab.icon;
              const active = mediaFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setMediaFilter(tab.id);
                    setFocusedCatalog(null);
                    setVisibleRowLimit(ROWS_PER_BATCH);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-zinc-950 font-bold'
                      : 'text-stone-300 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Category Filter Strip (hidden in pure Genres mode) */}
        {!isGenreMode && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            <button
              type="button"
              onClick={() => {
                setSelectedGroup('all');
                setFocusedCatalog(null);
                setVisibleRowLimit(ROWS_PER_BATCH);
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
                selectedGroup === 'all'
                  ? 'bg-white text-zinc-950 border-white font-bold'
                  : 'bg-white/5 text-stone-300 border-white/10 hover:text-white hover:bg-white/10'
              }`}
            >
              All Categories ({catalogs.length})
            </button>
            {groups.map(group => {
              const isActive = selectedGroup === group.id;
              return (
                <button
                  key={group.id}
                  type="button"
                  onClick={() => {
                    setSelectedGroup(group.id);
                    setFocusedCatalog(null);
                    setVisibleRowLimit(ROWS_PER_BATCH);
                  }}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 border tabular-nums ${
                    isActive
                      ? 'bg-white text-zinc-950 border-white font-bold'
                      : 'bg-white/5 text-stone-300 border-white/10 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {group.label} ({group.count})
                </button>
              );
            })}
          </div>
        )}

        {/* Horizontal Row Selector Strip */}
        {orderedCatalogs.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            <button
              type="button"
              onClick={() => {
                setFocusedCatalog(null);
                setSelectedGenre('All');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
                !focusedCatalog
                  ? 'bg-white/15 text-white border-white/30'
                  : 'bg-white/[0.03] text-stone-400 border-white/10 hover:text-white'
              }`}
            >
              Stacked Rows View
            </button>

            {orderedCatalogs.slice(0, 40).map((cat, idx) => {
              const isSelected = focusedCatalog?.id === cat.id && focusedCatalog?.type === cat.type;
              return (
                <button
                  key={`${cat.type}:${cat.id}:${cat.group || ''}:${idx}`}
                  type="button"
                  onClick={() => {
                    setSelectedGenre('All');
                    setFocusedCatalog(cat);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
                    isSelected
                      ? 'bg-white text-zinc-950 border-white font-bold'
                      : 'bg-white/[0.03] border-white/10 text-stone-300 hover:bg-white/[0.07] hover:text-white'
                  }`}
                >
                  <span>{cat.name}</span>
                  <span className={`text-[10px] ${isSelected ? 'text-zinc-600' : 'text-stone-400'}`}>
                    ({cat.type === 'series' ? 'TV' : 'Movie'})
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Focused Row Controls (if a single row is focused) */}
      {focusedCatalog && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-white/[0.03] border border-white/10">
          <div className="flex items-center gap-2.5 text-xs text-stone-300">
            <Compass className="w-4 h-4 text-zinc-200 shrink-0" />
            <span>
              Focused row: <strong className="text-white">{focusedCatalog.name}</strong> ·{' '}
              {focusedCatalog.type === 'series' ? 'TV Series' : 'Movies'}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            {focusedCatalog.genres && focusedCatalog.genres.length > 0 && (
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                <div className="relative">
                  <select
                    aria-label="Filter catalog genre"
                    value={selectedGenre}
                    onChange={e => setSelectedGenre(e.target.value)}
                    className="appearance-none h-8 pl-3 pr-7 rounded-lg bg-white/5 border border-white/15 text-xs font-semibold text-white focus:outline-none focus:border-white/40 cursor-pointer"
                  >
                    <option value="All" className="bg-zinc-900">All Sub-Genres</option>
                    {focusedCatalog.genres.map(g => (
                      <option key={g} value={g} className="bg-zinc-900">
                        {g}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-stone-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setFocusedCatalog(null);
                setSelectedGenre('All');
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              <span>Show All Rows</span>
            </button>
          </div>
        </div>
      )}

      {/* Landscape Rows Feed */}
      {directoryError ? (
        <div className="p-6 rounded-2xl bg-red-500/10 border border-red-500/30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-red-200 text-xs sm:text-sm">
            <AlertCircle className="w-5 h-5 text-red-400 shrink-0" />
            <span>{directoryError}</span>
          </div>
          <button
            type="button"
            onClick={() => loadDirectory(true)}
            className="px-3.5 py-2 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            Retry
          </button>
        </div>
      ) : directoryLoading && catalogs.length === 0 ? (
        <div className="space-y-6">
          {Array.from({ length: 3 }).map((_, idx) => (
            <MediaRow
              key={idx}
              title="Loading row..."
              items={[]}
              trackingMap={trackingMap}
              isLoading
              onSelect={onSelectMedia}
              onQuickAction={onQuickAction}
              onOpenNuvio={onOpenNuvio}
            />
          ))}
        </div>
      ) : visibleRowCatalogs.length === 0 ? (
        <div className="p-10 rounded-2xl bg-white/[0.02] border border-white/10 text-center text-xs sm:text-sm text-stone-400">
          No landscape rows matched &ldquo;{searchQuery}&rdquo;.
        </div>
      ) : (
        <div className="space-y-2">
          {visibleRowCatalogs.map((cat, idx) => {
            const activeGenre = focusedCatalog?.id === cat.id ? selectedGenre : 'All';
            const key = `${cat.type}:${cat.id}:${activeGenre}`;
            const feed = rowFeeds[key] || {
              items: [],
              hasMore: false,
              loading: true,
              loadingMore: false
            };

            return (
              <MediaRow
                key={`${cat.type}:${cat.id}:${cat.group || ''}:${idx}`}
                title={`${cat.name}${cat.type === 'series' ? ' — Series' : ' — Movies'}`}
                subtitle={`${cat.groupLabel}${activeGenre !== 'All' ? ` · ${activeGenre}` : ''}`}
                items={feed.items}
                trackingMap={trackingMap}
                isLoading={feed.loading && feed.items.length === 0}
                hasMore={feed.hasMore}
                isLoadingMore={feed.loadingMore}
                onSelect={onSelectMedia}
                onQuickAction={onQuickAction}
                onOpenNuvio={onOpenNuvio}
                onLoadMore={() =>
                  fetchCatalogRow(cat, activeGenre, feed.items.length, true, false)
                }
                onSeeMore={() => {
                  navigate(`/see-all/xperience/${cat.type}/${encodeURIComponent(cat.id)}`, {
                    state: {
                      title: `${cat.name} — ${cat.type === 'series' ? 'Series' : 'Movies'}`,
                      subtitle: `${cat.groupLabel}${activeGenre !== 'All' ? ` · ${activeGenre}` : ''}`,
                      items: feed.items,
                      backTo: window.location.pathname
                    }
                  });
                }}
              />
            );
          })}

          {!focusedCatalog && visibleRowLimit < orderedCatalogs.length && (
            <div className="flex justify-center pt-6">
              <button
                type="button"
                onClick={() => setVisibleRowLimit(prev => prev + ROWS_PER_BATCH)}
                className="px-6 py-2.5 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 font-bold text-xs shadow-lg transition-transform active:scale-95 cursor-pointer whitespace-nowrap"
              >
                Load More Landscape Rows ({orderedCatalogs.length - visibleRowLimit} remaining)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
