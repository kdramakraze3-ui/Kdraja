import React, { useState, useMemo, useEffect } from 'react';
import {
  History,
  Clock,
  Trash2,
  Plus,
  Search,
  Download
} from 'lucide-react';
import { WatchHistoryEntry } from '../types/index.js';
import { MediaImage } from '../components/common/MediaImage.js';
import { PosterGlowFrame } from '../components/common/PosterGlowFrame.js';

interface WatchHistoryViewProps {
  history: WatchHistoryEntry[];
  onSelectMediaById: (mediaId: string, mediaType: 'movie' | 'tv') => void;
  onDeleteEntry: (id: string) => void;
  onLogManualWatch: (entry: {
    mediaId: string;
    title: string;
    mediaType: 'movie' | 'tv' | 'episode';
    seasonNumber?: number;
    episodeNumber?: number;
    episodeTitle?: string;
    progress?: number;
    durationMinutes?: number;
    posterUrl?: string;
    backdropUrl?: string;
  }) => void;
}

export const WatchHistoryView: React.FC<WatchHistoryViewProps> = ({
  history,
  onSelectMediaById,
  onDeleteEntry,
  onLogManualWatch
}) => {
  const [filterType, setFilterType] = useState<'all' | 'movie' | 'tv'>('all');
  const [filterSource, setFilterSource] = useState<'all' | 'nuvio' | 'local' | 'imported'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'recent' | 'alpha'>('recent');

  // Manual Log Dialog state
  const [isLogModalOpen, setIsLogModalOpen] = useState(false);
  const [manualTitle, setManualTitle] = useState('');
  const [manualType, setManualType] = useState<'movie' | 'tv'>('movie');
  const [manualSeason, setManualSeason] = useState<number | undefined>();
  const [manualEpisode, setManualEpisode] = useState<number | undefined>();
  const [manualEpisodeTitle, setManualEpisodeTitle] = useState('');
  const [manualMinutes, setManualMinutes] = useState<number | undefined>();

  useEffect(() => {
    if (!isLogModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsLogModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isLogModalOpen]);

  // Filter and sort
  const filtered = useMemo(() => {
    return history.filter(entry => {
      if (filterType === 'movie' && entry.mediaType !== 'movie') return false;
      if (filterType === 'tv' && entry.mediaType === 'movie') return false;
      if (filterSource !== 'all' && entry.source !== filterSource) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchTitle = entry.title.toLowerCase().includes(q);
        const matchEpisode = entry.episodeTitle && entry.episodeTitle.toLowerCase().includes(q);
        if (!matchTitle && !matchEpisode) return false;
      }
      return true;
    });
  }, [history, filterType, filterSource, searchQuery]);

  const sorted = useMemo(() => {
    return [...filtered].sort((a, b) => {
      if (sortBy === 'alpha') {
        return a.title.localeCompare(b.title);
      }
      return new Date(b.watchedAt).getTime() - new Date(a.watchedAt).getTime();
    });
  }, [filtered, sortBy]);

  // Chronological date grouping when sorted by Most Recent
  const groupedEntries = useMemo(() => {
    if (sortBy === 'alpha') {
      return [{ label: 'All Entries (A–Z)', entries: sorted }];
    }
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfYesterday = startOfToday - 86400000;
    const startOfWeek = startOfToday - 6 * 86400000;

    const groups = new Map<string, WatchHistoryEntry[]>();
    const addTo = (label: string, entry: WatchHistoryEntry) => {
      const list = groups.get(label) || [];
      list.push(entry);
      groups.set(label, list);
    };

    for (const entry of sorted) {
      const ts = entry.watchedAt ? new Date(entry.watchedAt).getTime() : 0;
      if (!ts || Number.isNaN(ts)) {
        addTo('Earlier', entry);
      } else if (ts >= startOfToday) {
        addTo('Today', entry);
      } else if (ts >= startOfYesterday) {
        addTo('Yesterday', entry);
      } else if (ts >= startOfWeek) {
        addTo('This Week', entry);
      } else {
        addTo('Earlier', entry);
      }
    }
    return Array.from(groups.entries()).map(([label, entries]) => ({ label, entries }));
  }, [sorted, sortBy]);

  const watchStats = useMemo(() => {
    const movies = history.filter(h => h.mediaType === 'movie').length;
    const episodes = history.length - movies;
    const totalMinutes = history.reduce((acc, h) => acc + (h.durationMinutes || 0), 0);
    return { movies, episodes, totalMinutes };
  }, [history]);

  const handleExportHistory = () => {
    if (sorted.length === 0) return;
    const blob = new Blob([JSON.stringify(sorted, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `watch-history-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualTitle.trim()) return;

    const generatedId = `custom-${manualType}-${Date.now()}`;
    onLogManualWatch({
      mediaId: generatedId,
      title: manualTitle.trim(),
      mediaType: manualType === 'tv' && manualSeason ? 'episode' : manualType,
      seasonNumber: manualSeason,
      episodeNumber: manualEpisode,
      episodeTitle: manualEpisodeTitle.trim() || undefined,
      durationMinutes: manualMinutes,
      progress: 100
    });

    setManualTitle('');
    setManualSeason(undefined);
    setManualEpisode(undefined);
    setManualEpisodeTitle('');
    setManualMinutes(undefined);
    setIsLogModalOpen(false);
  };

  const formatDate = (isoString?: string) => {
    if (!isoString) return 'Undated';
    const d = new Date(isoString);
    return d.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  return (
    <div className="flex flex-col py-6 px-4 sm:px-8 max-w-7xl mx-auto w-full">
      {/* Header and Log button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 border-b border-white/5 pb-6">
        <div>
          <div className="flex items-center gap-2 text-[var(--accent-pineapple)] text-xs font-bold uppercase tracking-wider mb-1 font-mono">
            <History className="w-4 h-4" />
            <span>Activity Ledger</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold font-display text-white tracking-tight">
            Watch History
          </h1>
          <div className="flex items-center flex-wrap gap-2 text-xs text-zinc-400 mt-1 tabular-nums">
            <span>{history.length} total</span>
            {history.length > 0 && (
              <>
                <span aria-hidden="true" className="text-zinc-600">·</span>
                <span>{watchStats.movies} movies</span>
                <span aria-hidden="true" className="text-zinc-600">·</span>
                <span>{watchStats.episodes} episodes</span>
                {watchStats.totalMinutes > 0 && (
                  <>
                    <span aria-hidden="true" className="text-zinc-600">·</span>
                    <span>
                      {watchStats.totalMinutes >= 60
                        ? `${Math.floor(watchStats.totalMinutes / 60)}h ${watchStats.totalMinutes % 60}m watched`
                        : `${watchStats.totalMinutes}m watched`}
                    </span>
                  </>
                )}
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          {sorted.length > 0 && (
            <button
              type="button"
              onClick={handleExportHistory}
              className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-200 hover:text-white text-xs font-semibold transition-colors cursor-pointer"
              title="Export filtered watch history as JSON"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsLogModalOpen(true)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs sm:text-sm font-bold transition-colors shadow-md active:scale-95 cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>Log Watch Event</span>
          </button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl bg-[var(--bg-surface)] border border-white/[0.08] mb-6">
        {/* Left: Search input */}
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="absolute left-3 top-2.5 w-4 h-4 text-zinc-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Filter history records..."
            className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-black/40 border border-white/10 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-400"
          />
        </div>

        {/* Right: Type, Source & Sort dropdowns */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Format Filter */}
          <div className="flex items-center gap-1 p-0.5 bg-black/40 border border-white/5 rounded-lg">
            {(['all', 'movie', 'tv'] as const).map(f => (
              <button
                key={f}
                onClick={() => setFilterType(f)}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors capitalize ${
                  filterType === f
                    ? 'bg-amber-400/20 text-amber-300 border border-amber-400/30'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {f === 'all' ? 'All' : f === 'movie' ? 'Movies' : 'Episodes'}
              </button>
            ))}
          </div>

          {/* Source Filter */}
          <select
            value={filterSource}
            onChange={e => setFilterSource(e.target.value as any)}
            className="px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/10 text-xs text-zinc-300 focus:outline-none focus:border-amber-400 cursor-pointer"
          >
            <option value="all">All Sources</option>
            <option value="nuvio">Nuvio Streaming</option>
            <option value="local">Local Tracker</option>
            <option value="imported">Imported</option>
          </select>

          {/* Sort order */}
          <select
            value={sortBy}
            onChange={e => setSortBy(e.target.value as any)}
            className="px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/10 text-xs text-zinc-300 focus:outline-none focus:border-amber-400 cursor-pointer"
          >
            <option value="recent">Most Recent</option>
            <option value="alpha">Alphabetical</option>
          </select>
        </div>
      </div>

      {/* History Items Grouped Timeline List */}
      {sorted.length > 0 ? (
        <div className="flex flex-col gap-6">
          {groupedEntries.map(group => (
            <div key={group.label} className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400 font-mono">
                  {group.label}
                </h2>
                <span className="text-[11px] font-mono text-zinc-500 tabular-nums">
                  {group.entries.length}
                </span>
              </div>
              {group.entries.map(entry => {
                const isMovie = entry.mediaType === 'movie';
                const episodeCode =
                  entry.seasonNumber !== undefined && entry.episodeNumber !== undefined
                    ? `S${String(entry.seasonNumber).padStart(2, '0')}E${String(entry.episodeNumber).padStart(2, '0')}`
                    : undefined;

                return (
                  <div
                    key={entry.id}
                    className="group flex items-center justify-between p-3.5 rounded-xl bg-[var(--bg-surface)] border border-white/5 hover:border-[var(--accent-pineapple)]/30 transition-colors"
                  >
                    {/* Left thumbnail & title info */}
                    <div
                      onClick={() => onSelectMediaById(entry.mediaId, isMovie ? 'movie' : 'tv')}
                      className="flex items-center gap-3.5 cursor-pointer flex-1 min-w-0"
                    >
                      {/* Thumbnail */}
                      <PosterGlowFrame
                        src={entry.stillUrl || entry.backdropUrl || entry.posterUrl}
                        fallbackSrc={entry.posterUrl}
                        className="w-14 sm:w-16 aspect-[16/10] rounded-lg overflow-hidden bg-zinc-900 shrink-0"
                      >
                        <MediaImage
                          src={entry.stillUrl || entry.backdropUrl || entry.posterUrl}
                          alt={entry.title}
                          aspectRatio="still"
                          mediaType={entry.mediaType}
                          title={entry.title}
                        />
                      </PosterGlowFrame>

                      {/* Title & Metadata */}
                      <div className="flex flex-col min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs sm:text-sm font-bold text-white group-hover:text-[var(--accent-pineapple)] transition-colors truncate">
                            {entry.title}
                          </span>
                          {episodeCode && (
                            <span className="text-[11px] font-mono font-bold text-[var(--accent-pineapple)] shrink-0">
                              {episodeCode}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 text-[11px] text-zinc-400 mt-0.5 truncate">
                          {entry.episodeTitle && (
                            <>
                              <span className="text-zinc-300 truncate max-w-xs">{entry.episodeTitle}</span>
                              <span aria-hidden="true" className="text-zinc-600">·</span>
                            </>
                          )}
                          <span className="flex items-center gap-1 font-mono tabular-nums text-zinc-400">
                            <Clock className="w-3 h-3 text-zinc-500" />
                            {formatDate(entry.watchedAt)}
                          </span>
                          {entry.durationMinutes && (
                            <>
                              <span aria-hidden="true" className="text-zinc-600">·</span>
                              <span>{entry.durationMinutes} min</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Right: Source label & Delete */}
                    <div className="flex items-center gap-3 shrink-0 ml-3">
                      <span className="text-[10px] font-semibold uppercase tracking-wider font-mono text-zinc-400">
                        {entry.source}
                      </span>

                      <button
                        type="button"
                        onClick={() => onDeleteEntry(entry.id)}
                        title="Remove from history"
                        aria-label={`Remove ${entry.title} from watch history`}
                        className="p-2 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center py-20 text-center text-zinc-500">
          <History className="w-12 h-12 text-zinc-700 mb-3 stroke-[1.5]" />
          <h3 className="text-base font-semibold text-zinc-300 mb-1">No watch history found</h3>
          <p className="text-xs text-zinc-500 max-w-sm mb-4">
            Connect your Nuvio account in Connections or log a title manually above.
          </p>
        </div>
      )}

      {/* Manual Watch Log Modal */}
      {isLogModalOpen && (
        <div
          onClick={() => setIsLogModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-md p-6 rounded-2xl bg-[var(--bg-surface-elevated)] border border-white/10 shadow-2xl flex flex-col gap-4 text-left"
          >
            <h2 className="text-lg font-bold font-display text-white">Log Title to Watch History</h2>

            <form onSubmit={handleManualSubmit} className="flex flex-col gap-3.5">
              {/* Media Type Toggle */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setManualType('movie')}
                  className={`flex-1 py-1.5 text-xs font-semibold rounded-lg border transition-all ${
                    manualType === 'movie'
                      ? 'bg-amber-400 text-black border-amber-400 font-bold'
                      : 'bg-black/40 text-zinc-400 border-white/10'
                  }`}
                >
                  Movie
                </button>
                <button
                  type="button"
                  onClick={() => setManualType('tv')}
                  className={`flex-1 py-1.5 text-xs font-semibold rounded-lg border transition-all ${
                    manualType === 'tv'
                      ? 'bg-amber-400 text-black border-amber-400 font-bold'
                      : 'bg-black/40 text-zinc-400 border-white/10'
                  }`}
                >
                  TV Episode
                </button>
              </div>

              {/* Title */}
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-zinc-400">Title</label>
                <input
                  type="text"
                  required
                  value={manualTitle}
                  onChange={e => setManualTitle(e.target.value)}
                  placeholder="e.g. Dune: Part Two or Arcane"
                  className="w-full px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              {/* TV Specific Fields */}
              {manualType === 'tv' && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-semibold text-zinc-400">Season #</label>
                    <input
                      type="number"
                      min="1"
                      value={manualSeason || ''}
                      onChange={e => setManualSeason(parseInt(e.target.value, 10) || undefined)}
                      placeholder="1"
                      className="w-full px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-semibold text-zinc-400">Episode #</label>
                    <input
                      type="number"
                      min="1"
                      value={manualEpisode || ''}
                      onChange={e => setManualEpisode(parseInt(e.target.value, 10) || undefined)}
                      placeholder="1"
                      className="w-full px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </div>
              )}

              {/* Episode Title optional */}
              {manualType === 'tv' && (
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-zinc-400">Episode Title (Optional)</label>
                  <input
                    type="text"
                    value={manualEpisodeTitle}
                    onChange={e => setManualEpisodeTitle(e.target.value)}
                    placeholder="e.g. Chapter One"
                    className="w-full px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </div>
              )}

              {/* Duration in Minutes */}
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-zinc-400">Duration in Minutes</label>
                <input
                  type="number"
                  min="1"
                  value={manualMinutes || ''}
                  onChange={e => setManualMinutes(parseInt(e.target.value, 10) || undefined)}
                  placeholder="e.g. 120"
                  className="w-full px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              {/* Submit Buttons */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/5">
                <button
                  type="button"
                  onClick={() => setIsLogModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-zinc-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg text-xs font-bold bg-amber-400 text-black hover:bg-amber-300 shadow-md"
                >
                  Save Record
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
