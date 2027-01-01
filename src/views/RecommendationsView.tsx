import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  RefreshCw,
  Check,
  Plus,
  ChevronLeft,
  ChevronRight,
  Sparkles
} from 'lucide-react';
import { RecommendationItem, TrackingRecord, NormalizedMediaStub } from '../types/index.js';
import { api, withPosterRefreshParam } from '../services/api.js';
import { usePosterRefreshToken, useStagnantPosterRetry } from '../hooks/usePosterRefreshToken.js';
import { usePosterUrlPattern } from '../hooks/usePosterUrlPattern.js';
import {
  buildPosterFromPattern,
  getTmdbPosterForOrientation
} from '../utils/posterPattern.js';
import { PosterGlowFrame } from '../components/common/PosterGlowFrame.js';
import { useRouter } from '../router/index.js';

interface RecommendationSection {
  id: string;
  title: string;
  subtitle: string;
  items: RecommendationItem[];
  catalogRef?: {
    type: 'movie' | 'series';
    catalogId: string;
  };
}

interface RecommendationsViewProps {
  trackingMap: Record<string, TrackingRecord>;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite', media: NormalizedMediaStub) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
}

interface ShelfCardProps {
  item: RecommendationItem;
  track?: TrackingRecord;
  posterRefreshToken: string;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite', media: NormalizedMediaStub) => void;
}

