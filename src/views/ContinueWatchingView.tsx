import React, { useState, useMemo, useEffect } from 'react';
import { PlayCircle, RefreshCw, ArrowLeft } from 'lucide-react';
import { ContinueWatchingItem } from '../types/index.js';
import { ContinueCard } from '../components/media/ContinueCard.js';
import { useRouter } from '../router/index.js';

type ContinueFilterTab = 'all' | 'catchup' | 'resume' | 'movie' | 'tv';
type ContinueSortMode = 'recent' | 'most_behind' | 'almost_done' | 'title';

interface ContinueWatchingViewProps {
  items: ContinueWatchingItem[];
  initialTab?: ContinueFilterTab;
  onResume: (item: ContinueWatchingItem) => void;
  onSelectTitle: (mediaId: string, mediaType: 'movie' | 'tv') => void;
  onAdvanceEpisode?: (item: ContinueWatchingItem, mode?: 'episode' | 'catch_up_latest') => void;
  onQuickFinish: (mediaId: string) => void;
  onRemove?: (mediaId: string) => void;
  onRefresh?: () => Promise<void> | void;
}

function isCatchUpEntry(item: ContinueWatchingItem): boolean {
  if (item.mediaType === 'movie') return false;
  return Boolean(item.isCatchUp) || (Boolean(item.nextEpisode) && (item.progressPercent || 0) >= 90);
}

