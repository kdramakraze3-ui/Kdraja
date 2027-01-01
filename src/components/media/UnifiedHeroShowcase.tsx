import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Play,
  Plus,
  Check,
  Info,
  Star,
  SlidersHorizontal,
  Clapperboard,
  ChevronLeft,
  ChevronRight,
  Square
} from 'lucide-react';
import { NormalizedMediaStub, TrackingRecord } from '../../types/index.js';
import { BackdropTrailerPlayer } from '../common/BackdropTrailerPlayer.js';
import { HeroBackdropImage } from '../home/HeroBackdropImage.js';
import { usePosterUrlPattern } from '../../hooks/usePosterUrlPattern.js';
import { useHeroSlider } from '../../hooks/useHeroSlider.js';
import { preloadAdjacentHeroArtwork } from '../../utils/heroArtworkCache.js';
import { hasManualPosterRefreshNonce, withPosterRefreshParam } from '../../services/api.js';
import { usePosterRefreshToken } from '../../hooks/usePosterRefreshToken.js';

export interface UnifiedHeroSlide {
  media: NormalizedMediaStub;
  listLabel: string;
  rankNumber?: number;
}

interface UnifiedHeroShowcaseProps {
  slides: UnifiedHeroSlide[];
  trackingMap: Record<string, TrackingRecord>;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onWatchNow?: (media: NormalizedMediaStub) => void;
  onQuickAction: (
    action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite',
    media: NormalizedMediaStub
  ) => void;
  ariaLabel?: string;
  topBarLeft?: React.ReactNode;
  topBarRight?: React.ReactNode;
  brandBadge?: React.ReactNode;
  fallbackBackdropUrl?: string;
  fallbackEyebrow?: string;
  fallbackTitle?: string;
  fallbackSubtitle?: string;
  onOpenHeroPicker?: () => void;
  heroCustomCount?: number;
  heroPickerTitle?: string;
  heroPickerLabel?: string;
  activeFilterCount?: number;
  autoAdvanceMs?: number;
  paused?: boolean;
  isLoading?: boolean;
}

const STABLE_HERO_NEUTRAL_VARS = {
  '--hero-boundary-border': 'rgba(255, 255, 255, 0.22)',
  '--hero-boundary-glow': 'rgba(255, 255, 255, 0.12)',
  '--hero-boundary-secondary': 'rgba(180, 195, 235, 0.14)',
  '--accent-glow': 'rgba(255, 255, 255, 0.10)',
  '--accent-secondary-glow': 'rgba(180, 195, 235, 0.12)',
  '--accent-pineapple': '#ffffff',
  '--accent-pineapple-bright': '#f4f4f5',
  '--accent-gold': '#f4f4f5'
} as React.CSSProperties;

function isLikelyPosterOrBakedArt(url?: string, customHost?: string): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  if (
    /\/api\/(?:poster|thumbnail|thumb)\//i.test(lower) ||
    /pictorium|ratingposterdb|rpdb|top-streaming|posterdb/i.test(lower) ||
    /images\.metahub\.space\/poster\//i.test(lower) ||
    /xperience-app\.com\/.*(?:poster|thumb)/i.test(lower)
  ) {
    return true;
  }
  if (customHost && lower.includes(customHost)) {
    return true;
  }
  return false;
}

