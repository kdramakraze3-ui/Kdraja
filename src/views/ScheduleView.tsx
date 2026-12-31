import React, { useState, useEffect, useMemo } from 'react';
import {
  Calendar,
  Clock,
  Sparkles,
  Tv,
  Check,
  Bookmark,
  Play,
  Smartphone,
  ChevronLeft,
  ChevronRight,
  LayoutList,
  CalendarDays,
  EyeOff
} from 'lucide-react';
import { AiringScheduleItem, NormalizedMediaStub, TrackingRecord } from '../types/index.js';
import { api } from '../services/api.js';
import { MediaImage } from '../components/common/MediaImage.js';
import { PosterGlowFrame } from '../components/common/PosterGlowFrame.js';
import {
  buildMonthGrid,
  bucketScheduleByDate,
  filterScheduleItems,
  formatDateKey,
  isSeasonPremiereItem
} from '../utils/nuvioFeatures.js';

interface ScheduleViewProps {
  trackingMap: Record<string, TrackingRecord>;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (
    action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite',
    media: NormalizedMediaStub
  ) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const ScheduleView: React.FC<ScheduleViewProps> = ({
  trackingMap,
  onSelectMedia,
  onQuickAction,
  onOpenNuvio
}) => {
  const [scheduleItems, setScheduleItems] = useState<AiringScheduleItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeFilter, setActiveFilter] = useState<'all' | 'anime' | 'kdrama' | 'tracked'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'agenda' | 'month'>('agenda');
  const [hidePausedOrDropped, setHidePausedOrDropped] = useState(true);

  const now = useMemo(() => new Date(), []);
  const [calendarCursor, setCalendarCursor] = useState<{ year: number; month: number }>({
    year: now.getUTCFullYear(),
    month: now.getUTCMonth()
  });

  const activeMonthKey = useMemo(
    () => `${calendarCursor.year}-${String(calendarCursor.month + 1).padStart(2, '0')}`,
    [calendarCursor]
  );