const RecommendationShelfCard: React.FC<ShelfCardProps> = ({
  item,
  track,
  posterRefreshToken,
  onSelectMedia,
  onQuickAction
}) => {
  const inWatchlist = track?.status === 'plan_to_watch';
  const isWatched = track?.status === 'watched';
  const { pattern, isCustom, orientation } = usePosterUrlPattern();
  const [stagnantRetryNonce, setStagnantRetryNonce] = useState<string>('');
  const effectiveRefreshToken = stagnantRetryNonce
    ? `${posterRefreshToken}-${stagnantRetryNonce}`
    : posterRefreshToken;
  const isLandscape = orientation === 'landscape';
  const targetShape = isLandscape ? 'landscape' : 'portrait';

  const patternUrl = isCustom
    ? buildPosterFromPattern(
        pattern,
        {
          id: item.id,
          mediaType: item.mediaType,
          tmdbId: item.tmdbId,
          imdbId: item.imdbId
        },
        targetShape
      )
    : null;
  const customPrimary = patternUrl ? withPosterRefreshParam(patternUrl, effectiveRefreshToken) : '';
  const rawFallback = getTmdbPosterForOrientation(item, orientation);
  const refreshedRawFallback = rawFallback ? withPosterRefreshParam(rawFallback, effectiveRefreshToken) : '';
  const displaySrc = customPrimary || refreshedRawFallback;

  const [imgStage, setImgStage] = useState<'primary' | 'raw' | 'empty'>(
    displaySrc ? 'primary' : 'empty'
  );
  const [isLoaded, setIsLoaded] = useState(false);
  const [isStalled, setIsStalled] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setImgStage(displaySrc ? 'primary' : 'empty');
    setIsLoaded(false);
    setIsStalled(false);
  }, [displaySrc, refreshedRawFallback, effectiveRefreshToken]);

  const activeSrc =
    imgStage === 'primary'
      ? displaySrc
      : imgStage === 'raw'
      ? refreshedRawFallback
      : '';

  useEffect(() => {
    if (!activeSrc || isLoaded || imgStage === 'empty' || typeof window === 'undefined') return;
    const timer = window.setTimeout(() => {
      const el = imgRef.current;
      if (!el) return;
      if (el.complete && el.naturalWidth > 0) {
        setIsLoaded(true);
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
  }, [activeSrc, isLoaded, imgStage]);

  const isStagnant = imgStage !== 'primary' || isStalled || !activeSrc;

  const handleStagnantRetry = useCallback((nonce: string) => {
    setImgStage('primary');
    setIsLoaded(false);
    setIsStalled(false);
    setStagnantRetryNonce(nonce);
  }, []);

  useStagnantPosterRetry(
    isStagnant,
    handleStagnantRetry,
    `${item.id}|${posterRefreshToken}|${pattern}`
  );

  const handleImgError = () => {
    if (imgStage === 'primary' && refreshedRawFallback && refreshedRawFallback !== displaySrc) {
      setImgStage('raw');
      setIsLoaded(false);
    } else {
      setImgStage('empty');
    }
  };

  return (
    <div
      data-poster-stagnant={isStagnant ? 'true' : undefined}
      className={`group relative ${
        isLandscape
          ? 'w-[228px] sm:w-[264px] md:w-[300px] lg:w-[330px]'
          : 'w-[144px] sm:w-[172px] md:w-[196px] lg:w-[214px]'
      } shrink-0 snap-start`}
    >
      <PosterGlowFrame
        src={displaySrc}
        fallbackSrc={refreshedRawFallback}
        className={`relative ${
          isLandscape ? 'aspect-video' : 'aspect-[2/3]'
        } w-full rounded-2xl overflow-hidden bg-zinc-950 backdrop-blur-md group-hover:-translate-y-1`}
      >
        <button
          type="button"
          title={item.title}
          aria-label={`View details for ${item.title}`}
          onClick={() => onSelectMedia(item)}
          className="absolute inset-0 z-10 w-full h-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 rounded-2xl bg-transparent"
        />

        {activeSrc ? (
          <>
            {!isLoaded && (
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-br from-zinc-800/70 via-zinc-900 to-zinc-950 animate-pulse pointer-events-none"
              />
            )}
            <img
              ref={imgRef}
              src={activeSrc}
              alt=""
              data-poster-managed="true"
              data-poster-stagnant={isStagnant ? 'true' : undefined}
              loading="lazy"
              referrerPolicy="no-referrer"
              onLoad={() => {
                setIsLoaded(true);
                setIsStalled(false);
              }}
              onError={handleImgError}
              className={`w-full h-full object-cover group-hover:scale-105 transition-[transform,opacity] duration-500 pointer-events-none ${
                isLoaded ? 'opacity-100' : 'opacity-0'
              }`}
            />
          </>
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-zinc-800/80 via-zinc-900 to-zinc-950 pointer-events-none" aria-hidden="true" />
        )}

        {((isLandscape && !customPrimary) || !isLoaded || imgStage === 'empty') && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-3 pt-6 pb-2.5">
            <p className="text-xs sm:text-[13px] font-semibold text-white truncate drop-shadow-sm">
              {item.title}
            </p>
            {item.year && (
              <p className="text-[10px] font-mono text-zinc-300/90 tabular-nums">
                {item.year}
              </p>
            )}
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none" />

        <div
          className="absolute inset-x-2.5 bottom-2.5 z-20 flex items-center justify-end gap-1.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-200 pointer-events-none"
        >
          <button
            type="button"
            onClick={e => {
              e.stopPropagation();
              onQuickAction('toggle-watchlist', item);
            }}
            title={inWatchlist ? 'Remove from Watchlist' : 'Add to Watchlist'}
            aria-label={inWatchlist ? `Remove ${item.title} from Watchlist` : `Add ${item.title} to Watchlist`}
            className={`pointer-events-auto w-7 h-7 rounded-full flex items-center justify-center border transition-colors cursor-pointer backdrop-blur-md ${
              inWatchlist
                ? 'bg-white text-black border-white'
                : 'bg-black/75 hover:bg-black text-stone-200 border-white/15'
            }`}
          >
            {inWatchlist ? <Check className="w-3.5 h-3.5 stroke-[2.5]" /> : <Plus className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={e => {
              e.stopPropagation();
              onQuickAction('toggle-watched', item);
            }}
            title={isWatched ? 'Marked Watched' : 'Mark as Watched'}
            aria-label={isWatched ? `${item.title} watched` : `Mark ${item.title} as watched`}
            className={`pointer-events-auto w-7 h-7 rounded-full flex items-center justify-center border transition-colors cursor-pointer backdrop-blur-md ${
              isWatched
                ? 'bg-white text-black border-white'
                : 'bg-black/75 hover:bg-black text-stone-200 border-white/15'
            }`}
          >
            <Check className="w-3.5 h-3.5 stroke-[2.5]" />
          </button>
        </div>
      </PosterGlowFrame>
    </div>
  );
};

interface ShelfRowProps {
  section: RecommendationSection;
  trackingMap: Record<string, TrackingRecord>;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite', media: NormalizedMediaStub) => void;
  onSeeAll: (section: RecommendationSection) => void;
}

const RecommendationShelfRow: React.FC<ShelfRowProps> = ({
  section,
  trackingMap,
  onSelectMedia,
  onQuickAction,
  onSeeAll
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const posterRefreshToken = usePosterRefreshToken();

  const scrollByAmount = (dir: -1 | 1) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(el.clientWidth * 0.78, 320), behavior: 'smooth' });
  };

  if (!section.items.length) return null;

  return (
    <section className="flex flex-col gap-3.5">
      <div className="flex flex-col gap-1.5 sm:gap-2">
        <div className="flex items-end justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold font-display text-white tracking-tight truncate">
              {section.title}
            </h2>
            {section.subtitle && (
              <p className="text-xs text-stone-400 truncate mt-0.5">{section.subtitle}</p>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {section.catalogRef && (
              <button
                type="button"
                onClick={() => onSeeAll(section)}
                className="min-h-[36px] px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-semibold text-stone-300 hover:text-white inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                <span>See All</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
            <div className="hidden sm:flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => scrollByAmount(-1)}
                aria-label={`Scroll ${section.title} left`}
                className="w-8 h-8 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.08] text-stone-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollByAmount(1)}
                aria-label={`Scroll ${section.title} right`}
                className="w-8 h-8 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.08] text-stone-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="flex gap-3.5 sm:gap-4 overflow-x-auto py-3.5 px-2.5 snap-x snap-mandatory scrollbar-none"
      >
        {section.items.map(item => (
          <RecommendationShelfCard
            key={`${section.id}-${item.id}`}
            item={item}
            track={trackingMap[item.id]}
            posterRefreshToken={posterRefreshToken}
            onSelectMedia={onSelectMedia}
            onQuickAction={onQuickAction}
          />
        ))}
      </div>
    </section>
  );
};

export const RecommendationsView: React.FC<RecommendationsViewProps> = ({
  trackingMap,
  onSelectMedia,
  onQuickAction
}) => {
  const { navigate } = useRouter();
  const [sections, setSections] = useState<RecommendationSection[]>([]);
  const [tasteNote, setTasteNote] = useState<string>('');
  const [mediaTypeFilter, setMediaTypeFilter] = useState<'all' | 'movie' | 'tv'>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const loadRecommendations = useCallback(
    async (opts?: { refresh?: boolean; mediaType?: 'all' | 'movie' | 'tv' }) => {
      const isRefreshAction = Boolean(opts?.refresh);
      const targetType = opts?.mediaType ?? mediaTypeFilter;
      if (isRefreshAction) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }

      try {
        const data = await api.getRecommendations({
          mediaType: targetType,
          refresh: isRefreshAction
        });
        const nextSections = (data.sections || []).filter(sec => sec.items && sec.items.length > 0);
        if (nextSections.length === 0 && Array.isArray(data.recommendations) && data.recommendations.length > 0) {
          nextSections.push({
            id: 'for-you-top-picks',
            title: 'AI Picks For You',
            subtitle: 'Personalized recommendations matched to your watch activity',
            items: data.recommendations
          });
        }
        setSections(nextSections);
        setTasteNote(data.tasteProfile?.aiCuratorNote || '');
      } catch (e) {
        console.error('[For You] Error loading recommendations:', e);
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [mediaTypeFilter]
  );

  useEffect(() => {
    loadRecommendations({ mediaType: mediaTypeFilter });
  }, [loadRecommendations, mediaTypeFilter]);

  const handleSeeAllSection = useCallback(
    (section: RecommendationSection) => {
      if (!section.catalogRef) return;
      const path = `/see-all/xperience/${section.catalogRef.type}/${encodeURIComponent(section.catalogRef.catalogId)}`;
      const payload = {
        path,
        title: section.title,
        subtitle: section.subtitle,
        items: section.items,
        backTo: '/recommendations'
      };
      try {
        sessionStorage.setItem('pineapple_see_all_context', JSON.stringify(payload));
      } catch {}
      navigate(path, { state: payload });
    },
    [navigate]
  );

  return (
    <div className="min-h-screen bg-transparent text-white flex flex-col pb-24 w-full">
      <div className="flex flex-col py-6 sm:py-8 px-4 sm:px-8 max-w-7xl mx-auto w-full gap-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
          <div className="space-y-1 min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold font-display text-white tracking-tight">
              For You
            </h1>
            <p className="text-xs sm:text-sm text-stone-400">
              {tasteNote || 'AI Recommendations, Because You Watched & Personalized Picks'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div
              role="tablist"
              aria-label="Filter recommendations by media type"
              className="inline-flex items-center p-1 rounded-xl bg-white/[0.04] border border-white/[0.08]"
            >
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'movie', label: 'Movies' },
                  { id: 'tv', label: 'Series' }
                ] as const
              ).map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={mediaTypeFilter === tab.id}
                  onClick={() => setMediaTypeFilter(tab.id)}
                  className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    mediaTypeFilter === tab.id
                      ? 'bg-white text-zinc-950 font-bold'
                      : 'text-stone-300 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => loadRecommendations({ refresh: true, mediaType: mediaTypeFilter })}
              disabled={isLoading || isRefreshing}
              aria-label="Refresh For You recommendations"
              className="min-h-[40px] px-3.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] disabled:opacity-60 text-stone-200 hover:text-white text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading || isRefreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="flex flex-col gap-8">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="flex flex-col gap-3">
                <div className="h-6 w-56 rounded-lg bg-white/[0.06] animate-pulse" />
                <div className="flex gap-4 overflow-hidden">
                  {Array.from({ length: 6 }).map((__, j) => (
                    <div
                      key={j}
                      className="w-[144px] sm:w-[172px] md:w-[196px] aspect-[2/3] shrink-0 rounded-2xl bg-white/[0.04] animate-pulse"
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : sections.length > 0 ? (
          <div className="flex flex-col gap-9">
            {sections.map(section => (
              <RecommendationShelfRow
                key={section.id}
                section={section}
                trackingMap={trackingMap}
                onSelectMedia={onSelectMedia}
                onQuickAction={onQuickAction}
                onSeeAll={handleSeeAllSection}
              />
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-20 text-center bg-white/[0.02] rounded-2xl border border-white/[0.07] p-8">
            <Sparkles className="w-10 h-10 text-stone-600 mb-3 stroke-[1.5]" />
            <h3 className="text-base font-semibold text-white mb-1">No recommendations available</h3>
            <p className="text-xs sm:text-sm text-stone-400 max-w-sm mb-5">
              Watch or track titles to generate AI recommendations and personalized catalogs here.
            </p>
            <button
              type="button"
              onClick={() => loadRecommendations({ refresh: true, mediaType: mediaTypeFilter })}
              className="min-h-[40px] px-4 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-bold transition-colors cursor-pointer"
            >
              Refresh
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
