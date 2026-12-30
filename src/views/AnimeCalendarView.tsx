import React, { useState, useEffect, useMemo } from 'react';
import {
  Calendar,
  Clock,
  Sparkles,
  RefreshCw,
  Search,
  Star,
  Check,
  Plus,
  Bookmark,
  ExternalLink,
  Smartphone,
  Play,
  Film,
  Info,
  ChevronRight,
  Flame,
  CheckCircle2
} from 'lucide-react';
import {
  AnimeScheduleEntry,
  AnimeCalendarData,
  NormalizedMediaStub,
  TrackingRecord,
  WatchStatus
} from '../types/index.js';
import { api } from '../services/api.js';
import { MediaImage } from '../components/common/MediaImage.js';
import { PosterGlowFrame } from '../components/common/PosterGlowFrame.js';

interface AnimeCalendarViewProps {
  trackingMap: Record<string, TrackingRecord>;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (
    action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite',
    media: NormalizedMediaStub
  ) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
}

type CalendarFilter = 'today' | 'this_week' | 'upcoming' | 'recently_aired';

function formatCountdown(targetSeconds: number, nowSeconds: number): string {
  const diff = targetSeconds - nowSeconds;
  if (diff <= 0) {
    const elapsed = Math.abs(diff);
    if (elapsed < 3600) {
      const mins = Math.max(1, Math.floor(elapsed / 60));
      return `Aired ${mins}m ago`;
    }
    if (elapsed < 86400) {
      const hours = Math.floor(elapsed / 3600);
      return `Aired ${hours}h ago`;
    }
    const days = Math.floor(elapsed / 86400);
    return `Aired ${days}d ago`;
  }

  const days = Math.floor(diff / 86400);
  const hours = Math.floor((diff % 86400) / 3600);
  const minutes = Math.floor((diff % 3600) / 60);

  if (days > 0) {
    return `In ${days}d ${hours}h`;
  }
  if (hours > 0) {
    return `In ${hours}h ${minutes}m`;
  }
  return `In ${minutes}m`;
}