  useEffect(() => {
    let isMounted = true;
    setIsLoading(true);
    api.getAiringSchedule(activeMonthKey)
      .then(res => {
        if (isMounted) {
          setScheduleItems(res || []);
          setIsLoading(false);
        }
      })
      .catch(err => {
        console.error('[Schedule] Failed loading airing schedule:', err);
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [activeMonthKey]);

  const filteredItems = useMemo(
    () =>
      filterScheduleItems(scheduleItems, {
        activeFilter,
        searchQuery,
        hidePausedOrDropped,
        trackingMap
      }),
    [scheduleItems, activeFilter, searchQuery, hidePausedOrDropped, trackingMap]
  );

  const hiddenCount = useMemo(
    () =>
      scheduleItems.filter(item => {
        const status = trackingMap[item.id]?.status;
        return status === 'on_hold' || status === 'dropped';
      }).length,
    [scheduleItems, trackingMap]
  );

  const todayKey = useMemo(() => formatDateKey(now), [now]);
  const monthGrid = useMemo(
    () => buildMonthGrid(calendarCursor.year, calendarCursor.month, todayKey),
    [calendarCursor, todayKey]
  );
  const dayBuckets = useMemo(() => bucketScheduleByDate(filteredItems), [filteredItems]);
  const monthLabel = useMemo(
    () =>
      new Date(Date.UTC(calendarCursor.year, calendarCursor.month, 1)).toLocaleDateString('en-US', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC'
      }),
    [calendarCursor]
  );

  const shiftMonth = (delta: number) => {
    setCalendarCursor(prev => {
      const next = new Date(Date.UTC(prev.year, prev.month + delta, 1));
      return { year: next.getUTCFullYear(), month: next.getUTCMonth() };
    });
  };

  const toStub = (item: AiringScheduleItem): NormalizedMediaStub => ({
    id: item.id,
    tmdbId: item.tmdbId,
    title: item.title,
    mediaType: 'tv',
    voteAverage: item.voteAverage,
    posterUrl: item.posterUrl,
    backdropUrl: item.backdropUrl,
    overview: item.overview,
    genres: item.genres
  });

  return (
    <div className="flex flex-col min-h-screen px-4 sm:px-8 py-8 space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold tracking-wide bg-sky-400/12 text-sky-300 border border-sky-300/25 whitespace-nowrap shrink-0">
              Episode Calendar
            </span>
            <span className="text-xs text-zinc-400 font-mono whitespace-nowrap">Agenda &amp; Month Views · Premieres</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold font-display text-white tracking-tight">
            Air Schedule & Episode Countdowns
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Upcoming and recent episodes for your tracked shows, watchlist, and trending TV series.
          </p>
        </div>

        {/* View Mode + Search */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 w-full md:w-auto">
          <div className="flex items-center gap-1 p-1 nuvio-glass-surface rounded-full self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setViewMode('agenda')}
              aria-pressed={viewMode === 'agenda'}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                viewMode === 'agenda' ? 'bg-white text-zinc-950' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <LayoutList className="w-3.5 h-3.5" />
              <span>Agenda</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('month')}
              aria-pressed={viewMode === 'month'}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                viewMode === 'month' ? 'bg-white text-zinc-950' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              <span>Month</span>
            </button>
          </div>

          <input
            type="text"
            placeholder="Filter upcoming shows..."
            aria-label="Filter upcoming shows"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full md:w-60 px-4 py-2 rounded-full nuvio-glass-surface text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-sky-300/60"
          />
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/5">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setActiveFilter('all')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all shrink-0 flex items-center gap-1.5 cursor-pointer ${
              activeFilter === 'all'
                ? 'bg-white text-zinc-950'
                : 'bg-white/[0.06] text-zinc-400 hover:text-white border border-white/[0.06]'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            All Airing ({scheduleItems.length})
          </button>

          <button
            type="button"
            onClick={() => setActiveFilter('anime')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all shrink-0 flex items-center gap-1.5 cursor-pointer ${
              activeFilter === 'anime'
                ? 'bg-white text-zinc-950'
                : 'bg-white/[0.06] text-zinc-400 hover:text-white border border-white/[0.06]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Anime Simulcasts ({scheduleItems.filter(i => i.isAnime).length})
          </button>

          <button
            type="button"
            onClick={() => setActiveFilter('kdrama')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all shrink-0 flex items-center gap-1.5 cursor-pointer ${
              activeFilter === 'kdrama'
                ? 'bg-white text-zinc-950'
                : 'bg-white/[0.06] text-zinc-400 hover:text-white border border-white/[0.06]'
            }`}
          >
            <Tv className="w-3.5 h-3.5" />
            K-Drama Broadcasts ({scheduleItems.filter(i => i.isKdrama).length})
          </button>

          <button
            type="button"
            onClick={() => setActiveFilter('tracked')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all shrink-0 flex items-center gap-1.5 cursor-pointer ${
              activeFilter === 'tracked'
                ? 'bg-white text-zinc-950'
                : 'bg-white/[0.06] text-zinc-400 hover:text-white border border-white/[0.06]'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" />
            My Tracked Shows ({scheduleItems.filter(i => {
              const st = trackingMap[i.id]?.status;
              return Boolean(st && st !== 'untracked');
            }).length})
          </button>
        </div>

        <button
          type="button"
          onClick={() => setHidePausedOrDropped(prev => !prev)}
          aria-pressed={hidePausedOrDropped}
          className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer shrink-0 ${
            hidePausedOrDropped
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-white/5 border-white/10 text-zinc-400 hover:text-white'
          }`}
        >
          <EyeOff className="w-3.5 h-3.5" />
          <span>Hide On Hold & Dropped{hiddenCount > 0 ? ` (${hiddenCount})` : ''}</span>
        </button>
      </div>

      {/* Content */}
      {isLoading ? (
        <div className="py-20 text-center text-sm text-zinc-500 animate-pulse">
          Loading broadcasting schedules and air times...
        </div>
      ) : viewMode === 'month' ? (
        <div key="month-view" className="space-y-4">
          {/* Month Navigation Header */}
          <div className="flex items-center justify-between bg-black/40 border border-white/10 rounded-2xl px-4 py-3">
            <h2 className="text-base sm:text-lg font-extrabold font-display text-white">
              {monthLabel}
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Previous month"
                className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setCalendarCursor({ year: now.getUTCFullYear(), month: now.getUTCMonth() })}
                className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-zinc-200 transition-colors cursor-pointer"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Next month"
                className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Month Grid */}
          <div className="overflow-x-auto pb-2">
            <div className="min-w-[720px] grid grid-cols-7 gap-2">
              {WEEKDAYS.map(day => (
                <div
                  key={day}
                  className="text-center text-[11px] font-mono uppercase tracking-wider text-zinc-500 py-1.5"
                >
                  {day}
                </div>
              ))}

              {monthGrid.map(cell => {
                const dayItems = dayBuckets.get(cell.dateKey) || [];
                return (
                  <div
                    key={cell.dateKey}
                    className={`min-h-[112px] rounded-xl p-2 border flex flex-col gap-1.5 transition-colors ${
                      cell.isToday
                        ? 'bg-sky-400/10 border-sky-300/35'
                        : cell.inCurrentMonth
                        ? 'bg-black/35 border-white/10'
                        : 'bg-black/15 border-white/5 opacity-45'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-xs font-mono font-bold tabular-nums ${
                          cell.isToday ? 'text-sky-300' : 'text-zinc-300'
                        }`}
                      >
                        {cell.day}
                      </span>
                      {dayItems.length > 0 && (
                        <span className="text-[10px] font-mono text-zinc-500 tabular-nums">
                          {dayItems.length}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-col gap-1 overflow-y-auto max-h-[82px] no-scrollbar">
                      {dayItems.map(item => {
                        const isPremiere = isSeasonPremiereItem(item);
                        const isTracked = Boolean(trackingMap[item.id] && trackingMap[item.id].status !== 'untracked');
                        return (
                          <button
                            key={`${item.id}-${item.airDate}-${item.seasonNumber ?? 0}-${item.episodeNumber ?? 0}`}
                            type="button"
                            onClick={() => onSelectMedia(toStub(item))}
                            className={`text-left w-full px-1.5 py-1 rounded-md text-[10px] font-semibold truncate border transition-colors cursor-pointer ${
                              isPremiere
                                ? 'bg-sky-400/15 border-sky-300/35 text-sky-200 hover:bg-sky-400/25'
                                : isTracked
                                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-200 hover:bg-emerald-500/25'
                                : 'bg-white/5 border-white/5 text-zinc-200 hover:bg-white/10'
                            }`}
                            title={`${item.title}${isPremiere ? ' (Season Premiere)' : ''}`}
                          >
                            {isPremiere ? '★ ' : ''}
                            {item.title}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="py-16 text-center text-sm text-zinc-500 bg-black/20 rounded-2xl border border-white/5">
          No scheduled shows matching this filter.
        </div>
      ) : (
        <div
          key="agenda-view"
          className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5 sm:gap-4"
        >
          {filteredItems.map((item, idx) => {
            const track = trackingMap[item.id];
            const isWatched = track?.status === 'watched';
            const isPlan = track?.status === 'plan_to_watch';
            const isPremiere = isSeasonPremiereItem(item);
            const mediaStub = toStub(item);

            return (
              <PosterGlowFrame
                key={`${item.id}-${item.airDate}-${item.seasonNumber ?? 0}-${item.episodeNumber ?? 0}-${idx}`}
                src={item.posterUrl || item.backdropUrl}
                fallbackSrc={item.backdropUrl}
                onClick={() => onSelectMedia(mediaStub)}
                className="bg-black/40 rounded-2xl overflow-hidden hover:-translate-y-1 group flex flex-col cursor-pointer"
              >
                {/* Vertical 2:3 Poster */}
                <div className="relative aspect-[2/3] w-full overflow-hidden bg-zinc-900">
                  <MediaImage
                    src={item.posterUrl || item.backdropUrl}
                    alt={item.title}
                    aspectRatio="poster"
                    mediaType="tv"
                    title={item.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/25 to-transparent" />

                  {/* Top Badges */}
                  <div className="absolute top-2 inset-x-2 flex items-start justify-between gap-1.5">
                    {item.network ? (
                      <span className="px-1.5 py-0.5 rounded-md bg-black/75 backdrop-blur-md border border-white/10 text-[9px] font-mono font-semibold text-sky-300 truncate max-w-[58%]">
                        {item.network}
                      </span>
                    ) : (
                      <span />
                    )}

                    {isPremiere ? (
                      <span className="px-2 py-0.5 rounded-full bg-white text-zinc-950 text-[9px] font-bold uppercase tracking-wide shrink-0">
                        Premiere
                      </span>
                    ) : (
                      <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/20 backdrop-blur-md border border-emerald-500/30 text-[9px] font-bold text-emerald-300 flex items-center gap-1 shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        Airing
                      </span>
                    )}
                  </div>

                  {/* Play Hover Overlay */}
                  <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/35 pointer-events-none">
                    <div className="w-10 h-10 rounded-full bg-white text-zinc-950 flex items-center justify-center shadow-xl">
                      <Play className="w-5 h-5 fill-current ml-0.5" />
                    </div>
                  </div>

                  {/* Bottom Poster Overlay Info */}
                  <div className="absolute inset-x-2.5 bottom-2.5 flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-1 text-[10px] font-mono">
                      <span className="flex items-center gap-1 text-zinc-200 truncate">
                        <Clock className="w-2.5 h-2.5 text-sky-300 shrink-0" />
                        {item.airDate}
                      </span>
                      {item.voteAverage > 0 && (
                        <span className="text-zinc-100 font-semibold tabular-nums shrink-0">
                          ★ {item.voteAverage.toFixed(1)}
                        </span>
                      )}
                    </div>

                    <h3 className="text-xs sm:text-sm font-bold text-white group-hover:text-sky-200 transition-colors line-clamp-2 leading-tight drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                      {item.title}
                    </h3>

                    <div className="flex flex-wrap items-center gap-1 text-[10px] font-mono">
                      {item.seasonNumber != null && item.episodeNumber != null && (
                        <span className="text-sky-300 font-semibold tabular-nums">
                          S{item.seasonNumber}E{item.episodeNumber}
                        </span>
                      )}
                      {item.isAnime && (
                        <span className="px-1 py-0.2 rounded text-[8px] font-bold bg-pink-500/20 text-pink-200 border border-pink-500/30">
                          Anime
                        </span>
                      )}
                      {item.isKdrama && (
                        <span className="px-1 py-0.2 rounded text-[8px] font-bold bg-blue-500/20 text-blue-200 border border-blue-500/30">
                          K-Drama
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Compact Action Footer */}
                <div
                  className="px-2 py-2 border-t border-white/5 bg-black/50 flex items-center justify-between gap-1"
                  onClick={e => e.stopPropagation()}
                >
                  {onOpenNuvio ? (
                    <button
                      type="button"
                      onClick={() => onOpenNuvio(mediaStub)}
                      className="flex-1 px-2.5 py-1 rounded-full bg-white hover:bg-zinc-200 text-zinc-950 text-[10px] font-semibold flex items-center justify-center gap-1 transition-all active:scale-95 shadow-sm cursor-pointer"
                      title="Open in Nuvio Companion APK"
                    >
                      <Smartphone className="w-3 h-3 stroke-[2.2]" />
                      <span>Nuvio</span>
                    </button>
                  ) : (
                    <span className="text-[10px] text-zinc-400 truncate px-1">
                      {item.episodeTitle || ''}
                    </span>
                  )}

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onQuickAction('toggle-watchlist', mediaStub)}
                      aria-label={isPlan ? `Remove ${item.title} from Watchlist` : `Add ${item.title} to Watchlist`}
                      className={`p-1 rounded-full border text-xs transition-colors cursor-pointer ${
                        isPlan
                          ? 'bg-white text-zinc-950 border-white font-bold'
                          : 'bg-white/5 text-zinc-400 hover:text-white border-white/10'
                      }`}
                    >
                      <Bookmark className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onQuickAction('toggle-watched', mediaStub)}
                      aria-label={isWatched ? `Mark ${item.title} unwatched` : `Mark ${item.title} watched`}
                      className={`p-1 rounded-lg border text-xs transition-colors cursor-pointer ${
                        isWatched
                          ? 'bg-emerald-500 text-black border-emerald-500 font-bold'
                          : 'bg-white/5 text-zinc-400 hover:text-white border-white/5'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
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
