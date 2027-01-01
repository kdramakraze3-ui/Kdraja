import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ExternalLink, Film, Loader2, Square, Volume2, VolumeX, X } from 'lucide-react';
import { api } from '../../services/api.js';

interface BackdropTrailerPlayerProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  mediaType: 'movie' | 'tv';
  mediaId: string | number;
  tmdbId?: number;
  imdbId?: string;
  initialTrailerKey?: string | null;
  seasonNumber?: number;
  subtitleBadge?: string;
  captionText?: string;
  autoMuted?: boolean;
  externalLoading?: boolean;
  externalError?: string | null;
  fallbackSearchQuery?: string;
  className?: string;
}

export const BackdropTrailerPlayer: React.FC<BackdropTrailerPlayerProps> = ({
  isOpen,
  onClose,
  title,
  mediaType,
  mediaId,
  tmdbId,
  imdbId,
  initialTrailerKey,
  seasonNumber,
  subtitleBadge,
  captionText,
  autoMuted = false,
  externalLoading = false,
  externalError = null,
  fallbackSearchQuery,
  className = ''
}) => {
  const [trailerKey, setTrailerKey] = useState<string | null>(initialTrailerKey || null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState<boolean>(autoMuted);
  const [useStandardHost, setUseStandardHost] = useState<boolean>(false);
  const [embedFailed, setEmbedFailed] = useState<boolean>(false);
  const triedStandardHostRef = useRef<boolean>(false);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const playerUid = useId().replace(/[^a-zA-Z0-9_-]/g, '');

  useEffect(() => {
    if (isOpen) {
      setIsMuted(autoMuted);
      setUseStandardHost(false);
      setEmbedFailed(false);
      triedStandardHostRef.current = false;
    }
  }, [isOpen, autoMuted, initialTrailerKey]);

  const numericId = useMemo(() => {
    if (typeof tmdbId === 'number' && Number.isFinite(tmdbId) && tmdbId > 0) return tmdbId;
    const cleaned = String(mediaId || '')
      .trim()
      .replace(/^tmdb-(movie|tv)-/i, '')
      .replace(/^(movie|tv|series)-/i, '')
      .replace(/^tmdb:/i, '');
    return /^\d+$/.test(cleaned) ? Number(cleaned) : 0;
  }, [tmdbId, mediaId]);

  const resolvedImdbId = useMemo(() => {
    if (imdbId && /^tt\d+$/i.test(imdbId.trim())) return imdbId.trim();
    const raw = String(mediaId || '').trim();
    const match = raw.match(/^(?:imdb:)?(tt\d+)$/i);
    return match ? match[1] : undefined;
  }, [imdbId, mediaId]);

  useEffect(() => {
    if (!isOpen) {
      setErrorMsg(null);
      setIsLoading(false);
      return;
    }

    if (externalLoading || externalError) {
      setTrailerKey(null);
      setErrorMsg(externalError || null);
      setIsLoading(Boolean(externalLoading));
      return;
    }

    if (initialTrailerKey) {
      setTrailerKey(initialTrailerKey);
      setErrorMsg(null);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setErrorMsg(null);
    setTrailerKey(null);

    const resolveTrailer = async () => {
      try {
        if (numericId > 0 || resolvedImdbId) {
          const info = await api.getTrailer(
            mediaType,
            numericId > 0 ? numericId : 0,
            {
              ...(mediaType === 'tv' && seasonNumber !== undefined ? { season: seasonNumber } : {}),
              ...(resolvedImdbId ? { imdbId: resolvedImdbId } : {})
            }
          );
          if (cancelled) return;
          if (info?.key) {
            setTrailerKey(info.key);
            return;
          }
        }
        // Only fall back to details.trailerKey when the trailer addon & /trailer endpoint returned no key
        const details = await api.getDetails(mediaType, String(mediaId));
        if (cancelled) return;
        if (details?.trailerKey) {
          setTrailerKey(details.trailerKey);
          return;
        }
        const detailImdb =
          details?.imdbId && /^tt\d+$/i.test(details.imdbId.trim()) ? details.imdbId.trim() : undefined;
        const detailTmdb = typeof details?.tmdbId === 'number' && details.tmdbId > 0 ? details.tmdbId : 0;
        if (detailTmdb > 0 || detailImdb) {
          const fallbackInfo = await api.getTrailer(mediaType, detailTmdb, {
            ...(mediaType === 'tv' && seasonNumber !== undefined ? { season: seasonNumber } : {}),
            ...(detailImdb ? { imdbId: detailImdb } : {})
          });
          if (cancelled) return;
          if (fallbackInfo?.key) {
            setTrailerKey(fallbackInfo.key);
            return;
          }
        }
        setErrorMsg('No official trailer available for this title.');
      } catch {
        if (!cancelled) setErrorMsg('Could not load trailer right now.');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    resolveTrailer();

    return () => {
      cancelled = true;
    };
  }, [isOpen, initialTrailerKey, mediaType, numericId, resolvedImdbId, mediaId, seasonNumber, externalLoading, externalError]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      }
    };

    // Revert cleanly back to the backdrop when YouTube signals playback ended (state === 0).
    const handleMessage = (e: MessageEvent) => {
      if (
        typeof e.origin !== 'string' ||
        (!e.origin.includes('youtube-nocookie.com') && !e.origin.includes('youtube.com'))
      ) {
        return;
      }
      if (typeof e.data !== 'string' && typeof e.data !== 'object') return;
      try {
        const payload = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
        if (!payload || typeof payload !== 'object') return;
        const playerState =
          payload.event === 'infoDelivery'
            ? payload.info?.playerState
            : payload.event === 'onStateChange'
              ? payload.info
              : undefined;
        if (playerState === 0) {
          onCloseRef.current();
          return;
        }
        const errCode =
          payload.event === 'onError'
            ? Number(payload.info)
            : payload.event === 'infoDelivery' && payload.info?.errorCode != null
              ? Number(payload.info.errorCode)
              : NaN;
        if ([153, 150, 101, 100, 5, 2].includes(errCode)) {
          if (!triedStandardHostRef.current && errCode === 153) {
            triedStandardHostRef.current = true;
            setUseStandardHost(true);
          } else {
            setEmbedFailed(true);
          }
        }
      } catch {
        // ignore non-JSON messages
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('message', handleMessage);
    };
  }, [isOpen]);

  const handleIframeLoad = () => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(JSON.stringify({ event: 'listening', id: playerUid }), '*');
      win.postMessage(
        JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onStateChange'] }),
        '*'
      );
      win.postMessage(
        JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onError'] }),
        '*'
      );
    } catch {
      // ignore cross-origin postMessage restrictions
    }
  };

  const handleToggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(
        JSON.stringify({
          event: 'command',
          func: nextMuted ? 'mute' : 'unMute',
          args: []
        }),
        '*'
      );
    } catch {
      // ignore cross-origin postMessage restrictions
    }
  };

  if (!isOpen) return null;

  const pageOrigin =
    typeof window !== 'undefined' && /^https?:\/\//i.test(window.location.origin)
      ? window.location.origin
      : '';
  const originParam = pageOrigin ? `&origin=${encodeURIComponent(pageOrigin)}` : '';
  const muteParam = autoMuted ? '&mute=1' : '';
  const validKey = trailerKey && /^[a-zA-Z0-9_-]{11}$/.test(trailerKey) ? trailerKey : '';
  const embedSrc =
    validKey && !embedFailed
      ? useStandardHost
        ? `https://www.youtube.com/embed/${validKey}?autoplay=1${muteParam}&rel=0&playsinline=1`
        : `https://www.youtube-nocookie.com/embed/${validKey}?autoplay=1${muteParam}&rel=0&modestbranding=1&playsinline=1&enablejsapi=1${originParam}`
      : '';
  const youtubeWatchUrl = validKey
    ? `https://www.youtube.com/watch?v=${encodeURIComponent(validKey)}`
    : `https://www.youtube.com/results?search_query=${encodeURIComponent(
        fallbackSearchQuery || `${title} official trailer`
      )}`;
  const youtubeSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(
    fallbackSearchQuery || `${title} official trailer`
  )}`;

  const stopEvent = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  return (
    <div
      role="region"
      aria-label={`${title} ${subtitleBadge || 'trailer'} player`}
      onMouseDown={stopEvent}
      onTouchStart={stopEvent}
      onPointerDown={stopEvent}
      onClick={stopEvent}
      onKeyDown={stopEvent}
      className={`absolute inset-0 z-30 bg-[#05060b] flex flex-col overflow-hidden ${className}`}
    >
      {/* Dedicated compact header bar above the iframe so YouTube controls never overlap */}
      <div className="flex-none h-11 sm:h-12 px-3.5 sm:px-5 bg-[#08090f] border-b border-white/[0.12] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Film className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-white shrink-0" />
          <span className="text-xs sm:text-sm font-semibold text-white truncate">
            {title}
          </span>
          <span className="text-[10px] sm:text-[11px] font-mono uppercase tracking-[0.08em] text-zinc-300 shrink-0">
            · {subtitleBadge || 'Trailer'}
          </span>
          {captionText && (
            <span className="hidden md:inline text-xs text-zinc-400 truncate max-w-[320px]">
              — {captionText}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {autoMuted && validKey && (
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={isMuted ? 'Unmute video' : 'Mute video'}
              className="inline-flex items-center gap-1 px-2.5 py-1 min-h-[30px] sm:min-h-[32px] rounded-lg bg-white text-zinc-950 hover:bg-zinc-200 active:scale-95 text-[11px] sm:text-xs font-bold transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            >
              {isMuted ? (
                <>
                  <VolumeX className="w-3.5 h-3.5 shrink-0" />
                  <span>Unmute</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Sound On</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={e => {
              e.stopPropagation();
              onClose();
            }}
            aria-label="Stop video and return to backdrop"
            title="Stop"
            className="inline-flex items-center gap-1.5 px-3 py-1 min-h-[30px] sm:min-h-[32px] rounded-lg bg-white/10 hover:bg-white/20 active:scale-95 border border-white/20 text-white text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Square className="w-2.5 h-2.5 fill-white text-white shrink-0" />
            <span>Stop</span>
            <X className="w-3.5 h-3.5 text-white/75 shrink-0" />
          </button>
        </div>
      </div>

      {/* Video canvas filling the remaining backdrop stage cleanly */}
      <div className="relative flex-1 min-h-0 w-full bg-black">
        {isLoading ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2.5 bg-[#07080d] text-stone-200 px-6 text-center">
            <Loader2 className="w-7 h-7 animate-spin text-white" />
            <span className="text-sm font-medium">Loading video…</span>
          </div>
        ) : embedSrc ? (
          <iframe
            key={embedSrc}
            ref={iframeRef}
            onLoad={handleIframeLoad}
            src={embedSrc}
            title={`${title} ${subtitleBadge || 'Trailer'}`}
            className="block w-full h-full border-0"
            referrerPolicy="strict-origin-when-cross-origin"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
            allowFullScreen
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-3.5 px-6 text-center bg-gradient-to-b from-zinc-950 to-black">
            <p className="text-sm text-stone-300 max-w-sm">
              {embedFailed
                ? 'This video cannot be played inside the embedded player.'
                : errorMsg || 'No official trailer found.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <a
                href={youtubeWatchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white text-black text-xs sm:text-sm font-bold hover:bg-zinc-200 transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{validKey ? 'Watch on YouTube' : 'Search on YouTube'}</span>
              </a>
              {validKey && embedFailed && (
                <a
                  href={youtubeSearchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/12 hover:bg-white/20 border border-white/20 text-white text-xs sm:text-sm font-semibold transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Search Alternate Trailer</span>
                </a>
              )}
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/12 hover:bg-white/20 border border-white/20 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
              >
                <span>Back to Backdrop</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