export const AnimeCalendarView: React.FC<AnimeCalendarViewProps> = ({
  trackingMap,
  onSelectMedia,
  onQuickAction,
  onOpenNuvio
}) => {
  const [calendarData, setCalendarData] = useState<AnimeCalendarData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<CalendarFilter>('today');
  const [searchQuery, setSearchQuery] = useState('');
  const [nowSeconds, setNowSeconds] = useState(Math.floor(Date.now() / 1000));

  // Ticking clock every 30 seconds for live countdowns
  useEffect(() => {
    const interval = setInterval(() => {
      setNowSeconds(Math.floor(Date.now() / 1000));
    }, 30000);
    return () => clearInterval(interval);
  }, []);

  const loadCalendar = async (forceRefresh: boolean = false) => {
    if (forceRefresh) setIsRefreshing(true);
    else setIsLoading(true);
    setLoadError(null);

    try {
      const data = await api.getAnimeCalendar(forceRefresh);
      setCalendarData(data);
    } catch (err: any) {
      console.error('[AnimeCalendarView] Load error:', err);
      setLoadError(err?.message || 'Failed to load anime broadcast schedule.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    loadCalendar(false);
  }, []);

  // Filter items based on active tab and search query
  const displayedItems: AnimeScheduleEntry[] = useMemo(() => {
    if (!calendarData) return [];
    let items: AnimeScheduleEntry[] = [];

    if (activeFilter === 'today') {
      items = calendarData.today;
    } else if (activeFilter === 'this_week') {
      items = calendarData.thisWeek;
    } else if (activeFilter === 'upcoming') {
      items = calendarData.upcoming;
    } else if (activeFilter === 'recently_aired') {
      items = calendarData.recentlyAired;
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      items = items.filter(
        item =>
          item.title.toLowerCase().includes(q) ||
          item.romajiTitle.toLowerCase().includes(q) ||
          (item.genres && item.genres.some(g => g.toLowerCase().includes(q)))
      );
    }

    return items;
  }, [calendarData, activeFilter, searchQuery]);

  // Convert AnimeScheduleEntry to NormalizedMediaStub for seamless modal & tracking integration
  const toMediaStub = (item: AnimeScheduleEntry): NormalizedMediaStub => {
    return {
      id: item.id,
      title: item.title,
      mediaType: 'tv',
      posterUrl: item.coverImage,
      backdropUrl: item.bannerImage || item.coverImage,
      voteAverage: item.averageScore || 8.2,
      genres: item.genres,
      overview: `Confirmed Episode ${item.episodeNumber} broadcast airing on ${item.airingDateFormatted}. Source: TVmaze Live Schedule.`,
      year: new Date(item.airingAt * 1000).getFullYear()
    };
  };

  return (
    <div className="flex flex-col min-h-screen px-4 sm:px-8 py-8 space-y-6">
      {/* Top Banner Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1.5 flex-wrap">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-400 text-black">
              Anime Calendar
            </span>
            <span className="text-xs text-zinc-400 font-mono">
              TVmaze Live Broadcast &amp; Episode Schedule
            </span>
            {calendarData?.cached && (
              <span className="text-[10px] px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-zinc-400 font-mono">
                Cached {calendarData.lastUpdated ? new Date(calendarData.lastUpdated).toLocaleTimeString() : ''}
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold font-display text-white tracking-tight">
            Anime Episode Release Calendar
          </h1>
          <p className="text-sm text-zinc-400 mt-1 max-w-2xl">
            Live, verified broadcast schedules for currently airing anime simulcasts in Japan and worldwide.
          </p>
        </div>

        {/* Search & Refresh Actions */}
        <div className="flex items-center gap-2.5">
          <div className="relative w-full md:w-64">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search anime releases..."
              className="w-full pl-9 pr-4 py-2 bg-black/40 border border-white/10 rounded-xl text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-amber-400"
            />
          </div>

          <button
            onClick={() => loadCalendar(true)}
            disabled={isRefreshing}
            className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-300 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer shrink-0 disabled:opacity-50"
            title="Refresh anime schedule from TVmaze"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-amber-400' : ''}`} />
            <span className="hidden sm:inline">{isRefreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* Practical Filter Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-white/10 pb-4 overflow-x-auto no-scrollbar">
        <button
          onClick={() => setActiveFilter('today')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 cursor-pointer ${
            activeFilter === 'today'
              ? 'bg-amber-400 text-black shadow-lg shadow-amber-950/40'
              : 'bg-white/5 text-zinc-400 hover:text-white hover:bg-white/10 border border-white/5'
          }`}
        >
          <span>Releasing Today</span>
          <span
            className={`px-1.5 py-0.2 rounded-md text-[10px] font-mono ${
              activeFilter === 'today' ? 'bg-black/20 text-black font-extrabold' : 'bg-black/40 text-zinc-400'
            }`}
          >
            {calendarData?.today?.length || 0}
          </span>
        </button>

        <button
          onClick={() => setActiveFilter('this_week')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 cursor-pointer ${
            activeFilter === 'this_week'
              ? 'bg-amber-400 text-black shadow-lg shadow-amber-950/40'
              : 'bg-white/5 text-zinc-400 hover:text-white hover:bg-white/10 border border-white/5'
          }`}
        >
          <span>This Week</span>
          <span
            className={`px-1.5 py-0.2 rounded-md text-[10px] font-mono ${
              activeFilter === 'this_week' ? 'bg-black/20 text-black font-extrabold' : 'bg-black/40 text-zinc-400'
            }`}
          >
            {calendarData?.thisWeek?.length || 0}
          </span>
        </button>

        <button
          onClick={() => setActiveFilter('upcoming')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 cursor-pointer ${
            activeFilter === 'upcoming'
              ? 'bg-amber-400 text-black shadow-lg shadow-amber-950/40'
              : 'bg-white/5 text-zinc-400 hover:text-white hover:bg-white/10 border border-white/5'
          }`}
        >
          <span>All Upcoming (Next 14d)</span>
          <span
            className={`px-1.5 py-0.2 rounded-md text-[10px] font-mono ${
              activeFilter === 'upcoming' ? 'bg-black/20 text-black font-extrabold' : 'bg-black/40 text-zinc-400'
            }`}
          >
            {calendarData?.upcoming?.length || 0}
          </span>
        </button>

        <button
          onClick={() => setActiveFilter('recently_aired')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 cursor-pointer ${
            activeFilter === 'recently_aired'
              ? 'bg-amber-400 text-black shadow-lg shadow-amber-950/40'
              : 'bg-white/5 text-zinc-400 hover:text-white hover:bg-white/10 border border-white/5'
          }`}
        >
          <span>Recently Aired (Past 7d)</span>
          <span
            className={`px-1.5 py-0.2 rounded-md text-[10px] font-mono ${
              activeFilter === 'recently_aired' ? 'bg-black/20 text-black font-extrabold' : 'bg-black/40 text-zinc-400'
            }`}
          >
            {calendarData?.recentlyAired?.length || 0}
          </span>
        </button>
      </div>

      {/* Main Grid View of Anime Airing Episodes */}
      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="h-72 rounded-2xl bg-zinc-900/50 border border-white/5 animate-pulse"
            />
          ))}
        </div>
      ) : displayedItems.length === 0 ? (
        <div className="p-12 text-center rounded-2xl bg-[#131510] border border-white/5 flex flex-col items-center justify-center space-y-3">
          <Calendar className="w-10 h-10 text-zinc-600" />
          <h3 className="text-base font-bold text-white font-display">
            {loadError ? 'Failed to Load Anime Schedule' : 'No Releases Scheduled'}
          </h3>
          <p className="text-xs text-zinc-400 max-w-md">
            {loadError
              ? loadError
              : searchQuery
              ? `No anime releases found matching "${searchQuery}".`
              : `No broadcast episodes scheduled for this filter window.`}
          </p>
          <button
            type="button"
            onClick={() => void loadCalendar(true)}
            className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {displayedItems.map(item => {
            const stub = toMediaStub(item);
            const tracking = trackingMap[stub.id];
            const isWatched = tracking?.status === 'watched';
            const isWatchlisted = tracking?.status === 'plan_to_watch';
            const countdownText = formatCountdown(item.airingAt, nowSeconds);
            const isFuture = item.airingAt > nowSeconds;

            return (
              <PosterGlowFrame
                key={item.id}
                src={item.coverImage}
                onClick={() => onSelectMedia(stub)}
                className="group relative flex flex-col rounded-2xl bg-[#131510] hover:-translate-y-1 overflow-hidden cursor-pointer"
              >
                {/* Media Artwork with Episode Badges */}
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-black/60">
                  <MediaImage
                    src={item.coverImage}
                    alt={item.title}
                    aspectRatio="backdrop"
                    mediaType="tv"
                    title={item.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#131510] via-black/30 to-black/30" />

                  {/* Confirmed Episode Tag */}
                  <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 z-10">
                    <span className="px-2 py-0.5 rounded-md bg-amber-400 text-black text-[10px] font-mono font-extrabold uppercase shadow">
                      Ep. {item.episodeNumber}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-black/80 backdrop-blur-md text-[10px] font-mono text-zinc-300 border border-white/10">
                      Confirmed
                    </span>
                  </div>

                  {/* Rating / Score Badge */}
                  {item.averageScore && (
                    <div className="absolute top-2.5 right-2.5 flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-black/80 backdrop-blur-md border border-white/10 text-[10px] font-mono text-amber-300 z-10">
                      <Star className="w-3 h-3 fill-amber-300 text-amber-300" />
                      <span>{item.averageScore.toFixed(1)}</span>
                    </div>
                  )}

                  {/* Live Countdown Pill on Bottom of Artwork */}
                  <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between z-10">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold border backdrop-blur-md flex items-center gap-1 ${
                        isFuture
                          ? 'bg-emerald-950/85 text-emerald-300 border-emerald-400/40 shadow-sm'
                          : 'bg-zinc-900/85 text-zinc-400 border-white/10'
                      }`}
                    >
                      <Clock className="w-3 h-3" />
                      <span>{countdownText}</span>
                    </span>

                    <span className="text-[10px] font-mono text-zinc-300 bg-black/70 px-1.5 py-0.5 rounded backdrop-blur-md">
                      {item.airingTimeFormatted}
                    </span>
                  </div>
                </div>

                {/* Card Content & Details */}
                <div className="p-4 flex flex-col flex-1 justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-[10px] font-mono text-zinc-400">
                      <span className="text-amber-400 font-semibold">{item.format || 'TV'}</span>
                      <span>•</span>
                      <span>{item.airingDateFormatted}</span>
                    </div>

                    <h3 className="text-sm font-bold text-white group-hover:text-amber-300 transition-colors line-clamp-1 font-display">
                      {item.title}
                    </h3>

                    {item.romajiTitle && item.romajiTitle !== item.title && (
                      <p className="text-[11px] text-zinc-400 line-clamp-1 italic font-sans">
                        {item.romajiTitle}
                      </p>
                    )}

                    {/* Genres */}
                    {item.genres && item.genres.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {item.genres.slice(0, 3).map((g, i) => (
                          <span
                            key={i}
                            className="px-1.5 py-0.2 rounded text-[9px] bg-white/5 border border-white/5 text-zinc-400"
                          >
                            {g}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Quick Action Footer */}
                  <div
                    onClick={e => e.stopPropagation()}
                    className="flex items-center justify-between pt-3 border-t border-white/5 text-xs"
                  >
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => onQuickAction('toggle-watchlist', stub)}
                        className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                          isWatchlisted
                            ? 'bg-amber-400 text-black'
                            : 'bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white border border-white/10'
                        }`}
                        title={isWatchlisted ? 'Remove from Watchlist' : 'Add to Watchlist'}
                      >
                        <Bookmark className="w-3.5 h-3.5" />
                      </button>

                      {onOpenNuvio && (
                        <button
                          onClick={() => {
                            onOpenNuvio({
                              ...stub,
                              seasonNumber: 1,
                              episodeNumber: item.episodeNumber,
                              episodeTitle: `Episode ${item.episodeNumber}`
                            } as any);
                          }}
                          className="px-2 py-1 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/30 text-amber-300 text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer"
                          title="Open episode in Nuvio Companion (APK)"
                        >
                          <Smartphone className="w-3 h-3" />
                          <span>Nuvio</span>
                        </button>
                      )}
                    </div>

                    <button
                      onClick={() => onSelectMedia(stub)}
                      className="text-[11px] font-semibold text-zinc-400 hover:text-amber-300 flex items-center gap-0.5 transition-colors cursor-pointer"
                    >
                      <span>Details</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </PosterGlowFrame>
            );
          })}
        </div>
      )}
    </div>
  );
};