export const ContinueWatchingView: React.FC<ContinueWatchingViewProps> = ({
  items,
  initialTab = 'all',
  onResume,
  onAdvanceEpisode,
  onQuickFinish,
  onRemove,
  onRefresh
}) => {
  const { navigate } = useRouter();
  const [filterTab, setFilterTab] = useState<ContinueFilterTab>(initialTab);
  const [sortBy, setSortBy] = useState<ContinueSortMode>(initialTab === 'catchup' ? 'most_behind' : 'recent');
  const [isRefreshing, setIsRefreshing] = useState(false);

  useEffect(() => {
    setFilterTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!onRefresh) return;
    let active = true;
    setIsRefreshing(true);
    Promise.resolve(onRefresh())
      .catch(() => {})
      .finally(() => {
        if (active) setIsRefreshing(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleManualRefresh = async () => {
    if (!onRefresh || isRefreshing) return;
    setIsRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setIsRefreshing(false);
    }
  };

  const counts = useMemo(() => {
    let catchup = 0;
    let resume = 0;
    let movie = 0;
    let tv = 0;
    let totalCatchUpEpisodes = 0;

    for (const item of items) {
      if (item.mediaType === 'movie') movie += 1;
      else tv += 1;

      if (isCatchUpEntry(item)) {
        catchup += 1;
        totalCatchUpEpisodes += Math.max(1, item.unwatchedEpisodesCount || 1);
      } else {
        resume += 1;
        if (item.mediaType === 'tv' && (item.unwatchedEpisodesCount || 0) > 0) {
          totalCatchUpEpisodes += item.unwatchedEpisodesCount || 0;
        }
      }
    }

    return {
      all: items.length,
      catchup,
      resume,
      movie,
      tv,
      totalCatchUpEpisodes
    };
  }, [items]);

  const filtered = useMemo(() => {
    const base = items.filter(item => {
      if (filterTab === 'all') return true;
      if (filterTab === 'catchup') return isCatchUpEntry(item);
      if (filterTab === 'resume') return !isCatchUpEntry(item);
      return item.mediaType === filterTab;
    });

    if (sortBy === 'most_behind') {
      return [...base].sort(
        (a, b) =>
          (b.unwatchedEpisodesCount || 0) - (a.unwatchedEpisodesCount || 0) ||
          new Date(b.lastWatchedAt || 0).getTime() - new Date(a.lastWatchedAt || 0).getTime()
      );
    }
    if (sortBy === 'almost_done') {
      return [...base].sort((a, b) => (b.progressPercent || 0) - (a.progressPercent || 0));
    }
    if (sortBy === 'title') {
      return [...base].sort((a, b) => a.title.localeCompare(b.title));
    }
    return base;
  }, [items, filterTab, sortBy]);

  const totalRemainingMin = useMemo(() => {
    return filtered.reduce((acc, item) => {
      if (!isCatchUpEntry(item) && item.totalDurationSeconds && item.playbackSeconds !== undefined) {
        return acc + Math.max(0, Math.ceil((item.totalDurationSeconds - item.playbackSeconds) / 60));
      }
      return acc;
    }, 0);
  }, [filtered]);

  return (
    <div className="flex flex-col py-6 px-4 sm:px-8 max-w-7xl mx-auto w-full pb-24">
      {/* Back + Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6 border-b border-white/[0.08] pb-6">
        <div className="space-y-1.5 min-w-0">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-white transition-colors cursor-pointer mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Home</span>
          </button>

          <h1 className="text-2xl sm:text-3xl font-extrabold font-display text-white tracking-tight [text-wrap:balance]">
            Continue Watching &amp; Catch Up
          </h1>

          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400 tabular-nums">
            <span>
              {filtered.length} {filtered.length === 1 ? 'title' : 'titles'}
            </span>
            {counts.totalCatchUpEpisodes > 0 && (
              <>
                <span aria-hidden="true" className="text-zinc-600">·</span>
                <span className="text-amber-300 font-medium">
                  {counts.totalCatchUpEpisodes}{' '}
                  {counts.totalCatchUpEpisodes === 1 ? 'episode' : 'episodes'} to catch up
                </span>
              </>
            )}
            {totalRemainingMin > 0 && (
              <>
                <span aria-hidden="true" className="text-zinc-600">·</span>
                <span>
                  {totalRemainingMin >= 60
                    ? `${Math.floor(totalRemainingMin / 60)}h ${totalRemainingMin % 60}m remaining`
                    : `${totalRemainingMin}m remaining`}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Filter Tabs, Sort & Refresh */}
        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <div className="flex items-center gap-0.5 p-1 bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-xl overflow-x-auto no-scrollbar max-w-full">
            {(
              [
                { id: 'all', label: `All (${counts.all})` },
                { id: 'catchup', label: `Catch Up (${counts.catchup})` },
                { id: 'resume', label: `In Progress (${counts.resume})` },
                { id: 'tv', label: 'Series' },
                { id: 'movie', label: 'Movies' }
              ] as const
            ).map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterTab(tab.id)}
                className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                  filterTab === tab.id
                    ? 'bg-[var(--accent-pineapple)] text-black font-bold'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <select
            value={sortBy}
            onChange={e => setSortBy(e.target.value as ContinueSortMode)}
            aria-label="Sort Continue Watching"
            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-card)] text-xs text-zinc-200 focus:outline-none focus:border-[var(--accent-pineapple)] cursor-pointer shrink-0"
          >
            <option value="recent">Recently Watched</option>
            <option value="most_behind">Most Episodes Behind</option>
            <option value="almost_done">Almost Finished</option>
            <option value="title">Alphabetical</option>
          </select>

          {onRefresh && (
            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={isRefreshing}
              aria-label="Refresh Catch Up queue"
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-card)] text-xs font-semibold text-zinc-200 hover:text-white transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>Sync</span>
            </button>
          )}
        </div>
      </div>

      {/* Grid of Continue Watching & Catch Up Cards */}
      {filtered.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map(item => (
            <ContinueCard
              key={`${item.mediaId}-${item.currentSeason || 0}-${item.currentEpisode || 0}`}
              item={item}
              layout="grid"
              onResume={onResume}
              onRemove={onRemove}
              onAdvanceEpisode={onAdvanceEpisode}
              onMarkWatched={it => onQuickFinish(it.mediaId)}
            />
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center py-20 text-center text-zinc-500 bg-white/[0.03] rounded-2xl border border-white/[0.08] p-8">
          <PlayCircle className="w-11 h-11 text-zinc-600 mb-3 stroke-[1.5]" />
          <h3 className="text-base font-semibold text-zinc-200 mb-1">
            {filterTab === 'catchup'
              ? 'You are all caught up'
              : filterTab === 'resume'
              ? 'No paused playback sessions'
              : 'Nothing in Continue Watching yet'}
          </h3>
          <p className="text-xs text-zinc-400 max-w-sm mb-5 leading-relaxed">
            {filterTab === 'catchup'
              ? 'Every tracked series has zero unwatched aired episodes right now. Watch an episode or track a show to build your Catch Up queue.'
              : 'Start watching a movie or series episode to pick up right where you left off or catch up on newly aired episodes.'}
          </p>
          <div className="flex items-center gap-2.5">
            {filterTab !== 'all' && items.length > 0 ? (
              <button
                type="button"
                onClick={() => setFilterTab('all')}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-white text-black text-xs font-bold hover:bg-zinc-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                Show All ({items.length})
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigate('/discover')}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-white text-black text-xs font-bold hover:bg-zinc-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                Browse Discover
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
