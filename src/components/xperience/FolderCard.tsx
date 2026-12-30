import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FolderOpen } from 'lucide-react';
import { EnrichedXperienceFolder, EnrichedXperienceGroup } from '../../utils/xperienceDistribution.js';
import {
  markDynamicCoverError,
  markDynamicCoverLoaded,
  revalidateDynamicCovers,
  useDynamicCover
} from '../../hooks/useDynamicCover.js';
import { usePosterColorGlow } from '../../hooks/usePosterColorGlow.js';
import { useStagnantPosterRetry } from '../../hooks/usePosterRefreshToken.js';

interface FolderCardProps {
  group: EnrichedXperienceGroup;
  folder: EnrichedXperienceFolder;
  onOpen: () => void;
}

export const FolderCard: React.FC<FolderCardProps> = ({ folder, onOpen }) => {
  const cover = useDynamicCover(folder.coverImageUrl);
  const distinctBackdropUrl =
    folder.heroBackdropUrl && folder.heroBackdropUrl !== folder.coverImageUrl
      ? folder.heroBackdropUrl
      : '';
  const backdropFallback = useDynamicCover(distinctBackdropUrl);

  const candidates = useMemo(() => {
    const entries: Array<{ src: string; originalUrl: string }> = [];
    const seen = new Set<string>();
    const push = (src?: string, originalUrl?: string) => {
      const cleanSrc = typeof src === 'string' ? src.trim() : '';
      if (!cleanSrc || seen.has(cleanSrc)) return;
      seen.add(cleanSrc);
      entries.push({ src: cleanSrc, originalUrl: (originalUrl || cleanSrc).trim() });
    };
    push(cover.src, cover.originalUrl || folder.coverImageUrl);
    push(folder.coverImageUrl, folder.coverImageUrl);
    push(backdropFallback.src, backdropFallback.originalUrl || distinctBackdropUrl);
    push(distinctBackdropUrl, distinctBackdropUrl);
    return entries;
  }, [cover.src, cover.originalUrl, folder.coverImageUrl, backdropFallback.src, backdropFallback.originalUrl, distinctBackdropUrl]);

  const candidatesKey = useMemo(() => candidates.map(c => c.src).join('|'), [candidates]);
  const [candidateIdx, setCandidateIdx] = useState(0);
  const [exhausted, setExhausted] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isStalled, setIsStalled] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setCandidateIdx(0);
    setExhausted(false);
    setIsStalled(false);
    setIsLoaded(false);
  }, [candidatesKey]);

  const activeCandidate = !exhausted ? candidates[candidateIdx] : undefined;
  const activeCoverSrc = activeCandidate?.src || '';
  const activeOriginalUrl = activeCandidate?.originalUrl || '';
  const hasCover = Boolean(activeCoverSrc);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onNodeReady = () => {
      if (exhausted || candidateIdx > 0) {
        setCandidateIdx(0);
        setExhausted(false);
        setIsStalled(false);
        setIsLoaded(false);
      }
    };
    window.addEventListener('pineapple-mobile-node-ready', onNodeReady);
    return () => window.removeEventListener('pineapple-mobile-node-ready', onNodeReady);
  }, [exhausted, candidateIdx]);

  useEffect(() => {
    if (!activeCoverSrc || isLoaded || typeof window === 'undefined') return;
    const timer = window.setTimeout(() => {
      const el = imgRef.current;
      if (!el) return;
      if (el.complete && el.naturalWidth > 0) {
        setIsLoaded(true);
        setIsStalled(false);
        return;
      }
      const rect = el.getBoundingClientRect();
      const nearViewport =
        rect.width > 0 &&
        rect.height > 0 &&
        rect.bottom >= -200 &&
        rect.top <= window.innerHeight + 400 &&
        rect.right >= -100 &&
        rect.left <= window.innerWidth + 200;
      if ((el.complete && el.naturalWidth === 0) || nearViewport) {
        setIsStalled(true);
      }
    }, 7000);
    return () => window.clearTimeout(timer);
  }, [activeCoverSrc, isLoaded]);

  const expectsCover = Boolean(folder.coverImageUrl || folder.heroBackdropUrl);
  const isStagnant =
    exhausted ||
    isStalled ||
    (expectsCover && !hasCover) ||
    cover.status === 'error';

  const handleStagnantRetry = useCallback(
    (_nonce: string, meta?: { isForceAll?: boolean }) => {
      setCandidateIdx(0);
      setExhausted(false);
      setIsStalled(false);
      setIsLoaded(false);
      if (!meta?.isForceAll) {
        const urls = [folder.coverImageUrl, folder.heroBackdropUrl].filter(Boolean);
        if (urls.length > 0) {
          void revalidateDynamicCovers(urls, { force: true });
        }
      }
    },
    [folder.coverImageUrl, folder.heroBackdropUrl]
  );

  useStagnantPosterRetry(
    isStagnant,
    handleStagnantRetry,
    `${folder.id}|${folder.coverImageUrl || ''}|${cover.src}`
  );

  const { glowRef, glowStyle } = usePosterColorGlow<HTMLButtonElement>({
    src: activeCoverSrc,
    fallbackSrc: folder.heroBackdropUrl || folder.coverImageUrl
  });

  const handleCoverError = () => {
    if (activeOriginalUrl && activeCoverSrc.includes('/api/xperience/cover-image')) {
      markDynamicCoverError(activeOriginalUrl);
    }
    setIsLoaded(false);
    if (candidateIdx + 1 < candidates.length) {
      setCandidateIdx(prev => prev + 1);
    } else {
      setExhausted(true);
    }
  };

  const handleCoverLoad = () => {
    setIsLoaded(true);
    setIsStalled(false);
    if (activeOriginalUrl) {
      markDynamicCoverLoaded(activeOriginalUrl);
    }
  };

  return (
    <button
      ref={glowRef}
      type="button"
      onClick={onOpen}
      aria-label={folder.title}
      title={folder.title}
      data-poster-stagnant={isStagnant ? 'true' : undefined}
      style={glowStyle}
      className="group relative block w-full text-left rounded-xl sm:rounded-2xl bg-[#0c0d12] border poster-glow-boundary overflow-hidden transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 cursor-pointer"
    >
      <div className="relative w-full aspect-video bg-[#11131a] overflow-hidden">
        {hasCover ? (
          <img
            ref={imgRef}
            src={activeCoverSrc}
            alt={folder.title}
            data-poster-managed="true"
            data-poster-stagnant={isStagnant ? 'true' : undefined}
            loading="lazy"
            referrerPolicy="no-referrer"
            onLoad={handleCoverLoad}
            onError={handleCoverError}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#161822] via-[#0e1017] to-[#08090d] p-5">
            {folder.coverEmoji ? (
              <span className="text-4xl mb-2" aria-hidden="true">
                {folder.coverEmoji}
              </span>
            ) : (
              <FolderOpen className="w-9 h-9 text-amber-400/80 mb-2" />
            )}
            <span className="text-base sm:text-lg font-bold font-display text-white text-center line-clamp-2">
              {folder.title}
            </span>
          </div>
        )}

        {hasCover && !folder.hideTitle && (
          <>
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent pointer-events-none"
            />
            <div className="absolute bottom-3.5 left-4 right-4 pointer-events-none">
              <h3 className="text-base sm:text-lg font-bold font-display text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)] truncate">
                {folder.title}
              </h3>
            </div>
          </>
        )}
      </div>
    </button>
  );
};

export const FolderTile = FolderCard;