export const UnifiedHeroShowcase: React.FC<UnifiedHeroShowcaseProps> = ({
  slides,
  trackingMap,
  onSelectMedia,
  onWatchNow,
  onQuickAction,
  ariaLabel = 'Featured Showcase',
  topBarLeft,
  topBarRight,
  brandBadge,
  fallbackBackdropUrl,
  fallbackEyebrow,
  fallbackTitle,
  fallbackSubtitle,
  onOpenHeroPicker,
  heroCustomCount = 0,
  heroPickerTitle = 'Customize Hero slides',
  heroPickerLabel = 'Hero Catalogs',
  activeFilterCount = 0,
  autoAdvanceMs = 0,
  paused = false,
  isLoading = false
}) => {
  const { pattern, isCustom } = usePosterUrlPattern();
  const [isTrailerOpen, setIsTrailerOpen] = useState(false);
  const [failedLogoUrls, setFailedLogoUrls] = useState<Record<string, boolean>>({});
  const slidesRef = useRef(slides);
  slidesRef.current = slides;

  const slidesSignature = useMemo(() => slides.map(s => s.media.id).join('|'), [slides]);

  const {
    containerRef,
    trackRef,
    activeIndex,
    slideDirection,
    isDragging,
    trackStyle,
    goTo,
    next,
    prev,
    consumeDidDrag,
    sectionProps
  } = useHeroSlider({
    slideCount: slides.length,
    resetKey: slidesSignature,
    autoAdvanceMs,
    paused: paused || isTrailerOpen,
    wrapClones: slides.length > 1
  });

  const trackSlides = useMemo(() => {
    if (slides.length <= 1) {
      return slides.map((slide, idx) => ({ slide, realIdx: idx, slotKey: `${slide.media.id}-${idx}` }));
    }
    const lastIdx = slides.length - 1;
    return [
      { slide: slides[lastIdx], realIdx: lastIdx, slotKey: `clone-head-${slides[lastIdx].media.id}-${lastIdx}` },
      ...slides.map((slide, idx) => ({ slide, realIdx: idx, slotKey: `${slide.media.id}-${idx}` })),
      { slide: slides[0], realIdx: 0, slotKey: `clone-tail-${slides[0].media.id}-0` }
    ];
  }, [slides]);

  const activeSlide = slides.length > 0 ? slides[activeIndex] || slides[0] : null;
  const item = activeSlide?.media || null;

  useEffect(() => {
    setIsTrailerOpen(false);
  }, [item?.id]);

  const posterPatternHost = useMemo(() => {
    if (!isCustom || !pattern) return '';
    try {
      return new URL(pattern.replace(/\{[^}]+\}/g, 'x')).hostname.toLowerCase();
    } catch {
      return '';
    }
  }, [isCustom, pattern]);

  const pickCleanBackdrop = useCallback(
    (...urls: Array<string | undefined>) =>
      urls.find(u => Boolean(u && !isLikelyPosterOrBakedArt(u, posterPatternHost))),
    [posterPatternHost]
  );

  const posterRefreshToken = usePosterRefreshToken();

  // Direction-aware preloading & decoding of adjacent hero backdrops and clearlogos
  useEffect(() => {
    const currentSlides = slidesRef.current;
    if (currentSlides.length === 0) return;

    const shouldStamp = hasManualPosterRefreshNonce();
    const stamp = (u?: string) =>
      u && shouldStamp ? withPosterRefreshParam(u, posterRefreshToken) : u;

    const controller = new AbortController();
    preloadAdjacentHeroArtwork(
      currentSlides,
      activeIndex,
      slideDirection,
      slide => {
        const m = slide.media;
        const primary =
          pickCleanBackdrop(
            m.nativeBackdropUrl,
            m.backdropUrl && m.backdropUrl !== m.posterUrl ? m.backdropUrl : undefined,
            m.backdropUrl,
            m.posterUrl
          ) ||
          fallbackBackdropUrl;
        const fallback =
          pickCleanBackdrop(m.nativeBackdropUrl, m.backdropUrl, m.posterUrl, fallbackBackdropUrl);
        return [stamp(primary), stamp(fallback), stamp(m.logoUrl)];
      },
      controller.signal
    );

    return () => {
      controller.abort();
    };
  }, [slidesSignature, activeIndex, slideDirection, fallbackBackdropUrl, pickCleanBackdrop, posterRefreshToken]);

  const activeLogoUrl = item?.logoUrl;
  const isLogoFailed = Boolean(activeLogoUrl && failedLogoUrls[activeLogoUrl]);

  const markLogoFailed = useCallback((url?: string) => {
    if (!url) return;
    setFailedLogoUrls(prevState => (prevState[url] ? prevState : { ...prevState, [url]: true }));
  }, []);

  const tracking = item ? trackingMap[item.id] : undefined;
  const inWatchlist = tracking?.status === 'plan_to_watch';
  const isWatched = tracking?.status === 'watched';

  const synopsis = item?.overview
    ? item.overview.length > 195
      ? `${item.overview.slice(0, 195).replace(/\s+\S*$/, '')}…`
      : item.overview
    : '';

  const genresText = (item?.genres || []).slice(0, 3).join(' · ');
  const hasTopBar = Boolean(topBarLeft || topBarRight || onOpenHeroPicker);
  const backdropSrc =
    pickCleanBackdrop(item?.nativeBackdropUrl, item?.backdropUrl, fallbackBackdropUrl) ||
    fallbackBackdropUrl ||
    item?.nativePosterUrl ||
    item?.posterUrl;
  const hasMultipleSlides = slides.length > 1;

  return (
    <div className="relative isolate w-full px-0 sm:px-6 pt-0 sm:pt-2.5 pb-2 sm:pb-3">
      {/* Subtle Neutral Ambient Rim Attached to Hero Stage (tablet/desktop) */}
      <div
        aria-hidden="true"
        style={STABLE_HERO_NEUTRAL_VARS}
        className="hidden sm:block pointer-events-none absolute inset-x-7 -top-2 -bottom-3 rounded-[36px] hero-bleed-glow -z-10"
      />

      <section
        ref={containerRef}
        aria-label={ariaLabel}
        aria-roledescription={hasMultipleSlides ? 'carousel' : undefined}
        tabIndex={hasMultipleSlides ? 0 : undefined}
        style={STABLE_HERO_NEUTRAL_VARS}
        {...sectionProps}
        className={`group relative w-full p-0 sm:p-3 rounded-none sm:rounded-[32px] sm:hero-glass-shell sm:hero-glow-boundary overflow-hidden select-none focus:outline-none ${
          hasMultipleSlides ? (isDragging ? 'cursor-grabbing touch-pan-y' : 'cursor-grab touch-pan-y') : ''
        }`}
      >
        {/* Lightweight Static Frosted Glass Ambient Layer (tablet/desktop) */}
        <div
          aria-hidden="true"
          className="hidden sm:block pointer-events-none absolute inset-0 hero-frosted-stage opacity-80"
        />
        <div
          aria-hidden="true"
          className="hidden sm:block pointer-events-none absolute inset-0 bg-gradient-to-b from-white/[0.06] via-black/15 to-black/40"
        />

        <div className="relative w-full min-h-[390px] sm:min-h-[500px] md:min-h-[560px] lg:min-h-[620px] rounded-none sm:rounded-[22px] overflow-hidden sm:hero-glass-viewport border-0 border-b border-white/[0.08] sm:border sm:border-white/[0.18] bg-[#07080d] flex flex-col justify-between">
          {/* Full-Bleed Edge-to-Edge Photographic Backdrop Track */}
          {slides.length > 0 ? (
            <div aria-hidden="true" className="absolute inset-0 overflow-hidden z-0 [contain:layout_paint] [transform:translate3d(0,0,0)]">
              <div ref={trackRef} className="flex w-full h-full will-change-transform" style={trackStyle}>
                {trackSlides.map(({ slide, realIdx, slotKey }) => {
                  const m = slide.media;
                  const slideBackdrop =
                    pickCleanBackdrop(
                      m.nativeBackdropUrl,
                      m.backdropUrl && m.backdropUrl !== m.posterUrl ? m.backdropUrl : undefined,
                      m.backdropUrl,
                      m.posterUrl
                    ) ||
                    fallbackBackdropUrl;
                  const slideFallback =
                    pickCleanBackdrop(
                      m.nativeBackdropUrl,
                      m.backdropUrl,
                      m.posterUrl,
                      fallbackBackdropUrl
                    );
                  const prevIdx = (activeIndex - 1 + slides.length) % slides.length;
                  const nextIdx = (activeIndex + 1) % slides.length;
                  const isNearActive = realIdx === activeIndex || realIdx === prevIdx || realIdx === nextIdx;
                  return (
                    <div
                      key={slotKey}
                      className="relative min-w-full w-full h-full flex-none overflow-hidden [contain:layout_paint]"
                    >
                      {slideBackdrop ? (
                        <HeroBackdropImage
                          src={slideBackdrop}
                          fallbackSrc={slideFallback}
                          alt={m.title}
                          priority={isNearActive}
                          className="brightness-[1.06] contrast-[1.04]"
                        />
                      ) : (
                        <div className="w-full h-full bg-gradient-to-br from-zinc-900 via-[var(--bg-surface)] to-[var(--bg-canvas)]" />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : backdropSrc ? (
            <div aria-hidden="true" className="absolute inset-0 overflow-hidden z-0">
              <HeroBackdropImage
                src={backdropSrc}
                fallbackSrc={fallbackBackdropUrl}
                alt={fallbackTitle || ariaLabel}
                priority
                className="brightness-[1.06] contrast-[1.04]"
              />
            </div>
          ) : (
            <div
              aria-hidden="true"
              className="absolute inset-0 z-0 bg-gradient-to-br from-zinc-900 via-[var(--bg-surface)] to-[var(--bg-canvas)]"
            />
          )}

          {/* Smooth Netflix-style Directional Vignettes (keeps subjects crisp & bottom legible) */}
          <div
            aria-hidden="true"
            className="absolute inset-0 z-[1] pointer-events-none"
            style={{
              background:
                'linear-gradient(180deg, rgba(5,5,7,0.58) 0%, rgba(5,5,7,0.08) 22%, rgba(5,5,7,0.22) 48%, rgba(5,5,7,0.88) 78%, rgba(5,5,7,0.98) 100%)'
            }}
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 z-[1] pointer-events-none"
            style={{
              background:
                'linear-gradient(90deg, rgba(5,5,7,0.84) 0%, rgba(5,5,7,0.48) 38%, rgba(5,5,7,0.10) 70%, transparent 100%)'
            }}
          />
          <div aria-hidden="true" className="absolute inset-0 z-[1] hero-frosted-rim pointer-events-none" />

          {/* Minimal Floating Top Navigation / Breadcrumb Overlay */}
          {hasTopBar ? (
            <div className="relative z-20 px-4 sm:px-7 pt-3.5 sm:pt-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0 max-w-full overflow-x-auto no-scrollbar">
                {topBarLeft}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
                {topBarRight}
                {onOpenHeroPicker && (
                  <button
                    type="button"
                    onClick={onOpenHeroPicker}
                    title={heroPickerTitle}
                    aria-label={heroPickerLabel}
                    className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] min-w-[40px] sm:min-h-[36px] sm:min-w-0 px-0 sm:px-3 py-1.5 rounded-xl hero-frosted-chip text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      activeFilterCount > 0
                        ? 'border-white/55 text-white'
                        : 'hover:border-white/45 text-zinc-100'
                    }`}
                  >
                    <SlidersHorizontal className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-zinc-200" />
                    <span className="hidden sm:inline">{heroPickerLabel}</span>
                    {activeFilterCount > 0 && (
                      <span className="hidden sm:inline text-[11px] font-mono text-white tabular-nums">
                        · {activeFilterCount} {activeFilterCount === 1 ? 'Filter' : 'Filters'}
                      </span>
                    )}
                    {heroCustomCount > 0 && activeFilterCount === 0 && (
                      <span className="hidden sm:inline text-[11px] font-mono text-zinc-300 tabular-nums">
                        ({heroCustomCount})
                      </span>
                    )}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div />
          )}

          {/* Side Prev / Next Chevrons on Tablet/Desktop */}
          {hasMultipleSlides && !isTrailerOpen && (
            <>
              <button
                type="button"
                onClick={prev}
                aria-label="Previous featured title"
                className="hidden md:flex absolute left-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full hero-frosted-chip text-white/90 hover:text-white items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-all duration-200 hover:scale-105 active:scale-95 cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={next}
                aria-label="Next featured title"
                className="hidden md:flex absolute right-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full hero-frosted-chip text-white/90 hover:text-white items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-all duration-200 hover:scale-105 active:scale-95 cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </>
          )}

          {/* Foreground Editorial Meta + Integrated Action Bar */}
          <div className="relative z-10 w-full px-4 sm:px-8 md:px-16 pt-12 sm:pt-20 pb-4 sm:pb-7 flex flex-col gap-3 sm:gap-4">
            {item && activeSlide ? (
              <div className="flex flex-col items-start gap-2 sm:gap-2.5 max-w-xl lg:max-w-2xl min-w-0 w-full">
                {brandBadge && <div className="mb-0.5">{brandBadge}</div>}

                {/* Unboxed Meta Strip (single line on mobile) */}
                <div className="flex items-center flex-nowrap sm:flex-wrap gap-x-1.5 sm:gap-x-2.5 gap-y-1 w-full overflow-hidden text-[11px] sm:text-xs font-mono uppercase tracking-[0.06em] sm:tracking-[0.09em] text-zinc-100 tabular-nums drop-shadow-[0_2px_8px_rgba(0,0,0,0.92)]">
                  {onOpenHeroPicker ? (
                    <button
                      type="button"
                      onClick={onOpenHeroPicker}
                      title="Customize hero catalogs on this page"
                      className="text-white hover:text-zinc-200 font-bold underline-offset-4 hover:underline cursor-pointer text-left transition-colors truncate min-w-0 shrink"
                    >
                      {activeSlide.listLabel}
                      {activeSlide.rankNumber ? ` #${activeSlide.rankNumber}` : ''}
                    </button>
                  ) : (
                    <span className="text-white font-bold truncate min-w-0 shrink">
                      {activeSlide.listLabel}
                      {activeSlide.rankNumber ? ` #${activeSlide.rankNumber}` : ''}
                    </span>
                  )}
                  <span aria-hidden="true" className="text-white/40 shrink-0">·</span>
                  <span className="shrink-0">{item.mediaType === 'tv' ? 'Series' : 'Film'}</span>
                  {item.year && (
                    <>
                      <span aria-hidden="true" className="text-white/40 shrink-0">·</span>
                      <span className="shrink-0">{item.year}</span>
                    </>
                  )}
                  {item.voteAverage > 0 && (
                    <>
                      <span aria-hidden="true" className="text-white/40 shrink-0">·</span>
                      <span className="inline-flex items-center gap-1 text-zinc-100 font-bold shrink-0">
                        <Star className="w-3 h-3 sm:w-3.5 sm:h-3.5 fill-current" />
                        {item.voteAverage.toFixed(1)}
                      </span>
                    </>
                  )}
                  {genresText && (
                    <>
                      <span aria-hidden="true" className="text-white/40 hidden sm:inline">·</span>
                      <span className="hidden sm:inline text-zinc-200 normal-case tracking-normal font-sans font-medium">
                        {genresText}
                      </span>
                    </>
                  )}
                </div>

                {/* Official Clearlogo or Display Title (wrapped in accessible native button) */}
                <button
                  type="button"
                  aria-label={`View details for ${item.title}`}
                  onClick={() => {
                    if (consumeDidDrag()) return;
                    onSelectMedia(item);
                  }}
                  className="text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 rounded-lg"
                >
                  {activeLogoUrl && !isLogoFailed ? (
                    <img
                      src={activeLogoUrl}
                      alt={item.title}
                      draggable={false}
                      referrerPolicy="no-referrer"
                      onError={() => markLogoFailed(activeLogoUrl)}
                      className="max-h-14 sm:max-h-24 md:max-h-28 w-auto max-w-[240px] sm:max-w-[380px] md:max-w-[440px] object-contain object-left drop-shadow-[0_6px_22px_rgba(0,0,0,0.9)] transition-transform duration-200 hover:scale-[1.015]"
                    />
                  ) : (
                    <h1 className="text-3xl sm:text-5xl md:text-6xl font-black font-display text-[#fafaf5] tracking-tight leading-[1.02] text-balance drop-shadow-[0_4px_24px_rgba(0,0,0,0.95)] hover:text-white transition-colors line-clamp-2">
                      {item.title}
                    </h1>
                  )}
                </button>

                {/* Concise Overview */}
                {synopsis && (
                  <p className="text-[13px] sm:text-base md:text-lg font-medium text-stone-200 leading-snug sm:leading-relaxed max-w-xl line-clamp-2 sm:line-clamp-3 drop-shadow-[0_2px_12px_rgba(0,0,0,0.9)]">
                    {synopsis}
                  </p>
                )}
              </div>
            ) : (
              <div className="flex flex-col items-start gap-2 sm:gap-2.5 max-w-xl lg:max-w-2xl min-w-0">
                {brandBadge && <div className="mb-0.5">{brandBadge}</div>}
                {fallbackEyebrow && (
                  <div className="text-[11px] sm:text-xs font-mono uppercase tracking-[0.12em] text-[var(--accent-pineapple)] font-semibold drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
                    {fallbackEyebrow}
                  </div>
                )}
                {fallbackTitle ? (
                  <h1 className="text-2xl sm:text-4xl md:text-[2.75rem] lg:text-[3.2rem] font-extrabold font-display text-[#fafaf5] tracking-tight leading-[1.05] text-balance drop-shadow-[0_4px_22px_rgba(0,0,0,0.9)]">
                    {fallbackTitle}
                  </h1>
                ) : isLoading ? (
                  <div className="h-12 w-72 rounded-xl bg-white/10" />
                ) : null}
                {fallbackSubtitle ? (
                  <p className="text-xs sm:text-sm md:text-[15px] text-stone-200/95 leading-relaxed max-w-xl line-clamp-2 drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
                    {fallbackSubtitle}
                  </p>
                ) : isLoading ? (
                  <div className="h-5 w-96 max-w-full rounded bg-white/10" />
                ) : null}
              </div>
            )}

            {/* Seamless Bottom Action Row + Slide Indicators */}
            {(item || hasMultipleSlides) && (
              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2.5 sm:gap-3 pt-1">
                {item ? (
                  <div className="flex items-center flex-nowrap sm:flex-wrap gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => (onWatchNow ? onWatchNow(item) : onSelectMedia(item))}
                      className="inline-flex items-center justify-center gap-1.5 sm:gap-2 min-h-[44px] sm:min-h-[42px] px-4 sm:px-5 py-2 rounded-xl bg-white hover:bg-zinc-200 active:scale-[0.97] text-black text-xs sm:text-sm font-extrabold tracking-tight transition-all shadow-xl cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Play className="w-4 h-4 fill-current shrink-0" />
                      <span>Choose Sources</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onSelectMedia(item)}
                      aria-label={`Details for ${item.title}`}
                      title="Details"
                      className="inline-flex items-center justify-center gap-1.5 sm:gap-2 min-w-[44px] min-h-[44px] sm:min-h-[42px] sm:min-w-0 px-0 sm:px-4 py-2 rounded-xl bg-black/55 hover:bg-white/20 active:scale-[0.97] text-white text-xs sm:text-sm font-semibold border border-white/20 transition-all cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Info className="w-4 h-4 text-stone-100 shrink-0" />
                      <span className="hidden sm:inline">Details</span>
                    </button>

                    <button
                      type="button"
                      onClick={e => {
                        e.stopPropagation();
                        setIsTrailerOpen(prevOpen => !prevOpen);
                      }}
                      aria-label={isTrailerOpen ? 'Stop trailer' : 'Watch trailer'}
                      title={isTrailerOpen ? 'Stop trailer' : 'Trailer'}
                      className={`inline-flex items-center justify-center gap-1.5 sm:gap-2 min-w-[44px] min-h-[44px] sm:min-h-[42px] sm:min-w-0 px-0 sm:px-4 py-2 rounded-xl active:scale-[0.97] text-xs sm:text-sm font-semibold border transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                        isTrailerOpen
                          ? 'bg-white/20 hover:bg-white/30 border-white/50 text-white'
                          : 'bg-black/60 hover:bg-black/75 text-white border-white/18'
                      }`}
                    >
                      {isTrailerOpen ? (
                        <Square className="w-3.5 h-3.5 fill-current text-white shrink-0" />
                      ) : (
                        <Clapperboard className="w-4 h-4 text-zinc-200 shrink-0" />
                      )}
                      <span className="hidden sm:inline">{isTrailerOpen ? 'Stop' : 'Trailer'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onQuickAction('toggle-watchlist', item)}
                      aria-label={inWatchlist ? 'Remove from watchlist' : 'Add to watchlist'}
                      title={inWatchlist ? 'In My List' : 'Add to My List'}
                      className={`inline-flex items-center justify-center min-w-[44px] min-h-[44px] sm:min-h-[42px] sm:min-w-[42px] px-0 sm:px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-semibold active:scale-[0.97] transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                        inWatchlist || isWatched
                          ? 'bg-white/22 border-white/45 text-white hover:bg-white/30'
                          : 'bg-black/60 hover:bg-white/15 border-white/18 text-zinc-100'
                      }`}
                    >
                      {inWatchlist || isWatched ? (
                        <Check className="w-4 h-4 shrink-0" />
                      ) : (
                        <Plus className="w-4 h-4 shrink-0" />
                      )}
                      <span className="hidden sm:inline ml-1.5">
                        {inWatchlist ? 'My List' : isWatched ? 'Watched' : 'My List'}
                      </span>
                    </button>
                  </div>
                ) : (
                  <div />
                )}

                {hasMultipleSlides && (
                  <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0 sm:ml-auto pt-0.5 sm:pt-0">
                    <span className="text-[11px] font-mono text-zinc-300 tabular-nums whitespace-nowrap">
                      {String(activeIndex + 1).padStart(2, '0')} / {String(slides.length).padStart(2, '0')}
                    </span>

                    <div className="hidden md:flex items-center gap-1.5" role="tablist" aria-label="Featured slides">
                      {slides.map((s, idx) => {
                        const isSelected = idx === activeIndex;
                        return (
                          <button
                            key={`${s.media.id}-${idx}`}
                            type="button"
                            role="tab"
                            aria-selected={isSelected}
                            aria-label={`Slide ${idx + 1}: ${s.media.title}`}
                            onClick={() => goTo(idx)}
                            className={`h-1 rounded-full transition-all duration-200 cursor-pointer ${
                              isSelected
                                ? 'w-7 bg-white shadow-[0_0_8px_rgba(255,255,255,0.55)]'
                                : 'w-2 bg-white/30 hover:bg-white/60'
                            }`}
                          />
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={prev}
                        aria-label="Previous slide"
                        className="w-9 h-9 sm:w-8 sm:h-8 rounded-full bg-black/60 hover:bg-white/20 active:scale-95 border border-white/15 flex items-center justify-center text-white transition-all cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={next}
                        aria-label="Next slide"
                        className="w-9 h-9 sm:w-8 sm:h-8 rounded-full bg-black/60 hover:bg-white/20 active:scale-95 border border-white/15 flex items-center justify-center text-white transition-all cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
          {/* Inline Backdrop Trailer Popup (replaces backdrop artwork while active) */}
          {item && (
            <BackdropTrailerPlayer
              isOpen={isTrailerOpen}
              onClose={() => setIsTrailerOpen(false)}
              title={item.title}
              mediaType={item.mediaType === 'tv' ? 'tv' : 'movie'}
              mediaId={item.id}
              tmdbId={item.tmdbId}
              imdbId={item.imdbId}
              className="rounded-none sm:rounded-[22px]"
            />
          )}
        </div>
      </section>
    </div>
  );
};
