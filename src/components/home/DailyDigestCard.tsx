import React, { useState, useEffect, useCallback } from 'react';
import {
  Sparkles,
  RefreshCw,
  Film,
  Tv,
  Play,
  Bookmark,
  Check,
  Flame,
  Compass,
  ArrowRight,
  TrendingUp,
  AlertCircle
} from 'lucide-react';
import { DailyDigestData, NormalizedMediaStub, TrackingRecord } from '../../types/index.js';
import { api } from '../../services/api.js';
import { MediaImage } from '../common/MediaImage.js';
import { PosterGlowFrame } from '../common/PosterGlowFrame.js';

interface DailyDigestCardProps {
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
  onQuickAction?: (action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite', media: NormalizedMediaStub) => void;
  trackingMap: Record<string, TrackingRecord>;
  currentProfileName?: string;
}

export const DailyDigestCard: React.FC<DailyDigestCardProps> = ({
  onSelectMedia,
  onOpenNuvio,
  onQuickAction,
  trackingMap,
  currentProfileName = 'Viewer'
}) => {
  const [digest, setDigest] = useState<DailyDigestData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const fetchDigest = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }
    setError(null);

    try {
      const data = await api.getDailyDigest();
      setDigest(data);
    } catch (err: any) {
      console.warn('[DailyDigest] Fetch error:', err);
      setError(err?.message || 'Could not load your Daily Digest');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchDigest(false);
  }, [fetchDigest]);

  if (isLoading) {
    return (
      <div className="mx-4 sm:mx-8 my-4 p-5 rounded-2xl bg-white/[0.04] border border-white/10 animate-pulse flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div className="h-4 w-36 bg-white/10 rounded-md" />
          <div className="h-4 w-20 bg-white/10 rounded-md" />
        </div>
        <div className="h-16 w-full bg-white/5 rounded-xl" />
        <div className="h-32 w-full bg-white/5 rounded-xl" />
      </div>
    );
  }

  if (error && !digest) {
    return (
      <div className="mx-4 sm:mx-8 my-4 p-4 rounded-2xl bg-white/[0.05] border border-white/15 flex items-center justify-between gap-3 text-xs text-zinc-200">
        <div className="flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-zinc-300 shrink-0" />
          <span>Daily Digest temporarily unavailable: {error}</span>
        </div>
        <button
          onClick={() => fetchDigest(true)}
          className="px-2.5 py-1 rounded-md bg-white/[0.12] hover:bg-white/[0.2] text-white font-semibold transition-colors shrink-0 cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!digest) return null;

  const suggestionStub: NormalizedMediaStub = {
    id: digest.suggestion.id || `tmdb-${digest.suggestion.mediaType}-${digest.suggestion.tmdbId || 'rec'}`,
    tmdbId: digest.suggestion.tmdbId,
    title: digest.suggestion.title,
    mediaType: digest.suggestion.mediaType,
    year: digest.suggestion.year,
    voteAverage: (digest.suggestion.matchScore / 10),
    posterUrl: digest.suggestion.posterUrl || '',
    backdropUrl: digest.suggestion.backdropUrl || digest.suggestion.posterUrl || '',
    overview: digest.suggestion.overview || digest.suggestion.reason,
    genres: digest.suggestion.genres || []
  };

  const trackedItem = trackingMap[suggestionStub.id];
  const isWatchlist = trackedItem?.status === 'plan_to_watch';
  const isWatched = trackedItem?.status === 'watched';

  return (
    <div className="mx-3.5 sm:mx-7 my-4 sm:my-5 p-4 sm:p-6 rounded-2xl sm:rounded-3xl bg-white/[0.045] backdrop-blur-2xl border border-white/[0.12] shadow-2xl relative overflow-hidden">
      {/* Background ambient lighting aura */}
      <div
        className="absolute -top-24 -right-24 w-80 h-80 rounded-full blur-3xl pointer-events-none opacity-65"
        style={{ background: 'radial-gradient(circle, var(--poster-glow-primary) 0%, transparent 72%)' }}
      />
      <div
        className="absolute -bottom-24 -left-24 w-80 h-80 rounded-full blur-3xl pointer-events-none opacity-55"
        style={{ background: 'radial-gradient(circle, var(--poster-glow-secondary) 0%, transparent 72%)' }}
      />

      {/* Top Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/[0.08] relative z-10">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-white text-zinc-950 flex items-center justify-center shadow-lg shrink-0">
            <Sparkles className="w-4 h-4 fill-current stroke-[2.5]" />
          </div>
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-lg font-extrabold font-display text-white tracking-tight">
                Daily Entertainment Digest
              </h2>
            </div>
            <span className="text-[11px] text-zinc-400">
              Personalized for {currentProfileName} · Based on your recent viewing patterns
            </span>
          </div>
        </div>

        {/* Refresh Action */}
        <button
          onClick={() => fetchDigest(true)}
          disabled={isRefreshing}
          className="self-start sm:self-auto px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white border border-white/10 flex items-center gap-1.5 text-xs font-semibold transition-all cursor-pointer disabled:opacity-50"
          title="Regenerate Daily Digest"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-white' : ''}`} />
          <span>{isRefreshing ? 'Thinking...' : 'Refresh Digest'}</span>
        </button>
      </div>

      {/* Summary Narrative & Stats Chips */}
      <div className="py-4 flex flex-col gap-3 relative z-10">
        <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed font-sans font-normal">
          {digest.summary}
        </p>

        {/* Stats Strip */}
        <div className="flex items-center gap-2 flex-wrap pt-1 tabular-nums">
          <div className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-black/40 border border-white/10 flex items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs">
            <Film className="w-3.5 h-3.5 text-white shrink-0" />
            <span className="text-zinc-400">Tracked:</span>
            <span className="font-bold text-white font-mono">{digest.stats.titlesWatched} titles</span>
          </div>

          <div className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-black/30 backdrop-blur-md border border-white/10 flex items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs">
            <Compass className="w-3.5 h-3.5 text-white/80 shrink-0" />
            <span className="text-zinc-400">Top Genre:</span>
            <span className="font-bold text-white">{digest.stats.topGenre}</span>
          </div>

          <div className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-black/30 backdrop-blur-md border border-white/10 flex items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs">
            <Flame className="w-3.5 h-3.5 text-white shrink-0" />
            <span className="text-zinc-400">Vibe:</span>
            <span className="font-bold text-white">{digest.stats.viewingVibe}</span>
          </div>
        </div>
      </div>

      {/* Spotlight Suggestion Card */}
      <div className="mt-1 pt-4 border-t border-white/[0.08] flex flex-col gap-2 relative z-10">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-zinc-200 flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 shrink-0" />
            Handpicked Title of the Day
          </span>
          <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-md bg-white/[0.09] text-white border border-white/15 tabular-nums">
            {digest.suggestion.matchScore}% Match
          </span>
        </div>

        <div className="p-3 sm:p-4 rounded-2xl bg-black/50 border border-white/10 hover:border-white/30 transition-all flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0 flex-1">
            {/* Poster / Backdrop Thumbnail */}
            <PosterGlowFrame
              src={suggestionStub.posterUrl || suggestionStub.backdropUrl}
              fallbackSrc={suggestionStub.backdropUrl}
              onClick={() => onSelectMedia(suggestionStub)}
              className="relative w-16 sm:w-20 aspect-[2/3] rounded-xl overflow-hidden bg-zinc-900 shrink-0 cursor-pointer group"
            >
              <MediaImage
                src={suggestionStub.posterUrl || suggestionStub.backdropUrl}
                alt={suggestionStub.title}
                aspectRatio="poster"
                mediaId={suggestionStub.id}
                tmdbId={suggestionStub.tmdbId}
                mediaType={suggestionStub.mediaType}
                title={suggestionStub.title}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
              />
              <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                <ArrowRight className="w-4 h-4 text-white" />
              </div>
            </PosterGlowFrame>

            <div className="flex flex-col min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap tabular-nums">
                <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-mono uppercase text-zinc-300">
                  {digest.suggestion.mediaType === 'movie' ? 'Movie' : 'Series'}
                </span>
                {digest.suggestion.year && (
                  <span className="text-[11px] font-mono text-zinc-400">
                    {digest.suggestion.year}
                  </span>
                )}
                {digest.suggestion.genres && digest.suggestion.genres.length > 0 && (
                  <span className="text-[11px] text-zinc-400 hidden sm:inline">
                    · {digest.suggestion.genres.slice(0, 3).join(', ')}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => onSelectMedia(suggestionStub)}
                className="text-left text-base sm:text-lg font-bold font-display text-white hover:text-zinc-200 transition-colors cursor-pointer mt-0.5 truncate"
              >
                {digest.suggestion.title}
              </button>

              <p className="text-xs text-zinc-300 mt-1 line-clamp-2 leading-relaxed">
                <strong className="text-white font-medium">Why you'll love it: </strong>
                {digest.suggestion.reason}
              </p>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto shrink-0 justify-end pt-2 md:pt-0 border-t md:border-t-0 border-white/5">
            {/* Watchlist Toggle */}
            {onQuickAction && (
              <button
                onClick={() => onQuickAction('toggle-watchlist', suggestionStub)}
                className={`px-3 py-2 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 cursor-pointer ${
                  isWatchlist
                    ? 'bg-white/[0.14] text-white border-white/35'
                    : 'bg-white/5 hover:bg-white/10 text-zinc-300 border-white/10'
                }`}
                title={isWatchlist ? 'In Watchlist' : 'Add to Watchlist'}
              >
                {isWatchlist ? <Check className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{isWatchlist ? 'Watchlisted' : 'Watchlist'}</span>
              </button>
            )}

            {/* Play in Nuvio */}
            {onOpenNuvio && (
              <button
                onClick={() => onOpenNuvio(suggestionStub)}
                className="px-3.5 py-2 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-black flex items-center gap-1.5 shadow-lg transition-all cursor-pointer"
                title="Handoff to Nuvio"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Play in Nuvio</span>
              </button>
            )}

            {/* Details Modal */}
            <button
              onClick={() => onSelectMedia(suggestionStub)}
              className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold transition-all flex items-center gap-1 cursor-pointer"
            >
              <span>Details</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
