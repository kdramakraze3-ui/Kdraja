import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  X,
  Film,
  Tv,
  Sparkles,
  Clock,
  Star,
  ArrowRight,
  Loader2,
  CornerDownLeft,
  Layers,
  FolderOpen,
  ChevronRight
} from 'lucide-react';
import { NormalizedMediaStub } from '../../types/index.js';
import { api, withPosterRefreshParam } from '../../services/api.js';
import { usePosterRefreshToken } from '../../hooks/usePosterRefreshToken.js';
import { usePosterUrlPattern } from '../../hooks/usePosterUrlPattern.js';
import { resolvePosterForMedia } from '../../utils/posterPattern.js';
import { useRouter } from '../../router/index.js';
import { EnrichedXperienceGroup } from '../../utils/xperienceDistribution.js';
import { registerAndroidBackHandler } from '../../services/androidNative.js';

interface CommandSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onOpenFullSearch: (query?: string) => void;
}

const RECENT_STORAGE_KEY = 'pineapple_recent_searches_v1';
type QuickFilter = 'all' | 'movie' | 'tv' | 'anime';

function loadRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === 'string').slice(0, 6) : [];
  } catch {
    return [];
  }
}

function saveRecentSearch(term: string): string[] {
  const clean = term.trim();
  if (!clean) return loadRecentSearches();
  const next = [clean, ...loadRecentSearches().filter(s => s.toLowerCase() !== clean.toLowerCase())].slice(0, 6);
  try {
    localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

export const CommandSearchModal: React.FC<CommandSearchModalProps> = ({
  isOpen,
  onClose,
  onSelectMedia,
  onOpenFullSearch
}) => {
  const { navigate } = useRouter();
  const posterRefreshToken = usePosterRefreshToken();
  const { pattern } = usePosterUrlPattern();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<QuickFilter>('all');
  const [results, setResults] = useState<NormalizedMediaStub[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => loadRecentSearches());
  const [xperienceGroups, setXperienceGroups] = useState<EnrichedXperienceGroup[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setRecentSearches(loadRecentSearches());
      setActiveIndex(0);
      if (xperienceGroups.length === 0) {
        api
          .getXperienceGroups(false)
          .then(res => {
            if (Array.isArray(res?.groups)) setXperienceGroups(res.groups);
          })
          .catch(() => {});
      }
      const t = setTimeout(() => inputRef.current?.focus(), 30);
      return () => clearTimeout(t);
    } else {
      setQuery('');
      setResults([]);
    }
  }, [isOpen, xperienceGroups.length]);

  // Debounced live search
  useEffect(() => {
    if (!isOpen) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    const timer = setTimeout(() => {
      api
        .search(trimmed, 1)
        .then(res => {
          if (cancelled) return;
          setResults(res.results || []);
          setActiveIndex(0);
        })
        .catch(() => {
          if (!cancelled) setResults([]);
        })
        .finally(() => {
          if (!cancelled) setIsLoading(false);
        });
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, isOpen]);

  const filteredResults = useMemo(() => {
    if (filter === 'all') return results.slice(0, 12);
    if (filter === 'movie') return results.filter(r => r.mediaType === 'movie').slice(0, 12);
    if (filter === 'tv') return results.filter(r => r.mediaType === 'tv').slice(0, 12);
    return results
      .filter(r => {
        const lang = ((r as NormalizedMediaStub & { originalLanguage?: string }).originalLanguage || '').toLowerCase();
        const genres = (r.genres || []).map(g => g.toLowerCase());
        return lang === 'ja' || genres.includes('anime') || genres.includes('animation');
      })
      .slice(0, 12);
  }, [results, filter]);

  const matchingCatalogs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2 || xperienceGroups.length === 0) return [];
    const hits: Array<{ id: string; kind: 'group' | 'folder'; title: string; subtitle: string; path: string }> = [];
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
        if (f.title.toLowerCase().includes(q)) {
          hits.push({
            id: `folder:${g.id}:${f.id}`,
            kind: 'folder',
            title: f.title,
            subtitle: g.title,
            path: `/group/${encodeURIComponent(g.slug)}/folder/${encodeURIComponent(f.slug)}`
          });
        }
        if (hits.length >= 6) break;
      }
      if (hits.length >= 6) break;
    }
    return hits.slice(0, 6);
  }, [query, xperienceGroups]);

  const handleSelectItem = (item: NormalizedMediaStub) => {
    if (query.trim().length >= 2) {
      setRecentSearches(saveRecentSearch(query.trim()));
    }
    onClose();
    onSelectMedia(item);
  };

  const removeRecent = (term: string) => {
    const next = recentSearches.filter(s => s !== term);
    setRecentSearches(next);
    try {
      localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
    } catch {}
  };

  // Keyboard navigation
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex(prev => (filteredResults.length > 0 ? (prev + 1) % filteredResults.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex(prev =>
          filteredResults.length > 0 ? (prev - 1 + filteredResults.length) % filteredResults.length : 0
        );
      } else if (e.key === 'Enter') {
        if (filteredResults[activeIndex]) {
          e.preventDefault();
          handleSelectItem(filteredResults[activeIndex]);
        } else if (query.trim().length >= 2) {
          e.preventDefault();
          setRecentSearches(saveRecentSearch(query.trim()));
          onClose();
          onOpenFullSearch(query.trim());
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    const unregisterBack = registerAndroidBackHandler(() => {
      onClose();
      return true;
    });
    return () => {
      unregisterBack();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, filteredResults, activeIndex, query, onClose, onOpenFullSearch]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 backdrop-blur-md p-4 pt-[10vh] animate-in fade-in duration-150"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Quick Search"
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-[#0c0d13] border border-white/[0.12] shadow-[0_28px_90px_rgba(0,0,0,0.85)] overflow-hidden flex flex-col max-h-[76vh]"
        onClick={e => e.stopPropagation()}
      >
        {/* Search Input Header */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-amber-200/[0.08]">
          {isLoading ? (
            <Loader2 className="w-5 h-5 text-amber-400 animate-spin shrink-0" />
          ) : (
            <Search className="w-5 h-5 text-amber-400 shrink-0" />
          )}
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search movies, series, anime, K-dramas..."
            className="flex-1 bg-transparent text-[15px] text-[#fafaf5] placeholder-stone-500 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="p-1.5 rounded-lg text-stone-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-2 py-1 rounded-md bg-white/[0.05] text-[11px] font-mono text-stone-400 hover:text-stone-200 transition-colors cursor-pointer"
          >
            ESC
          </button>
        </div>

        {/* Filter Bar */}
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-white/[0.08] bg-[#11131a]">
          <div className="flex items-center gap-1">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'movie', label: 'Movies' },
                { id: 'tv', label: 'Series' },
                { id: 'anime', label: 'Anime' }
              ] as const
            ).map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setFilter(tab.id);
                  setActiveIndex(0);
                }}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filter === tab.id
                    ? 'bg-amber-400 text-zinc-950'
                    : 'text-stone-400 hover:text-[#fafaf5] hover:bg-white/[0.05]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenFullSearch(query.trim() || undefined);
            }}
            className="flex items-center gap-1.5 text-xs font-medium text-amber-300 hover:text-amber-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Full Search</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto no-scrollbar p-2">
          {query.trim().length < 2 ? (
            <div className="p-3 space-y-5">
              {recentSearches.length > 0 && (
                <div>
                  <div className="flex items-center justify-between px-2 mb-2">
                    <span className="text-xs font-semibold text-stone-400">Recent searches</span>
                    <button
                      type="button"
                      onClick={() => {
                        setRecentSearches([]);
                        try {
                          localStorage.removeItem(RECENT_STORAGE_KEY);
                        } catch {}
                      }}
                      className="text-[11px] text-stone-500 hover:text-stone-300 transition-colors cursor-pointer"
                    >
                      Clear all
                    </button>
                  </div>
                  <div className="space-y-1">
                    {recentSearches.map(term => (
                      <div
                        key={term}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl hover:bg-white/[0.05] group transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => setQuery(term)}
                          className="flex-1 flex items-center gap-2.5 text-left text-sm text-stone-200 hover:text-amber-300 transition-colors cursor-pointer"
                        >
                          <Clock className="w-3.5 h-3.5 text-stone-500" />
                          <span className="truncate">{term}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => removeRecent(term)}
                          className="opacity-0 group-hover:opacity-100 p-1 text-stone-500 hover:text-stone-200 transition-all cursor-pointer"
                          aria-label={`Remove ${term}`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <p className="text-xs font-semibold text-stone-400 px-2 mb-2">Quick suggestions</p>
                <div className="flex flex-wrap gap-2 px-2">
                  {['Frieren', 'Breaking Bad', 'Dune', 'Severance', 'Attack on Titan', 'Queen of Tears'].map(sug => (
                    <button
                      key={sug}
                      type="button"
                      onClick={() => setQuery(sug)}
                      className="px-3 py-1.5 rounded-lg bg-[#161924] hover:bg-[#1e2230] border border-white/[0.08] text-xs font-medium text-stone-300 hover:text-amber-200 transition-colors cursor-pointer"
                    >
                      {sug}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : isLoading && filteredResults.length === 0 && matchingCatalogs.length === 0 ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-stone-400">
              <Loader2 className="w-6 h-6 text-amber-400 animate-spin" />
              <span className="text-xs">Searching catalog...</span>
            </div>
          ) : filteredResults.length === 0 && matchingCatalogs.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <p className="text-sm font-semibold text-stone-200">No matches for "{query.trim()}"</p>
              <p className="text-xs text-stone-500">Try a different spelling or switch to All categories.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {matchingCatalogs.length > 0 && (
                <div className="px-2 pt-1 pb-2 border-b border-white/[0.06]">
                  <p className="text-[10px] font-mono uppercase tracking-[0.14em] text-amber-400 font-bold mb-1.5">
                    Hubs &amp; Collections
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {matchingCatalogs.map(dest => (
                      <button
                        key={dest.id}
                        type="button"
                        onClick={() => {
                          onClose();
                          navigate(dest.path);
                        }}
                        className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-white/[0.03] hover:bg-amber-400/[0.1] border border-white/[0.06] hover:border-amber-400/30 text-left transition-colors cursor-pointer"
                      >
                        {dest.kind === 'group' ? (
                          <Layers className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        ) : (
                          <FolderOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-white truncate">{dest.title}</div>
                          <div className="text-[10px] font-mono text-stone-400 truncate">{dest.subtitle}</div>
                        </div>
                        <ChevronRight className="w-3.5 h-3.5 text-stone-500 shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="space-y-1">
              {filteredResults.map((item, idx) => {
                const isActive = idx === activeIndex;
                const thumb = resolvePosterForMedia(pattern, item, {
                  shape: 'portrait',
                  refreshToken: posterRefreshToken,
                  withRefresh: withPosterRefreshParam
                });
                return (
                  <button
                    key={`${item.mediaType}-${item.id}`}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => handleSelectItem(item)}
                    className={`w-full flex items-center gap-3.5 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                      isActive ? 'bg-amber-400/[0.12] border border-amber-400/25' : 'border border-transparent hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="w-10 h-14 rounded-lg overflow-hidden bg-zinc-950 shrink-0 flex items-center justify-center">
                      {thumb ? (
                        <img
                          src={thumb}
                          alt=""
                          referrerPolicy="no-referrer"
                          onError={e => {
                            const fallback = item.nativePosterUrl || item.posterUrl || item.backdropUrl;
                            if (fallback && e.currentTarget.src !== fallback) {
                              e.currentTarget.src = fallback;
                              return;
                            }
                            e.currentTarget.style.display = 'none';
                          }}
                          className="w-full h-full object-cover"
                        />
                      ) : item.mediaType === 'movie' ? (
                        <Film className="w-4 h-4 text-stone-500" />
                      ) : (
                        <Tv className="w-4 h-4 text-stone-500" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className={`text-sm font-semibold truncate ${isActive ? 'text-amber-200' : 'text-[#fafaf5]'}`}>
                          {item.title}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-stone-400 mt-0.5 tabular-nums">
                        <span>{item.mediaType === 'movie' ? 'Movie' : 'Series'}</span>
                        {item.year && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{item.year}</span>
                          </>
                        )}
                        {item.voteAverage > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 text-amber-300 font-medium">
                              <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                              {item.voteAverage.toFixed(1)}
                            </span>
                          </>
                        )}
                        {((item as NormalizedMediaStub & { originalLanguage?: string }).originalLanguage === 'ja' ||
                          (item.genres || []).some(g => g.toLowerCase() === 'anime')) && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-emerald-400">Anime</span>
                          </>
                        )}
                      </div>
                    </div>

                    {isActive && (
                      <div className="hidden sm:flex items-center gap-1 text-[11px] text-amber-300/90 font-mono shrink-0">
                        <CornerDownLeft className="w-3.5 h-3.5" />
                        <span>Open</span>
                      </div>
                    )}
                  </button>
                );
              })}
              </div>
            </div>
          )}
        </div>

        {/* Footer Hints */}
        <div className="px-4 py-2.5 border-t border-white/[0.08] bg-[#11131a] flex items-center justify-between text-[11px] text-stone-500">
          <div className="flex items-center gap-3">
            <span>↑↓ Navigate</span>
            <span>↵ Open</span>
            <span>ESC Close</span>
          </div>
          <span className="inline-flex items-center gap-1 text-stone-400">
            <Sparkles className="w-3 h-3 text-amber-400" />
            Press Ctrl+K anywhere
          </span>
        </div>
      </div>
    </div>
  );
};
