import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Loader2, AlertCircle, ArrowLeft } from 'lucide-react';
import { AddonStreamItem, EpisodeInfo, TrackingRecord } from '../types/index.js';
import { api } from '../services/api.js';
import { classifyStreamSource } from '../utils/streamUrlResolver.js';
import { scrobbleService } from '../services/scrobbleService.js';
import { useRouter } from '../router/index.js';
import { exitImmersiveFullscreen } from '../services/androidNative.js';
import { StreamVideoPlayer } from '../components/media/StreamVideoPlayer.js';
import { shouldEmitProgressUpdate } from '../utils/stremioPlayerLogic.js';
import {
  loadNuvioAutoplayFilters,
  rankAndSelectAutoplayStream
} from '../utils/nuvioAutoplayFilter.js';

export interface PlayerViewProps {
  mediaType: 'movie' | 'tv';
  mediaId: string;
  seasonNumber?: number;
  episodeNumber?: number;
  sourceId?: string;
  onTrackingUpdated?: (record: TrackingRecord) => void;
}

export const PlayerView: React.FC<PlayerViewProps> = ({
  mediaType,
  mediaId,
  seasonNumber = 1,
  episodeNumber = 1,
  sourceId,
  onTrackingUpdated
}) => {
  const { query, navigate, canGoBack } = useRouter();

  const isMovie = mediaType === 'movie';
  const effectiveSeason = isMovie ? 1 : (seasonNumber || 1);
  const effectiveEpisode = isMovie ? 1 : (episodeNumber || 1);
  const selectedSourceId = sourceId || query.sourceId;

  const customUrlParam = query.customUrl
    ? (() => {
        try {
          return decodeURIComponent(query.customUrl);
        } catch {
          return query.customUrl;
        }
      })()
    : undefined;

  const currentRouteKey = isMovie
    ? `movie:${mediaId}`
    : `tv:${mediaId}:${effectiveSeason}:${effectiveEpisode}`;

  const getInitialStream = useCallback((): AddonStreamItem | null => {
    try {
      const historyState = (window.history.state as any)?.selectedStream;
      if (historyState && typeof historyState === 'object' && (historyState.url || historyState.directUrl || historyState.embedUrl)) {
        return historyState as AddonStreamItem;
      }
      const cached = sessionStorage.getItem('pineapple_active_stream');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (
          parsed?.routeKey === currentRouteKey &&
          parsed?.stream &&
          (parsed.stream.url || parsed.stream.directUrl || parsed.stream.embedUrl)
        ) {
          return parsed.stream as AddonStreamItem;
        }
      }
    } catch {}
    return null;
  }, [currentRouteKey]);

  const [mediaDetails, setMediaDetails] = useState<any>(null);
  const [selectedDrawerSeason, setSelectedDrawerSeason] = useState<number>(effectiveSeason);
  const [drawerEpisodes, setDrawerEpisodes] = useState<EpisodeInfo[]>([]);
  const [isLoadingDrawerEpisodes, setIsLoadingDrawerEpisodes] = useState<boolean>(false);
  const [currentSeasonEpisodes, setCurrentSeasonEpisodes] = useState<EpisodeInfo[]>([]);
  const [episodeDetails, setEpisodeDetails] = useState<EpisodeInfo | null>(null);
  const [streams, setStreams] = useState<AddonStreamItem[]>([]);
  const [activeStream, setActiveStream] = useState<AddonStreamItem | null>(() => getInitialStream());
  const [isLoadingStreams, setIsLoadingStreams] = useState<boolean>(() => !getInitialStream());
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [initialPositionSeconds, setInitialPositionSeconds] = useState<number>(0);

  useEffect(() => {
    setSelectedDrawerSeason(effectiveSeason);
  }, [effectiveSeason]);

  // Load media details, saved resume position & streams for active movie / episode
  useEffect(() => {
    let mounted = true;
    const preselected = getInitialStream();
    setActiveStream(preselected);
    setIsLoadingStreams(!preselected && !customUrlParam);
    setPlayerError(null);
    setInitialPositionSeconds(0);

    // Restore saved watch progress so titles resume where the user left off
    Promise.all([
      api.getContinueWatchingItem(mediaId, mediaType).catch(() => null),
      api.getTrackingItem(mediaId, mediaType).catch(() => null)
    ]).then(([cwItem, trackingItem]) => {
      if (!mounted) return;
      const candidate = cwItem || trackingItem;
      if (!candidate) return;
      if (mediaType === 'tv') {
        const sameEp =
          Number(candidate.lastWatchedSeason) === effectiveSeason &&
          Number(candidate.lastWatchedEpisode) === effectiveEpisode;
        if (!sameEp) return;
      }
      const pos = Number(candidate.playbackSeconds || 0);
      const pct = Number(candidate.progressPercent || 0);
      if (Number.isFinite(pos) && pos >= 10 && pct < 95) {
        setInitialPositionSeconds(Math.floor(pos));
      }
    }).catch(() => {});

    api.getDetails(mediaType, mediaId).then(details => {
      if (!mounted) return;
      setMediaDetails(details);
    }).catch(() => {});

    if (mediaType === 'tv') {
      api.getSeason(mediaId, effectiveSeason).then((seasonData: any) => {
        if (!mounted) return;
        if (seasonData && Array.isArray(seasonData.episodes)) {
          setCurrentSeasonEpisodes(seasonData.episodes);
          const found = seasonData.episodes.find((e: any) => e.episodeNumber === effectiveEpisode);
          setEpisodeDetails(found || null);
        }
      }).catch(() => {});
    } else {
      setCurrentSeasonEpisodes([]);
      setEpisodeDetails(null);
    }

    if (customUrlParam) {
      const classified = classifyStreamSource(customUrlParam);
      const customItem: AddonStreamItem = {
        id: selectedSourceId || `custom-${Date.now()}`,
        name: classified.normalizedUrl,
        title: classified.normalizedUrl,
        url: classified.normalizedUrl,
        directUrl: classified.isMagnet || classified.isEmbed ? undefined : classified.normalizedUrl,
        embedUrl: classified.isEmbed ? classified.normalizedUrl : undefined,
        format: classified.isMagnet ? 'magnet' : classified.isEmbed ? 'iframe' : 'video',
        sourceType: classified.isMagnet ? 'torrent' : classified.isEmbed ? 'embed' : 'http',
        isBrowserPlayable: true,
        isHls: classified.isHls,
        isDash: classified.isDash
      };
      setStreams([customItem]);
      setActiveStream(customItem);
      setIsLoadingStreams(false);
      return () => { mounted = false; };
    }

    api.resolveAddonStreams(
      mediaType,
      mediaId,
      effectiveSeason,
      effectiveEpisode,
      undefined,
      undefined,
      undefined,
      undefined
    ).then((items: any) => {
      if (!mounted) return;
      if (Array.isArray(items) && items.length > 0) {
        setStreams(items);
        setActiveStream(prev => {
          if (prev) return prev;
          if (selectedSourceId) {
            const found = items.find((s: any) => s.id === selectedSourceId);
            if (found) return found;
          }
          return (
            rankAndSelectAutoplayStream(items, loadNuvioAutoplayFilters()) ||
            items.find((s: any) => s.isBrowserPlayable) ||
            items[0] ||
            null
          );
        });
      } else {
        setStreams([]);
        setPlayerError('No playable streams available for this title.');
      }
      setIsLoadingStreams(false);
    }).catch((err: any) => {
      if (!mounted) return;
      setPlayerError(err?.message || 'Failed to load streams.');
      setIsLoadingStreams(false);
    });

    return () => { mounted = false; };
  }, [mediaType, mediaId, effectiveSeason, effectiveEpisode, customUrlParam, selectedSourceId, getInitialStream]);

  // Load episodes for the season currently selected inside the Stremio SideDrawer
  useEffect(() => {
    if (isMovie) {
      setDrawerEpisodes([]);
      return;
    }
    if (selectedDrawerSeason === effectiveSeason && currentSeasonEpisodes.length > 0) {
      setDrawerEpisodes(currentSeasonEpisodes);
      setIsLoadingDrawerEpisodes(false);
      return;
    }
    let mounted = true;
    setIsLoadingDrawerEpisodes(true);
    api.getSeason(mediaId, selectedDrawerSeason).then((seasonData: any) => {
      if (!mounted) return;
      setDrawerEpisodes(Array.isArray(seasonData?.episodes) ? seasonData.episodes : []);
      setIsLoadingDrawerEpisodes(false);
    }).catch(() => {
      if (mounted) {
        setDrawerEpisodes([]);
        setIsLoadingDrawerEpisodes(false);
      }
    });
    return () => { mounted = false; };
  }, [isMovie, mediaId, selectedDrawerSeason, effectiveSeason, currentSeasonEpisodes]);

  const nextEpisode = useMemo<EpisodeInfo | null>(() => {
    if (isMovie || currentSeasonEpisodes.length === 0) return null;
    const sorted = [...currentSeasonEpisodes].sort((a, b) => a.episodeNumber - b.episodeNumber);
    const idx = sorted.findIndex(e => e.episodeNumber === effectiveEpisode);
    if (idx >= 0 && idx + 1 < sorted.length) {
      return sorted[idx + 1];
    }
    return null;
  }, [isMovie, currentSeasonEpisodes, effectiveEpisode]);

  const handleSelectEpisode = useCallback((seasonNum: number, epNum: number) => {
    try {
      sessionStorage.removeItem('pineapple_active_stream');
    } catch {}
    navigate(`/player/tv/${encodeURIComponent(mediaId)}/${seasonNum}/${epNum}`, { replace: true });
  }, [mediaId, navigate]);

  const mediaTitle = mediaDetails?.title || mediaDetails?.name || 'Pineapple Media';
  const episodeTitle = episodeDetails?.title;
  const episodeCode = !isMovie ? `S${effectiveSeason}E${effectiveEpisode}` : undefined;

  const lastProgressSentRef = useRef<{ routeKey: string; atMs: number; posSec: number }>({
    routeKey: '',
    atMs: 0,
    posSec: 0
  });

  const persistProgress = useCallback((positionSeconds: number, durationSeconds: number, percent: number, completed = false) => {
    if (!activeStream) return;
    if (!completed && positionSeconds < 3) return;

    const nowMs = Date.now();
    const prevSent = lastProgressSentRef.current;
    const sameRoute = prevSent.routeKey === currentRouteKey;
    if (
      !completed &&
      sameRoute &&
      !shouldEmitProgressUpdate({
        nowMs,
        lastEmitMs: prevSent.atMs,
        positionSeconds,
        durationSeconds,
        lastPositionSeconds: prevSent.posSec
      })
    ) {
      return;
    }
    lastProgressSentRef.current = {
      routeKey: currentRouteKey,
      atMs: nowMs,
      posSec: positionSeconds
    };

    const pct = completed ? 100 : durationSeconds > 0 ? Math.min(100, Math.max(1, Math.round((positionSeconds / durationSeconds) * 100))) : percent;

    api.updateProgress({
      mediaId,
      mediaType,
      title: mediaTitle,
      posterUrl: mediaDetails?.posterUrl || '',
      backdropUrl: mediaDetails?.backdropUrl || '',
      stillUrl: episodeDetails?.stillUrl || '',
      year: mediaDetails?.year,
      genres: mediaDetails?.genres || [],
      progressPercent: pct,
      playbackSeconds: Math.floor(positionSeconds),
      totalDurationSeconds: durationSeconds > 0 ? Math.floor(durationSeconds) : undefined,
      season: isMovie ? undefined : effectiveSeason,
      episode: isMovie ? undefined : effectiveEpisode,
      episodeTitle: isMovie ? undefined : episodeTitle,
      completedEpisode: completed
    }).then((res: any) => {
      if (res?.tracking && onTrackingUpdated) {
        onTrackingUpdated(res.tracking);
      }
    }).catch(() => {});

    if (completed || pct >= 80) {
      scrobbleService.onComplete({
        mediaId,
        title: mediaTitle,
        mediaType,
        seasonNumber: isMovie ? undefined : effectiveSeason,
        episodeNumber: isMovie ? undefined : effectiveEpisode,
        progress: pct,
        duration: durationSeconds,
        completedEpisode: completed
      }).catch(() => {});
    } else {
      scrobbleService.onProgress({
        mediaId,
        title: mediaTitle,
        mediaType,
        seasonNumber: isMovie ? undefined : effectiveSeason,
        episodeNumber: isMovie ? undefined : effectiveEpisode,
        progress: pct,
        duration: durationSeconds
      }).catch(() => {});
    }
  }, [activeStream, currentRouteKey, mediaId, mediaType, mediaTitle, mediaDetails, episodeDetails, effectiveSeason, effectiveEpisode, episodeTitle, isMovie, onTrackingUpdated]);

  const fallbackBackRoute = useMemo(() => {
    if (mediaId) {
      return `/details/${mediaType}/${encodeURIComponent(mediaId)}`;
    }
    return '/';
  }, [mediaType, mediaId]);

  const closeFallbackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (closeFallbackTimerRef.current !== null) {
        window.clearTimeout(closeFallbackTimerRef.current);
        closeFallbackTimerRef.current = null;
      }
    };
  }, []);

  const handleClosePlayer = useCallback(() => {
    try {
      const doc = document as any;
      if (doc.fullscreenElement || doc.webkitFullscreenElement || doc.mozFullScreenElement) {
        const exitFn = doc.exitFullscreen || doc.webkitExitFullscreen || doc.mozCancelFullScreen;
        if (typeof exitFn === 'function') {
          Promise.resolve(exitFn.call(doc)).catch(() => {});
        }
      }
      void exitImmersiveFullscreen();
    } catch {}

    const prevPath = window.location.pathname;
    if (canGoBack && window.history.length > 1) {
      window.history.back();
      if (closeFallbackTimerRef.current !== null) {
        window.clearTimeout(closeFallbackTimerRef.current);
      }
      closeFallbackTimerRef.current = window.setTimeout(() => {
        closeFallbackTimerRef.current = null;
        const curPath = window.location.pathname;
        if (
          curPath === prevPath ||
          curPath.startsWith('/player') ||
          curPath.startsWith('/stream') ||
          curPath.startsWith('/watch')
        ) {
          navigate(fallbackBackRoute, { replace: true });
        }
      }, 150);
    } else {
      navigate(fallbackBackRoute, { replace: true });
    }
  }, [canGoBack, fallbackBackRoute, navigate]);

  const handleProgressTick = useCallback((pos: number, dur: number, pct: number) => {
    persistProgress(pos, dur, pct, false);
  }, [persistProgress]);

  const handleEndedPlayback = useCallback(() => {
    persistProgress(3600, 3600, 100, true);
  }, [persistProgress]);

  const memoizedMediaDetails = useMemo(() => ({
    year: mediaDetails?.year,
    overview: episodeDetails?.overview || mediaDetails?.overview,
    posterUrl: mediaDetails?.posterUrl,
    backdropUrl: mediaDetails?.backdropUrl,
    logoUrl: mediaDetails?.logoUrl,
    imdbId: mediaDetails?.imdbId,
    title: mediaDetails?.title || mediaDetails?.name,
    genres: mediaDetails?.genres,
    originalLanguage: mediaDetails?.originalLanguage || mediaDetails?.original_language,
    originCountry: mediaDetails?.originCountry || mediaDetails?.origin_country,
    runtime: episodeDetails?.runtime || mediaDetails?.runtime
  }), [
    mediaDetails?.year,
    episodeDetails?.overview,
    mediaDetails?.overview,
    mediaDetails?.posterUrl,
    mediaDetails?.backdropUrl,
    mediaDetails?.logoUrl,
    mediaDetails?.imdbId,
    mediaDetails?.title,
    mediaDetails?.name,
    mediaDetails?.genres,
    mediaDetails?.originalLanguage,
    mediaDetails?.original_language,
    mediaDetails?.originCountry,
    mediaDetails?.origin_country,
    episodeDetails?.runtime,
    mediaDetails?.runtime
  ]);

  const memoizedSeasons = useMemo(() => mediaDetails?.seasons || [], [mediaDetails?.seasons]);

  if (isLoadingStreams) {
    return (
      <div className="fixed inset-0 bg-[#050507] z-50 flex flex-col items-center justify-center">
        <button
          type="button"
          data-testid="player-back-btn"
          onClick={handleClosePlayer}
          aria-label="Go back"
          title="Back"
          className="absolute top-4 right-5 w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <Loader2 className="w-12 h-12 text-amber-400 animate-spin mb-4" />
        <p className="text-sm font-medium text-zinc-300">Resolving playback source & subtitles...</p>
      </div>
    );
  }

  if (playerError || !activeStream) {
    return (
      <div className="fixed inset-0 bg-[#050507] z-50 flex flex-col items-center justify-center p-6 text-center">
        <div className="w-14 h-14 rounded-2xl bg-rose-500/20 border border-rose-500/30 text-rose-400 flex items-center justify-center mb-4">
          <AlertCircle className="w-7 h-7" />
        </div>
        <h2 className="text-base font-bold text-white mb-2">Playback Error</h2>
        <p className="text-xs text-zinc-400 mb-6 max-w-md">{playerError || 'No active stream selected.'}</p>
        <button
          type="button"
          onClick={handleClosePlayer}
          className="px-6 min-h-[42px] rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition-colors cursor-pointer flex items-center gap-2"
        >
          <ArrowLeft className="w-4 h-4" />
          Go Back
        </button>
      </div>
    );
  }

  return (
    <StreamVideoPlayer
      stream={activeStream}
      mediaTitle={mediaTitle}
      episodeCode={episodeCode}
      availableStreams={streams}
      onSelectStream={setActiveStream}
      onClose={handleClosePlayer}
      onProgressUpdate={handleProgressTick}
      onEnded={handleEndedPlayback}
      mediaType={mediaType}
      mediaDetails={memoizedMediaDetails}
      seasons={memoizedSeasons}
      selectedSeason={selectedDrawerSeason}
      onSelectSeason={setSelectedDrawerSeason}
      episodes={drawerEpisodes}
      isLoadingEpisodes={isLoadingDrawerEpisodes}
      currentSeason={effectiveSeason}
      currentEpisode={effectiveEpisode}
      nextEpisode={nextEpisode}
      onSelectEpisode={isMovie ? undefined : handleSelectEpisode}
      initialPositionSeconds={initialPositionSeconds}
      isTheaterMode={true}
      className="fixed inset-0 z-50"
    />
  );
};
