import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Play, MoreVertical, CheckCircle2, Trash2, X, SkipForward, FastForward } from 'lucide-react';
import { ContinueWatchingItem } from '../../types/index.js';
import { usePosterColorGlow } from '../../hooks/usePosterColorGlow.js';
import { withPosterRefreshParam } from '../../services/api.js';
import { apiFetch } from '../../services/embeddedLocalServer.js';
import { usePosterRefreshToken, useStagnantPosterRetry } from '../../hooks/usePosterRefreshToken.js';

export interface ContinueCardProps {
  item: ContinueWatchingItem;
  layout?: 'row' | 'grid';
  className?: string;
  onResume: (item: ContinueWatchingItem) => void;
  onRemove?: (mediaId: string) => void;
  onMarkWatched?: (item: ContinueWatchingItem) => void;
  onAdvanceEpisode?: (item: ContinueWatchingItem, mode?: 'episode' | 'catch_up_latest') => void;
}

// In-memory cache for fetched logos & backdrop images to minimize network hits
const logoCache = new Map<string, string>();
const stillCache = new Map<string, string>();

if (typeof window !== 'undefined') {
  window.addEventListener('manual-poster-refresh', () => {
    logoCache.clear();
    stillCache.clear();
  });
}

export const ContinueCard: React.FC<ContinueCardProps> = ({
  item,
  layout = 'row',
  className = '',
  onResume,
  onRemove,
  onMarkWatched,
  onAdvanceEpisode
}) => {
  const isMovie = item.mediaType === 'movie';
  const pct = Math.max(0, Math.min(100, item.progressPercent || 0));
  const isCatchUp = !isMovie && (Boolean(item.isCatchUp) || (Boolean(item.nextEpisode) && pct >= 90));
  const useNextTarget = !isMovie && Boolean(item.nextEpisode) && (pct >= 90 || (Boolean(item.isCatchUp) && pct > 0));
  const displaySeason = useNextTarget
    ? item.nextEpisode!.seasonNumber
    : item.currentSeason ?? (item as any).season ?? 1;
  const displayEpisode = useNextTarget
    ? item.nextEpisode!.episodeNumber
    : item.currentEpisode ?? (item as any).episode ?? 1;
  const displayEpisodeTitle = useNextTarget
    ? item.nextEpisode?.title
    : item.currentEpisodeTitle;
  const unwatchedCount = Math.max(0, Number(item.unwatchedEpisodesCount || 0));
  const posterRefreshToken = usePosterRefreshToken();
  const [stagnantRetryNonce, setStagnantRetryNonce] = useState<string>('');
  const effectiveRefreshToken = stagnantRetryNonce
    ? `${posterRefreshToken}-${stagnantRetryNonce}`
    : posterRefreshToken;

  // Determine primary and fallback artwork
  // Movies: TMDB backdrop (strictly no Pictorium/poster)
  // Series: Episode still, falling back to series backdrop
  const initialStill = !isMovie ? (item.stillUrl || stillCache.get(item.mediaId)) : undefined;
  const [resolvedStill, setResolvedStill] = useState<string | undefined>(initialStill);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [hasEverLoaded, setHasEverLoaded] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [isStalled, setIsStalled] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  // Logo state
  const initialLogo = item.logoUrl || logoCache.get(item.mediaId);
  const [resolvedLogo, setResolvedLogo] = useState<string | undefined>(initialLogo);
  const [logoFailed, setLogoFailed] = useState(false);

  // Context menu state (long-press or right-click / menu button)
  const [menuOpen, setMenuOpen] = useState(false);
  const longPressTimerRef = useRef<number | null>(null);
  const isLongPressTriggered = useRef(false);

  // Compute lookup IDs without stripping IMDb (tt...) or TVDB (tvdb-...) prefixes into bogus TMDB IDs
  const seasonLookupId = useMemo(() => String(item.mediaId || '').trim(), [item.mediaId]);
  const numericId = useMemo(() => {
    const raw = String(item.mediaId || '').trim();
    if (/^(tt|tvdb-|tvmaze-|kitsu:|mal:|anilist:)/i.test(raw)) return '';
    const m = raw.match(/^(?:tmdb(?:-(?:movie|tv))?[:-])?(\d+)$/i);
    return m ? m[1] : '';
  }, [item.mediaId]);

  // Candidate fallback list matching the user-mandated order:
  // Movies: 1. Movie backdrop -> 2. Movie poster -> 3. Branded fallback
  // Episodes: 1. Episode still -> 2. Series backdrop -> 3. Series poster -> 4. Branded fallback
  const seasonNum = displaySeason;
  const episodeNum = displayEpisode;

  // Fetch episode still if missing for series / anime
  useEffect(() => {
    if (isMovie || resolvedStill || (useNextTarget && item.nextEpisode?.stillUrl) || !seasonLookupId) return;
    let active = true;

    apiFetch(`/api/tmdb/tv/${encodeURIComponent(seasonLookupId)}/season/${seasonNum}`)
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (!active || !data) return;
        const ep = Array.isArray(data.episodes)
          ? data.episodes.find((e: any) => Number(e.episode_number) === Number(episodeNum))
          : null;
        if (ep?.still_path) {
          const url = `https://image.tmdb.org/t/p/w780${ep.still_path}`;
          stillCache.set(`${item.mediaId}-${seasonNum}-${episodeNum}`, url);
          setResolvedStill(url);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [isMovie, item.mediaId, seasonLookupId, seasonNum, episodeNum, resolvedStill, useNextTarget, item.nextEpisode?.stillUrl]);

  // Fetch clearlogo if missing
  useEffect(() => {
    if (resolvedLogo || !numericId) return;
    let active = true;

    apiFetch(`/api/tmdb/images/${item.mediaType}/${numericId}`)
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (!active || !data) return;
        const logos: any[] = Array.isArray(data.logos) ? data.logos : [];
        if (logos.length > 0) {
          const bestLogo =
            logos.find(l => (l.iso_639_1 === 'en' || !l.iso_639_1) && l.file_path && !String(l.file_path).endsWith('.svg')) ||
            logos.find(l => l.file_path && !String(l.file_path).endsWith('.svg')) ||
            logos[0];
          if (bestLogo?.file_path) {
            const url = `https://image.tmdb.org/t/p/w500${bestLogo.file_path}`;
            logoCache.set(item.mediaId, url);
            setResolvedLogo(url);
          }
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [resolvedLogo, item.mediaType, numericId, item.mediaId]);

  const candidateImages = useMemo(() => {
    const rawList = isMovie
      ? [item.backdropUrl, item.posterUrl]
      : [
          useNextTarget ? item.nextEpisode?.stillUrl : undefined,
          resolvedStill || item.stillUrl,
          item.backdropUrl,
          item.posterUrl
        ];
    const out: string[] = [];
    for (const u of rawList) {
      if (!u || typeof u !== 'string' || !u.trim()) continue;
      const stamped = withPosterRefreshParam(u, effectiveRefreshToken);
      if (stamped && !out.includes(stamped)) out.push(stamped);
    }
    return out;
  }, [isMovie, useNextTarget, item.nextEpisode?.stillUrl, item.backdropUrl, item.posterUrl, item.stillUrl, resolvedStill, effectiveRefreshToken]);

  const [candidateIdx, setCandidateIdx] = useState(0);

  useEffect(() => {
    setCandidateIdx(0);
    setImageError(false);
    setImageLoaded(false);
    setIsStalled(false);
  }, [candidateImages.join('|')]);

  const displayImage = candidateImages[candidateIdx] || undefined;
  const fallbackImage = candidateImages[candidateIdx + 1] || undefined;

  useEffect(() => {
    if (!displayImage || imageLoaded || imageError || typeof window === 'undefined') return;
    const timer = window.setTimeout(() => {
      const el = imgRef.current;
      if (!el) return;
      if (el.complete && el.naturalWidth > 0) {
        setImageLoaded(true);
        setHasEverLoaded(true);
        setIsStalled(false);
        return;
      }
      const rect = el.getBoundingClientRect();
      const nearViewport = rect.bottom >= -200 && rect.top <= window.innerHeight + 400;
      if ((el.complete && el.naturalWidth === 0) || nearViewport) {
        setIsStalled(true);
      }
    }, 6500);
    return () => window.clearTimeout(timer);
  }, [displayImage, imageLoaded, imageError]);

  const isStagnant = imageError || candidateIdx > 0 || isStalled || !displayImage;

  const handleStagnantRetry = useCallback((nonce: string) => {
    setCandidateIdx(0);
    setImageError(false);
    setIsStalled(false);
    setStagnantRetryNonce(nonce);
  }, []);

  useStagnantPosterRetry(
    isStagnant,
    handleStagnantRetry,
    `${item.mediaId}|${posterRefreshToken}`
  );

  const handleImageError = () => {
    if (candidateIdx + 1 < candidateImages.length) {
      setCandidateIdx(prev => prev + 1);
      setImageLoaded(false);
    } else {
      setImageError(true);
    }
  };

  // Localized glow border (extracts dominant color from the landscape artwork)
  const { glowRef, glowStyle } = usePosterColorGlow<HTMLDivElement>({
    src: displayImage,
    fallbackSrc: fallbackImage
  });

  // Time remaining calculation
  const remainingLabel = useMemo(() => {
    if (item.totalDurationSeconds && item.playbackSeconds !== undefined) {
      const remainingSec = Math.max(0, item.totalDurationSeconds - item.playbackSeconds);
      const hours = Math.floor(remainingSec / 3600);
      const mins = Math.ceil((remainingSec % 3600) / 60);
      if (hours > 0) {
        return `${hours}h ${mins}m left`;
      }
      if (mins > 0) {
        return `${mins}m left`;
      }
    }
    return '';
  }, [item.totalDurationSeconds, item.playbackSeconds]);

  // Formatted unboxed mono sub-label:
  // "Catch up · S2 E6 · 3 episodes" for TV series with unwatched aired episodes
  // "S2 E5 · 18m left · +2 next" for mid-episode playback
  // "1h 12m left" for movies
  const monoSubLabel = useMemo(() => {
    if (!isMovie) {
      const epCode = `S${displaySeason} E${displayEpisode}`;
      if (isCatchUp) {
        if (unwatchedCount > 1) {
          return `Catch up · ${epCode} · ${unwatchedCount} episodes`;
        }
        return displayEpisodeTitle ? `Catch up · ${epCode} · ${displayEpisodeTitle}` : `Catch up · ${epCode}`;
      }
      if (item.caughtUp) {
        return `Caught up · ${epCode}`;
      }
      const parts = [epCode];
      if (remainingLabel) parts.push(remainingLabel);
      else if (pct > 0) parts.push(`${Math.round(pct)}%`);
      if (unwatchedCount > 0) parts.push(`+${unwatchedCount} next`);
      return parts.join(' · ');
    }
    return remainingLabel || (pct > 0 ? `${Math.round(pct)}% watched` : 'Resume');
  }, [isMovie, isCatchUp, item.caughtUp, displaySeason, displayEpisode, displayEpisodeTitle, unwatchedCount, remainingLabel, pct]);

  // Long-press handling
  const startLongPress = useCallback(() => {
    isLongPressTriggered.current = false;
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
    }
    longPressTimerRef.current = window.setTimeout(() => {
      isLongPressTriggered.current = true;
      setMenuOpen(true);
    }, 520);
  }, []);

  const clearLongPress = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  const handleClick = (e: React.MouseEvent) => {
    if (isLongPressTriggered.current) {
      e.preventDefault();
      e.stopPropagation();
      isLongPressTriggered.current = false;
      return;
    }
    if (menuOpen) {
      setMenuOpen(false);
      return;
    }
    onResume(item);
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setMenuOpen(true);
  };

  return (
    <div
      ref={glowRef}
      data-poster-stagnant={isStagnant ? 'true' : undefined}
      style={glowStyle}
      onContextMenu={handleContextMenu}
      onTouchStart={startLongPress}
      onTouchEnd={clearLongPress}
      onTouchMove={clearLongPress}
      className={`group relative ${
        layout === 'grid'
          ? 'w-full'
          : 'w-[74vw] sm:w-[290px] md:w-[330px] lg:w-[380px] flex-none'
      } flex flex-col rounded-2xl overflow-hidden bg-white/[0.045] hover:bg-white/[0.08] backdrop-blur-md border poster-glow-boundary hover:-translate-y-1 select-none ${className}`}
    >
      {/* 16:9 Landscape Aspect Ratio Artwork */}
      <div className="relative aspect-video w-full overflow-hidden bg-zinc-950">
        <button
          type="button"
          title={item.title}
          aria-label={`Resume ${item.title}`}
          onClick={handleClick}
          className="absolute inset-0 z-[15] cursor-pointer rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
        />

        {/* Loading skeleton shimmer (only before first valid load) */}
        {!imageLoaded && !hasEverLoaded && !imageError && (
          <div className="absolute inset-0 bg-white/[0.06] animate-pulse z-0" />
        )}

        {/* Thumbnail Image */}
        {displayImage && !imageError ? (
          <img
            ref={imgRef}
            src={displayImage}
            alt=""
            data-poster-managed="true"
            data-poster-stagnant={isStagnant ? 'true' : undefined}
            referrerPolicy="no-referrer"
            loading="lazy"
            onLoad={() => {
              setImageLoaded(true);
              setHasEverLoaded(true);
              setIsStalled(false);
            }}
            onError={handleImageError}
            className={`w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500 ease-out pointer-events-none ${
              imageLoaded || hasEverLoaded ? 'opacity-100' : 'opacity-0'
            }`}
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-zinc-900 via-zinc-950 to-black flex items-center justify-center p-4 pointer-events-none">
            <span className="text-xs font-semibold text-zinc-400 text-center line-clamp-2">{item.title}</span>
          </div>
        )}

        {/* Cinematic bottom gradient overlay */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/45 to-transparent pointer-events-none" />

        {/* Center Play Icon on Translucent Circle */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-black/45 backdrop-blur-md border border-white/20 flex items-center justify-center text-white group-hover:scale-110 group-hover:bg-white group-hover:text-black transition-all shadow-xl">
            <Play className="w-4 h-4 sm:w-5 sm:h-5 fill-current ml-0.5" />
          </div>
        </div>

        {/* Context Menu Button (Kebab) top-right (sibling above card trigger) */}
        <button
          type="button"
          aria-label={`Options for ${item.title}`}
          title="Options"
          onClick={e => {
            e.stopPropagation();
            setMenuOpen(prev => !prev);
          }}
          className="absolute top-2 right-2 z-20 w-9 h-9 rounded-full bg-black/60 hover:bg-black/90 text-white/85 hover:text-white border border-white/15 flex items-center justify-center opacity-85 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity backdrop-blur-md cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
        >
          <MoreVertical className="w-4 h-4" />
        </button>

        {/* Bottom Left: Clean Title text + Unboxed Mono Sub-label */}
        <div className="absolute bottom-2.5 left-3 right-3 z-10 flex flex-col justify-end pointer-events-none">
          <h3 className="text-xs sm:text-sm font-bold font-display text-white tracking-tight line-clamp-1 drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)] mb-0.5">
            {item.title}
          </h3>

          <p
            className={`text-[10px] sm:text-[11px] font-mono drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)] tabular-nums truncate ${
              isCatchUp ? 'text-white font-semibold' : 'text-zinc-300'
            }`}
          >
            {monoSubLabel}
          </p>
        </div>

        {/* Thin Crisp Progress Bar at the Very Bottom Edge */}
        <div className="absolute bottom-0 inset-x-0 h-1 bg-white/20 z-10 pointer-events-none">
          <div
            className="h-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.4)] transition-all duration-300"
            style={{ width: `${isCatchUp ? 0 : pct}%` }}
          />
        </div>
      </div>

      {/* Long-Press / Context Menu Modal */}
      {menuOpen && (
        <div
          role="dialog"
          aria-label="Continue Watching Options"
          onClick={e => {
            e.stopPropagation();
            setMenuOpen(false);
          }}
          className="absolute inset-0 z-30 bg-black/88 backdrop-blur-md flex flex-col justify-center items-stretch p-3.5 gap-1.5 animate-smooth-in overflow-y-auto"
        >
          <div className="flex items-center justify-between pb-1 border-b border-white/10">
            <span className="text-xs font-bold text-white truncate max-w-[210px]">
              {item.title}
            </span>
            <button
              type="button"
              aria-label="Close options"
              onClick={e => {
                e.stopPropagation();
                setMenuOpen(false);
              }}
              className="p-1 text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {!isMovie && onAdvanceEpisode && (
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                setMenuOpen(false);
                onAdvanceEpisode(item, 'episode');
              }}
              className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-white/[0.12] hover:bg-white/[0.2] border border-white/20 text-xs font-semibold text-white flex items-center gap-2 transition-colors cursor-pointer"
            >
              <SkipForward className="w-3.5 h-3.5 text-white shrink-0" />
              <span className="truncate">
                Mark S{displaySeason} E{displayEpisode} watched
              </span>
            </button>
          )}

          {!isMovie && onAdvanceEpisode && unwatchedCount > 1 && (
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                setMenuOpen(false);
                onAdvanceEpisode(item, 'catch_up_latest');
              }}
              className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-zinc-100 flex items-center gap-2 transition-colors cursor-pointer"
            >
              <FastForward className="w-3.5 h-3.5 text-zinc-200 shrink-0" />
              <span className="truncate">Catch up to latest aired</span>
            </button>
          )}

          {onMarkWatched && (
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                setMenuOpen(false);
                onMarkWatched(item);
              }}
              className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-white flex items-center gap-2 transition-colors cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="truncate">
                {isMovie ? 'Mark as watched' : 'Mark entire series watched'}
              </span>
            </button>
          )}

          {onRemove && (
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                setMenuOpen(false);
                onRemove(item.mediaId);
              }}
              className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/20 text-xs font-semibold text-rose-300 flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              <span className="truncate">Remove from Continue Watching</span>
            </button>
          )}

          <button
            type="button"
            onClick={e => {
              e.stopPropagation();
              setMenuOpen(false);
            }}
            className="w-full px-3 py-1.5 text-[11px] font-medium text-zinc-400 hover:text-zinc-200 text-center cursor-pointer"
          >
            Cancel
          </button>
        </div>
      )}
    </div>
  );
};
