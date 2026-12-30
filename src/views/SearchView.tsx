import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Search as SearchIcon, X, Clock, AlertCircle, Flame, Trash2, RefreshCw, Layers, FolderOpen, ChevronRight } from 'lucide-react';
import { NormalizedMediaStub, TrackingRecord } from '../types/index.js';
import { api } from '../services/api.js';
import { MediaCard } from '../components/media/MediaCard.js';
import { useRouter } from '../router/index.js';
import { usePosterOrientation } from '../hooks/usePosterUrlPattern.js';
import { getMediaGridClassName } from '../utils/posterPattern.js';
import { EnrichedXperienceGroup } from '../utils/xperienceDistribution.js';

interface SearchViewProps {
  trackingMap: Record<string, TrackingRecord>;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite', media: NormalizedMediaStub) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
}

const SEARCH_HISTORY_KEY = 'pineapple_recent_searches_v1';

function loadSearchHistory(): string[] {
  try {
    const raw = localStorage.getItem(SEARCH_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 10);
    }
  } catch {}
  return [];
}

function saveSearchHistory(terms: string[]) {
  try {
    localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(terms.slice(0, 10)));
  } catch {}
}

export const SearchView: React.FC<SearchViewProps> = ({
  trackingMap,
  onSelectMedia,
  onQuickAction,
  onOpenNuvio
}) => {
  const { query: urlQuery, navigate } = useRouter();
  const orientation = usePosterOrientation();
  const [query, setQuery] = useState(urlQuery.q || '');
  const [results, setResults] = useState<NormalizedMediaStub[]>([]);
  const [totalResults, setTotalResults] = useState(0);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const [activeFilter, setActiveFilter] = useState<'all' | 'movie' | 'tv'>('all');
  const [sortBy, setSortBy] = useState<'relevance' | 'rating' | 'newest'>('relevance');
  const [searchHistory, setSearchHistory] = useState<string[]>(loadSearchHistory);
  const [trendingItems, setTrendingItems] = useState<NormalizedMediaStub[]>([]);
  const [isLoadingTrending, setIsLoadingTrending] = useState(false);
  const [xperienceGroups, setXperienceGroups] = useState<EnrichedXperienceGroup[]>([]);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sync URL query param if navigated externally
  useEffect(() => {
    if (urlQuery.q && urlQuery.q !== query) {
      setQuery(urlQuery.q);
    }
  }, [urlQuery.q]);

  // Keyboard shortcuts: '/' focuses search, 'Escape' clears when focused
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping = target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
      if (e.key === '/' && !isTyping) {
        e.preventDefault();
        inputRef.current?.focus();
      } else if (e.key === 'Escape' && document.activeElement === inputRef.current && query) {
        setQuery('');
        setResults([]);
        setTotalResults(0);
        setSearchError(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [query]);

  // Load Trending Now & Xperience Groups index once
  useEffect(() => {
    let active = true;
    setIsLoadingTrending(true);
    api
      .getTrending('all', 'day', 1)
      .then(items => {
        if (active && Array.isArray(items)) {
          setTrendingItems(items.slice(0, 12));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setIsLoadingTrending(false);
      });
    api
      .getXperienceGroups(false)
      .then(res => {
        if (active && Array.isArray(res?.groups)) {
          setXperienceGroups(res.groups);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Debounced Search Effect
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setTotalResults(0);
      setPage(1);
      setSearchError(null);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setSearchError(null);
    setPage(1);
    if (debounceTimer.current) clearTimeout(debounceTimer.current);

    debounceTimer.current = setTimeout(async () => {
      try {
        const res = await api.search(trimmed, 1);
        if (cancelled) return;
        const incoming = Array.isArray(res?.results) ? res.results : [];
        setResults(incoming);
        setTotalResults(typeof res?.totalResults === 'number' ? res.totalResults : incoming.length);
        if (incoming.length > 0 && trimmed.length >= 2) {
          setSearchHistory(prev => {
            const next = [trimmed, ...prev.filter(s => s.toLowerCase() !== trimmed.toLowerCase())].slice(0, 10);
            saveSearchHistory(next);
            return next;
          });
        }
      } catch (err) {
        if (!cancelled) {
          console.error('[Search] Query error:', err);
          setSearchError('Could not load search results. Check your connection and try again.');
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }, 280);

    return () => {
      cancelled = true;
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
    };
  }, [query, retryTick]);

  const handleLoadMore = async () => {
    const trimmed = query.trim();
    if (!trimmed || isLoadingMore) return;
    const nextPage = page + 1;
    setIsLoadingMore(true);
    try {
      const res = await api.search(trimmed, nextPage);
      const more = Array.isArray(res?.results) ? res.results : [];
      setResults(prev => {
        const seen = new Set(prev.map(i => i.id));
        const unique = more.filter(i => !seen.has(i.id));
        return [...prev, ...unique];
      });
      setPage(nextPage);
    } catch (err) {
      console.error('[Search] Load more error:', err);
    } finally {
      setIsLoadingMore(false);
    }
  };

  const removeHistoryTerm = (term: string) => {
    setSearchHistory(prev => {
      const next = prev.filter(s => s !== term);
      saveSearchHistory(next);
      return next;
    });
  };

  const clearHistory = () => {
    setSearchHistory([]);
    saveSearchHistory([]);
  };

  const filteredResults = useMemo(() => {
    const byType = results.filter(item => {
      if (activeFilter === 'all') return true;
      return item.mediaType === activeFilter;
    });
    if (sortBy === 'rating') {
      return [...byType].sort((a, b) => (b.voteAverage || 0) - (a.voteAverage || 0));
    }
    if (sortBy === 'newest') {
      return [...byType].sort((a, b) => (b.year || 0) - (a.year || 0));
    }
    return byType;
  }, [results, activeFilter, sortBy]);

  const movieCount = useMemo(() => results.filter(i => i.mediaType === 'movie').length, [results]);
  const tvCount = useMemo(() => results.filter(i => i.mediaType === 'tv').length, [results]);
  const hasMore = results.length > 0 && results.length < totalResults;

  const matchingCatalogDestinations = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2 || xperienceGroups.length === 0) return [];
    const hits: Array<{
      id: string;
      kind: 'group' | 'folder';
      title: string;
      subtitle: string;
      path: string;
    }> = [];
    for (const g of xperienceGroups) {
      if (g.title.toLowerCase().includes(q)) {
        hits.push({
          id: `group:${g.id}`,
          kind: 'group',
          title: g.title,
          subtitle: `Hub · ${g.folderCount} folders`,
          path: `/group/${encodeURIComponent(g.slug)}`
        });
      }
      for (const f of g.folders) {
        if (
          f.title.toLowerCase().includes(q) ||
          f.sources.some(s => s.displayName.toLowerCase().includes(q))
        ) {
          hits.push({
            id: `folder:${g.id}:${f.id}`,
            kind: 'folder',
            title: f.title,
            subtitle: `${g.title} · ${f.sources.length} sources`,
            path: `/group/${encodeURIComponent(g.slug)}/folder/${encodeURIComponent(f.slug)}`
          });
        }
        if (hits.length >= 12) break;
      }
      if (hits.length >= 12) break;
    }
    return hits.slice(0, 12);
  }, [query, xperienceGroups]);

  return (
    <div className="flex flex-col py-6 px-4 sm:px-8 max-w-7xl mx-auto w-full">
      {/* Search Input Bar */}
      <div className="relative w-full max-w-3xl mx-auto mb-8">
        <div className="relative flex items-center">
          <SearchIcon className="absolute left-4 w-5 h-5 text-zinc-400 pointer-events-none" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search movies, TV shows, or franchises..."
            aria-label="Search movies and TV shows"
            className="w-full pl-12 pr-20 py-3.5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-card)] text-white text-sm sm:text-base placeholder-zinc-500 focus:outline-none focus:border-[var(--accent-pineapple)] shadow-xl transition-colors"
            autoFocus
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setResults([]);
                setTotalResults(0);
                setSearchError(null);
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="absolute right-3 text-zinc-400 hover:text-white p-2 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            <span className="hidden sm:inline-block absolute right-4 text-[11px] font-mono text-zinc-500 pointer-events-none">
              Press /
            </span>
          )}
        </div>

        {/* Persisted Recent Searches */}
        {!query && searchHistory.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 mt-3 px-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-zinc-500 flex items-center gap-1">
                <Clock className="w-3 h-3" /> Recent
              </span>
              {searchHistory.map(term => (
                <div
                  key={term}
                  className="inline-flex items-center rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs text-zinc-300 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => setQuery(term)}
                    className="pl-2.5 pr-1.5 py-1 hover:text-white cursor-pointer whitespace-nowrap"
                  >
                    {term}
                  </button>
                  <button
                    type="button"
                    onClick={() => removeHistoryTerm(term)}
                    aria-label={`Remove ${term} from recent searches`}
                    className="pr-2 pl-0.5 py-1 text-zinc-500 hover:text-white cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={clearHistory}
              className="inline-flex items-center gap-1 text-[11px] text-zinc-500 hover:text-zinc-200 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>Clear</span>
            </button>
          </div>
        )}
      </div>

      {/* Filter & Sort Controls when query is present */}
      {query && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/5 pb-4 mb-6">
          <div className="flex items-center gap-2 text-xs text-zinc-400 min-w-0">
            <span>Results for</span>
            <span className="text-sm font-bold text-white font-display truncate">"{query}"</span>
            <span aria-hidden="true" className="text-zinc-600">·</span>
            <span className="font-mono text-[var(--accent-pineapple)] tabular-nums shrink-0">
              {filteredResults.length}{totalResults > results.length ? ` of ${totalResults}` : ''}
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1 p-1 bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-xl">
              {(['all', 'movie', 'tv'] as const).map(f => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setActiveFilter(f)}
                  className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                    activeFilter === f
                      ? 'bg-[var(--accent-pineapple)] text-black font-bold'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {f === 'all'
                    ? `All (${results.length})`
                    : f === 'movie'
                    ? `Movies (${movieCount})`
                    : `TV (${tvCount})`}
                </button>
              ))}
            </div>

            <select
              value={sortBy}
              onChange={e => setSortBy(e.target.value as 'relevance' | 'rating' | 'newest')}
              aria-label="Sort search results"
              className="px-3 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-card)] text-xs text-zinc-300 focus:outline-none focus:border-[var(--accent-pineapple)] cursor-pointer"
            >
              <option value="relevance">Best Match</option>
              <option value="rating">Highest Rated</option>
              <option value="newest">Newest First</option>
            </select>
          </div>
        </div>
      )}

      {/* Matching Xperience Hubs & Folders */}
      {matchingCatalogDestinations.length > 0 && (
        <section className="mb-6">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-[11px] font-mono uppercase tracking-[0.16em] text-amber-400 font-bold">
              Matching Hubs &amp; Collections ({matchingCatalogDestinations.length})
            </span>
          </div>
          <div className="flex items-stretch gap-2.5 overflow-x-auto no-scrollbar pb-1">
            {matchingCatalogDestinations.map(dest => (
              <button
                key={dest.id}
                type="button"
                onClick={() => navigate(dest.path)}
                className="flex-none min-w-[200px] max-w-[260px] flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-elevated)] border border-white/10 hover:border-amber-400/40 text-left transition-colors cursor-pointer"
              >
                <div className="w-8 h-8 rounded-lg bg-amber-400/10 border border-amber-400/25 flex items-center justify-center text-amber-400 shrink-0">
                  {dest.kind === 'group' ? (
                    <Layers className="w-4 h-4" />
                  ) : (
                    <FolderOpen className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-white truncate">{dest.title}</div>
                  <div className="text-[10px] font-mono text-zinc-400 truncate">{dest.subtitle}</div>
                </div>
                <ChevronRight className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Results Grid / Loading / Error / Trending Discovery */}
      {isLoading ? (
        <div className={getMediaGridClassName(orientation)}>
          {Array.from({ length: 12 }).map((_, i) => (
            <div
              key={i}
              className={`${
                orientation === 'landscape' ? 'aspect-video' : 'aspect-[2/3]'
              } rounded-xl bg-white/[0.04] border border-white/5 animate-pulse`}
            />
          ))}
        </div>
      ) : query && searchError ? (
        <div className="flex flex-col items-center justify-center py-16 text-center max-w-md mx-auto">
          <AlertCircle className="w-10 h-10 text-zinc-500 mb-3" />
          <h3 className="text-lg font-bold text-white mb-1">Search unavailable</h3>
          <p className="text-xs text-zinc-400 mb-4">{searchError}</p>
          <button
            type="button"
            onClick={() => setRetryTick(t => t + 1)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-bold cursor-pointer transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      ) : query && filteredResults.length > 0 ? (
        <>
          <div className={getMediaGridClassName(orientation)}>
            {filteredResults.map(media => (
              <MediaCard
                key={media.id}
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
          {hasMore && (
            <div className="flex justify-center mt-8">
              <button
                type="button"
                onClick={() => void handleLoadMore()}
                disabled={isLoadingMore}
                className="px-5 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-50"
              >
                {isLoadingMore ? 'Loading more...' : 'Load More Results'}
              </button>
            </div>
          )}
        </>
      ) : query && !isLoading ? (
        <div className="flex flex-col items-center justify-center py-16 text-center max-w-md mx-auto">
          <AlertCircle className="w-10 h-10 text-zinc-500 mb-3" />
          <h3 className="text-lg font-bold text-white mb-1">No matching titles found</h3>
          <p className="text-xs text-zinc-400 mb-4">
            Try checking for typos or searching for alternative series or film titles.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setActiveFilter('all');
            }}
            className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-zinc-200 cursor-pointer"
          >
            Clear Search
          </button>
        </div>
      ) : trendingItems.length > 0 ? (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between border-b border-white/5 pb-3">
            <div className="flex items-center gap-2">
              <Flame className="w-4 h-4 text-[var(--accent-pineapple)]" />
              <h2 className="text-base font-bold font-display text-white">Trending Today</h2>
            </div>
            <span className="text-xs text-zinc-500 tabular-nums">{trendingItems.length} titles</span>
          </div>
          <div className={getMediaGridClassName(orientation)}>
            {trendingItems.map(media => (
              <MediaCard
                key={media.id}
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
        </div>
      ) : isLoadingTrending ? (
        <div className={getMediaGridClassName(orientation)}>
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className={`${
                orientation === 'landscape' ? 'aspect-video' : 'aspect-[2/3]'
              } rounded-xl bg-white/[0.04] border border-white/5 animate-pulse`}
            />
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center py-20 text-center text-zinc-500">
          <SearchIcon className="w-12 h-12 text-zinc-700 mb-3 stroke-[1.5]" />
          <h3 className="text-base font-semibold text-zinc-400 mb-1">Search Movies &amp; Series</h3>
          <p className="text-xs text-zinc-500 max-w-sm">
            Start typing above to find movies, shows, and franchises across the catalog.
          </p>
        </div>
      )}
    </div>
  );
};
