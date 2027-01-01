import React, { useEffect, useState } from 'react';
import { X, Maximize2, Minimize2, ExternalLink, Loader2, Film } from 'lucide-react';
import { api } from '../../services/api.js';

interface MiniTrailerWindowProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  mediaType: 'movie' | 'tv';
  mediaId: string | number;
  tmdbId?: number;
}

export const MiniTrailerWindow: React.FC<MiniTrailerWindowProps> = ({
  isOpen,
  onClose,
  title,
  mediaType,
  mediaId,
  tmdbId
}) => {
  const [trailerKey, setTrailerKey] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);

  const numericId = React.useMemo(() => {
    if (typeof tmdbId === 'number' && Number.isFinite(tmdbId) && tmdbId > 0) return tmdbId;
    const cleaned = String(mediaId || '')
      .trim()
      .replace(/^tmdb-(movie|tv)-/i, '')
      .replace(/^(movie|tv|series)-/i, '')
      .replace(/^tmdb:/i, '');
    return /^\d+$/.test(cleaned) ? Number(cleaned) : 0;
  }, [tmdbId, mediaId]);

  useEffect(() => {
    if (!isOpen) {
      setIsExpanded(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setErrorMsg(null);
    setTrailerKey(null);

    const resolveTrailer = async () => {
      try {
        if (numericId > 0) {
          const info = await api.getTrailer(mediaType, numericId);
          if (cancelled) return;
          if (info?.key) {
            setTrailerKey(info.key);
            return;
          }
        }
        const details = await api.getDetails(mediaType, String(mediaId));
        if (cancelled) return;
        if (details?.trailerKey) {
          setTrailerKey(details.trailerKey);
        } else {
          setErrorMsg('No official trailer available for this title.');
        }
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
  }, [isOpen, mediaType, numericId, mediaId]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const youtubeSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${title} official trailer`)}`;

  if (isExpanded) {
    return (
      <div
        onClick={onClose}
        className="fixed inset-0 z-[90] bg-black/82 backdrop-blur-md flex items-center justify-center p-4 sm:p-8"
      >
        <div
          onClick={e => e.stopPropagation()}
          className="relative w-full max-w-5xl rounded-2xl overflow-hidden bg-[#09090e] border border-white/15 shadow-2xl flex flex-col"
        >
          <div className="flex items-center justify-between gap-3 px-4 py-3 bg-black/75 border-b border-white/10">
            <div className="flex items-center gap-2 min-w-0">
              <Film className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="text-sm font-bold text-white truncate">{title} — Trailer</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setIsExpanded(false)}
                aria-label="Switch to mini trailer window"
                title="Mini window"
                className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-stone-200 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <Minimize2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close trailer"
                title="Close"
                className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-stone-200 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="relative w-full aspect-video bg-black">
            {isLoading ? (
              <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-stone-300">
                <Loader2 className="w-7 h-7 animate-spin text-amber-400" />
                <span className="text-sm">Loading trailer…</span>
              </div>
            ) : trailerKey ? (
              <iframe
                src={`https://www.youtube.com/embed/${trailerKey}?autoplay=1&rel=0&modestbranding=1&playsinline=1`}
                title={`${title} Trailer`}
                className="w-full h-full border-0"
                referrerPolicy="strict-origin-when-cross-origin"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                allowFullScreen
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center gap-3 p-6 text-center">
                <p className="text-sm text-stone-300">{errorMsg || 'No official trailer found.'}</p>
                <a
                  href={youtubeSearchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white text-black text-sm font-bold hover:bg-zinc-200 transition-colors"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Search on YouTube</span>
                </a>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-label={`${title} Trailer`}
      className="fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-[85] w-[calc(100vw-2rem)] sm:w-[440px] lg:w-[520px] rounded-2xl overflow-hidden bg-[#0a0a10]/95 backdrop-blur-2xl border border-white/20 shadow-[0_24px_70px_rgba(0,0,0,0.85)]"
    >
      {/* Mini Window Title Bar */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-white/[0.04] border-b border-white/10">
        <div className="flex items-center gap-2 min-w-0">
          <Film className="w-4 h-4 text-amber-400 shrink-0" />
          <span className="text-sm font-bold text-white truncate">{title}</span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setIsExpanded(true)}
            aria-label="Expand trailer"
            title="Expand"
            className="w-7 h-7 rounded-lg bg-white/[0.08] hover:bg-white/[0.18] text-stone-200 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close trailer"
            title="Close"
            className="w-7 h-7 rounded-lg bg-white/[0.08] hover:bg-white/[0.18] text-stone-200 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 16:9 Mini Video Area */}
      <div className="relative w-full aspect-video bg-black">
        {isLoading ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-stone-300">
            <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
            <span className="text-sm">Loading trailer…</span>
          </div>
        ) : trailerKey ? (
          <iframe
            src={`https://www.youtube.com/embed/${trailerKey}?autoplay=1&rel=0&modestbranding=1&playsinline=1`}
            title={`${title} Trailer`}
            className="w-full h-full border-0"
            referrerPolicy="strict-origin-when-cross-origin"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
            allowFullScreen
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-3 p-5 text-center">
            <p className="text-sm text-stone-300">{errorMsg || 'No official trailer found.'}</p>
            <a
              href={youtubeSearchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-black text-xs font-bold hover:bg-zinc-200 transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Search on YouTube</span>
            </a>
          </div>
        )}
      </div>
    </div>
  );
};
