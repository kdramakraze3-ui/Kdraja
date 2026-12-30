import React, { useState, useMemo, useEffect } from 'react';
import { Bookmark, PlayCircle, Dices, RefreshCw, X, Search } from 'lucide-react';
import { NormalizedMediaStub, TrackingRecord } from '../types/index.js';
import { MediaCard } from '../components/media/MediaCard.js';
import { PosterGlowFrame } from '../components/common/PosterGlowFrame.js';
import { usePosterOrientation } from '../hooks/usePosterUrlPattern.js';
import { getMediaGridClassName } from '../utils/posterPattern.js';

interface WatchlistViewProps {
  watchlistItems: NormalizedMediaStub[];
  trackingMap: Record<string, TrackingRecord>;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite', media: NormalizedMediaStub) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
}

export const WatchlistView: React.FC<WatchlistViewProps> = ({
  watchlistItems,
  trackingMap,
  onSelectMedia,
  onQuickAction,
  onOpenNuvio
}) => {
  const orientation = usePosterOrientation();
  const [formatFilter, setFormatFilter] = useState<'all' | 'movie' | 'tv'>('all');
  const [genreFilter, setGenreFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<'date' | 'rating' | 'title' | 'year'>('date');
  const [rouletteItem, setRouletteItem] = useState<NormalizedMediaStub | null>(null);
  const [isSpinning, setIsSpinning] = useState(false);

  // Close Roulette modal on Escape
  useEffect(() => {
    if (!rouletteItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRouletteItem(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [rouletteItem]);

  // Dynamically derive genres present in the user's watchlist (zero hardcoding)
  const availableGenres = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of watchlistItems) {
      for (const g of item.genres || []) {
        const clean = g.trim();
        if (clean) counts.set(clean, (counts.get(clean) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 12)
      .map(([name]) => name);
  }, [watchlistItems]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return watchlistItems.filter(item => {
      if (formatFilter !== 'all' && item.mediaType !== formatFilter) return false;
      if (genreFilter !== 'All' && !(item.genres || []).includes(genreFilter)) return false;
      if (q && !item.title.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [watchlistItems, formatFilter, genreFilter, searchQuery]);

  const sorted = useMemo(() => {
    return [...filtered].sort((a, b) => {
      if (sortBy === 'rating') return (b.voteAverage || 0) - (a.voteAverage || 0);
      if (sortBy === 'title') return a.title.localeCompare(b.title);
      if (sortBy === 'year') return (b.year || 0) - (a.year || 0);
      const timeA = trackingMap[a.id]?.updatedAt ? new Date(trackingMap[a.id].updatedAt).getTime() : 0;
      const timeB = trackingMap[b.id]?.updatedAt ? new Date(trackingMap[b.id].updatedAt).getTime() : 0;
      return timeB - timeA;
    });
  }, [filtered, sortBy, trackingMap]);

  const stats = useMemo(() => {
    const movies = watchlistItems.filter(i => i.mediaType === 'movie').length;
    const tv = watchlistItems.filter(i => i.mediaType === 'tv').length;
    const rated = watchlistItems.filter(i => typeof i.voteAverage === 'number' && i.voteAverage > 0);
    const avg = rated.length > 0 ? rated.reduce((s, i) => s + i.voteAverage, 0) / rated.length : 0;
    return { movies, tv, avg };
  }, [watchlistItems]);

  // Roulette respects the active filtered pool so users can spin Movies-only or Genre-only!
  const handleSpinRoulette = () => {
    const pool = sorted.length > 0 ? sorted : watchlistItems;
    if (pool.length === 0) return;
    setIsSpinning(true);
    setTimeout(() => {
      let pick = pool[Math.floor(Math.random() * pool.length)];
      if (pool.length > 1 && rouletteItem && pick.id === rouletteItem.id) {
        const others = pool.filter(p => p.id !== rouletteItem.id);
        pick = others[Math.floor(Math.random() * others.length)];
      }
      setRouletteItem(pick);
      setIsSpinning(false);
    }, 450);
  };

  const hasActiveFilter = formatFilter !== 'all' || genreFilter !== 'All' || searchQuery.trim().length > 0;

  return (
    <div className="flex flex-col py-6 px-4 sm:px-8 max-w-7xl mx-auto w-full">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5 border-b border-white/5 pb-5">
        <div>
          <div className="flex items-center gap-2 text-[var(--accent-pineapple)] text-xs font-bold uppercase tracking-wider mb-1 font-mono">
            <Bookmark className="w-4 h-4" />
            <span>Queued Media</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold font-display text-white tracking-tight">
            Your Watchlist
          </h1>
          <div className="flex items-center flex-wrap gap-2 text-xs text-zinc-400 mt-1 tabular-nums">
            <span>{watchlistItems.length} {watchlistItems.length === 1 ? 'title' : 'titles'}</span>
            {watchlistItems.length > 0 && (
              <>
                <span aria-hidden="true" className="text-zinc-600">·</span>
                <span>{stats.movies} movies</span>
                <span aria-hidden="true" className="text-zinc-600">·</span>
                <span>{stats.tv} series</span>
                {stats.avg > 0 && (
                  <>
                    <span aria-hidden="true" className="text-zinc-600">·</span>
                    <span>avg {stats.avg.toFixed(1)}/10</span>
                  </>
                )}
              </>
            )}
          </div>
        </div>

        {/* Toolbar */}
        <div className="flex items-center gap-2.5 self-start sm:self-auto flex-wrap">
          {watchlistItems.length > 0 && (
            <button
              type="button"
              onClick={handleSpinRoulette}
              disabled={isSpinning}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white hover:bg-zinc-200 text-black font-bold text-xs shadow-lg transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
              title={`Pick randomly from ${sorted.length} ${sorted.length === 1 ? 'title' : 'titles'}`}
            >
              <Dices className={`w-4 h-4 ${isSpinning ? 'animate-spin' : ''}`} />
              <span>{isSpinning ? 'Picking...' : 'Pick For Me'}</span>
            </button>
          )}

          {/* Format Tabs */}
          <div className="flex items-center gap-1 p-1 bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-xl">
            {(['all', 'movie', 'tv'] as const).map(tab => (
              <button
                key={tab}
                type="button"
                onClick={() => setFormatFilter(tab)}
                className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors capitalize whitespace-nowrap shrink-0 cursor-pointer ${
                  formatFilter === tab
                    ? 'bg-[var(--accent-pineapple)] text-black font-bold'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {tab === 'all' ? 'All' : tab === 'movie' ? 'Movies' : 'TV Shows'}
              </button>
            ))}
          </div>

          {/* Sort selector */}
          <select
            value={sortBy}
            onChange={e => setSortBy(e.target.value as 'date' | 'rating' | 'title' | 'year')}
            aria-label="Sort Watchlist"
            className="px-3 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-card)] text-xs text-zinc-300 focus:outline-none focus:border-[var(--accent-pineapple)] cursor-pointer"
          >
            <option value="date">Recently Added</option>
            <option value="rating">Highest Rated</option>
            <option value="year">Release Year</option>
            <option value="title">Alphabetical</option>
          </select>
        </div>
      </div>

      {/* Search & Dynamic Genre Filter Bar */}
      {watchlistItems.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
          <div className="relative w-full sm:max-w-xs">
            <Search className="absolute left-3 top-2.5 w-4 h-4 text-zinc-500 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Filter watchlist by title..."
              aria-label="Filter watchlist by title"
              className="w-full pl-9 pr-8 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-card)] text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[var(--accent-pineapple)]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear filter"
                className="absolute right-2.5 top-2.5 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {availableGenres.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {['All', ...availableGenres].map(genre => (
                <button
                  key={genre}
                  type="button"
                  onClick={() => setGenreFilter(genre)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    genreFilter === genre
                      ? 'bg-white text-black font-bold'
                      : 'bg-white/[0.05] text-zinc-400 hover:text-white hover:bg-white/[0.1]'
                  }`}
                >
                  {genre}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Grid */}
      {sorted.length > 0 ? (
        <div className={getMediaGridClassName(orientation)}>
          {sorted.map(item => (
            <MediaCard
              key={item.id}
              media={item}
              tracking={trackingMap[item.id]}
              aspectRatio={orientation === 'landscape' ? 'backdrop' : 'poster'}
              layout="grid"
              onSelect={onSelectMedia}
              onQuickAction={onQuickAction}
              onOpenNuvio={onOpenNuvio}
            />
          ))}
        </div>
      ) : watchlistItems.length > 0 && hasActiveFilter ? (
        <div className="flex flex-col items-center justify-center py-16 text-center text-zinc-400 bg-[var(--bg-surface)]/50 rounded-2xl border border-white/5 p-8">
          <p className="text-sm font-semibold text-white mb-1">No watchlist titles match your filters</p>
          <p className="text-xs text-zinc-500 mb-4">Try clearing your search or genre selection.</p>
          <button
            type="button"
            onClick={() => {
              setFormatFilter('all');
              setGenreFilter('All');
              setSearchQuery('');
            }}
            className="px-4 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center py-20 text-center text-zinc-500 bg-[var(--bg-surface)]/40 rounded-2xl border border-white/5 p-8">
          <Bookmark className="w-12 h-12 text-zinc-700 mb-3 stroke-[1.5]" />
          <h3 className="text-base font-semibold text-zinc-300 mb-1">Your Watchlist is empty</h3>
          <p className="text-xs text-zinc-500 max-w-sm mb-4">
            Click the "+" icon on any movie or TV series card to queue it for later.
          </p>
        </div>
      )}

      {/* Roulette Modal */}
      {rouletteItem && (
        <div
          onClick={() => setRouletteItem(null)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="bg-[var(--bg-surface)] border border-[var(--border-card)] max-w-md w-full rounded-2xl p-6 shadow-2xl flex flex-col gap-4 relative overflow-hidden"
          >
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div className="flex items-center gap-2 text-[var(--accent-pineapple)] text-xs font-bold uppercase tracking-wider">
                <Dices className="w-4 h-4" />
                <span>Watchlist Roulette Pick</span>
              </div>
              <button
                type="button"
                onClick={() => setRouletteItem(null)}
                aria-label="Close roulette modal"
                className="w-8 h-8 rounded-full bg-white/5 flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex gap-4 items-center">
              <PosterGlowFrame
                src={rouletteItem.posterUrl}
                fallbackSrc={rouletteItem.backdropUrl}
                className="w-24 aspect-[2/3] rounded-xl overflow-hidden bg-zinc-900 shrink-0"
              >
                <img
                  src={rouletteItem.posterUrl}
                  alt={rouletteItem.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </PosterGlowFrame>
              <div className="flex flex-col gap-1.5 min-w-0">
                <h3 className="text-lg font-extrabold font-display text-white truncate">
                  {rouletteItem.title}
                </h3>
                <div className="flex items-center gap-2 text-xs font-mono text-zinc-400 tabular-nums">
                  <span>{rouletteItem.mediaType === 'tv' ? 'Series' : 'Movie'}</span>
                  {rouletteItem.year && <span>· {rouletteItem.year}</span>}
                  {rouletteItem.voteAverage > 0 && <span>· {rouletteItem.voteAverage.toFixed(1)}/10</span>}
                </div>
                {rouletteItem.overview && (
                  <p className="text-xs text-zinc-300 line-clamp-3 mt-1 leading-relaxed">
                    {rouletteItem.overview}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-4 border-t border-white/10 mt-2">
              <button
                type="button"
                onClick={handleSpinRoulette}
                disabled={isSpinning}
                className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-bold text-zinc-200 transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Spin Again</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const item = rouletteItem;
                  setRouletteItem(null);
                  onSelectMedia(item);
                }}
                className="px-5 py-2.5 rounded-xl bg-white hover:bg-zinc-200 text-black font-bold text-xs shadow-lg transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <PlayCircle className="w-4 h-4" />
                <span>Watch Now</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
