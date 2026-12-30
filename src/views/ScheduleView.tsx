import React, { useState, useEffect, useMemo } from 'react';
import {
  Calendar,
  Clock,
  Sparkles,
  Tv,
  Check,
  Plus,
  Bookmark,
  Filter,
  CheckCircle2,
  Play,
  Smartphone
} from 'lucide-react';
import { AiringScheduleItem, NormalizedMediaStub, TrackingRecord } from '../types/index.js';
import { api } from '../services/api.js';
import { MediaImage } from '../components/common/MediaImage.js';
import { PosterGlowFrame } from '../components/common/PosterGlowFrame.js';

interface ScheduleViewProps {
  trackingMap: Record<string, TrackingRecord>;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (
    action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite',
    media: NormalizedMediaStub
  ) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
}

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

  useEffect(() => {
    let isMounted = true;
    setIsLoading(true);
    api.getAiringSchedule()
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
  }, []);

  const filteredItems = useMemo(() => {
    const list = scheduleItems.filter(item => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        if (!item.title.toLowerCase().includes(q)) return false;
      }

      if (activeFilter === 'anime') {
        return item.isAnime;
      }
      if (activeFilter === 'kdrama') {
        return item.isKdrama;
      }
      if (activeFilter === 'tracked') {
        return Boolean(trackingMap[item.id]);
      }
      return true;
    });

    // Chronological order: earliest air date first
    return [...list].sort((a, b) => {
      const timeA = a.airDate ? new Date(a.airDate).getTime() : 0;
      const timeB = b.airDate ? new Date(b.airDate).getTime() : 0;
      return timeA - timeB;
    });
  }, [scheduleItems, activeFilter, searchQuery, trackingMap]);

  return (
    <div className="flex flex-col min-h-screen px-4 sm:px-8 py-8 space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-400 text-black">
              Beta v3 Release
            </span>
            <span className="text-xs text-zinc-400 font-mono">Live Broadcasts & Simulcasts</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold font-display text-white tracking-tight">
            Air Schedule & Episode Countdowns
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Track daily episode broadcasts across Anime simulcasts, K-dramas, and global streaming series.
          </p>
        </div>

        {/* Search input */}
        <div className="w-full md:w-64">
          <input
            type="text"
            placeholder="Filter upcoming shows..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full px-3.5 py-2 rounded-xl bg-black/50 border border-white/10 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-400"
          />
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 border-b border-white/5">
        <button
          type="button"
          onClick={() => setActiveFilter('all')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all shrink-0 flex items-center gap-1.5 ${
            activeFilter === 'all'
              ? 'bg-amber-400 text-black font-bold shadow-lg'
              : 'bg-white/5 text-zinc-400 hover:text-white'
          }`}
        >
          <Calendar className="w-3.5 h-3.5" />
          All Airing ({scheduleItems.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveFilter('anime')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all shrink-0 flex items-center gap-1.5 ${
            activeFilter === 'anime'
              ? 'bg-amber-400 text-black font-bold shadow-lg'
              : 'bg-white/5 text-zinc-400 hover:text-white'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          Anime Simulcasts ({scheduleItems.filter(i => i.isAnime).length})
        </button>

        <button
          type="button"
          onClick={() => setActiveFilter('kdrama')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all shrink-0 flex items-center gap-1.5 ${
            activeFilter === 'kdrama'
              ? 'bg-amber-400 text-black font-bold shadow-lg'
              : 'bg-white/5 text-zinc-400 hover:text-white'
          }`}
        >
          <Tv className="w-3.5 h-3.5" />
          K-Drama Broadcasts ({scheduleItems.filter(i => i.isKdrama).length})
        </button>

        <button
          type="button"
          onClick={() => setActiveFilter('tracked')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all shrink-0 flex items-center gap-1.5 ${
            activeFilter === 'tracked'
              ? 'bg-amber-400 text-black font-bold shadow-lg'
              : 'bg-white/5 text-zinc-400 hover:text-white'
          }`}
        >
          <Bookmark className="w-3.5 h-3.5" />
          My Tracked Shows ({scheduleItems.filter(i => Boolean(trackingMap[i.id])).length})
        </button>
      </div>

      {/* Grid of Airing Shows */}
      {isLoading ? (
        <div className="py-20 text-center text-sm text-zinc-500 animate-pulse">
          Loading broadcasting schedules and air times...
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="py-16 text-center text-sm text-zinc-500 bg-black/20 rounded-2xl border border-white/5">
          No scheduled shows matching this filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {filteredItems.map(item => {
            const track = trackingMap[item.id];
            const isWatched = track?.status === 'watched';
            const isPlan = track?.status === 'plan_to_watch';

            const mediaStub: NormalizedMediaStub = {
              id: item.id,
              tmdbId: item.tmdbId,
              title: item.title,
              mediaType: 'tv',
              voteAverage: item.voteAverage,
              posterUrl: item.posterUrl,
              backdropUrl: item.backdropUrl,
              overview: item.overview,
              genres: item.genres
            };

            return (
              <PosterGlowFrame
                key={item.id}
                src={item.backdropUrl || item.posterUrl}
                fallbackSrc={item.posterUrl}
                onClick={() => onSelectMedia(mediaStub)}
                className="bg-black/40 rounded-2xl overflow-hidden hover:-translate-y-1 group flex flex-col justify-between cursor-pointer"
              >
                <div>
                  {/* Backdrop banner with Countdown tag */}
                  <div className="relative aspect-video w-full overflow-hidden bg-zinc-900">
                    <MediaImage
                      src={item.backdropUrl || item.posterUrl}
                      alt={item.title}
                      aspectRatio="backdrop"
                      mediaType="tv"
                      title={item.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black via-black/30 to-transparent" />

                    {/* Network Badge */}
                    <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-black/80 backdrop-blur-md border border-white/10 text-[10px] font-mono font-bold text-amber-400">
                      {item.network || 'Broadcast'}
                    </div>

                    {/* Live Broadcast Badge */}
                    <div className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-emerald-500/20 backdrop-blur-md border border-emerald-500/30 text-[10px] font-bold text-emerald-300 flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      Airing
                    </div>

                    {/* Play Hover Overlay */}
                    <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/40">
                      <div className="w-10 h-10 rounded-full bg-amber-400 text-black flex items-center justify-center shadow-xl">
                        <Play className="w-5 h-5 fill-current ml-0.5" />
                      </div>
                    </div>
                  </div>

                  {/* Card Content */}
                  <div className="p-3.5">
                    <h3 className="text-sm font-bold text-white group-hover:text-amber-400 transition-colors line-clamp-1">
                      {item.title}
                    </h3>

                    <div className="flex items-center gap-2 mt-1 text-[11px] text-zinc-400 font-mono">
                      <span className="flex items-center gap-1 text-zinc-300">
                        <Clock className="w-3 h-3 text-amber-400" />
                        {item.airDate}
                      </span>
                      {item.isAnime && (
                        <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-pink-500/10 text-pink-300 border border-pink-500/20">
                          Anime
                        </span>
                      )}
                      {item.isKdrama && (
                        <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-blue-500/10 text-blue-300 border border-blue-500/20">
                          K-Drama
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-zinc-400 mt-2 line-clamp-2 leading-relaxed">
                      {item.overview}
                    </p>
                  </div>
                </div>

                {/* Bottom Card Actions */}
                <div
                  className="px-3.5 py-2.5 border-t border-white/5 bg-black/30 flex items-center justify-between"
                  onClick={e => e.stopPropagation()}
                >
                  <span className="text-[11px] font-bold text-amber-400 font-mono">
                    ★ {item.voteAverage.toFixed(1)}
                  </span>

                  <div className="flex items-center gap-1.5">
                    {onOpenNuvio && (
                      <button
                        type="button"
                        onClick={() => onOpenNuvio(mediaStub)}
                        className="px-2 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-black text-[10px] font-bold flex items-center gap-1 transition-all active:scale-95 shadow-sm"
                        title="Open in Nuvio Companion APK"
                      >
                        <Smartphone className="w-3 h-3 stroke-[2.5]" />
                        <span>Nuvio</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onQuickAction('toggle-watchlist', mediaStub)}
                      className={`p-1.5 rounded-lg border text-xs transition-colors ${
                        isPlan
                          ? 'bg-amber-400 text-black border-amber-400 font-bold'
                          : 'bg-white/5 text-zinc-400 hover:text-white border-white/5'
                      }`}
                      title={isPlan ? 'In Watchlist' : 'Add to Watchlist'}
                    >
                      <Bookmark className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onQuickAction('toggle-watched', mediaStub)}
                      className={`p-1.5 rounded-lg border text-xs transition-colors ${
                        isWatched
                          ? 'bg-emerald-500 text-black border-emerald-500 font-bold'
                          : 'bg-white/5 text-zinc-400 hover:text-white border-white/5'
                      }`}
                      title={isWatched ? 'Watched' : 'Mark Watched'}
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
