import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Play,
  Plus,
  Check,
  Info,
  Star,
  Clapperboard,
  ChevronLeft,
  ChevronRight,
  Square
} from 'lucide-react';
import { NormalizedMediaStub, TrackingRecord } from '../../types/index.js';
import { BackdropTrailerPlayer } from '../common/BackdropTrailerPlayer.js';
import { HeroBackdropImage } from './HeroBackdropImage.js';
import { STANDARD_NORMAL_PALETTE } from '../../utils/trendingTheme.js';
import { useHeroSlider } from '../../hooks/useHeroSlider.js';
import { preloadAdjacentHeroArtwork } from '../../utils/heroArtworkCache.js';
import { hasManualPosterRefreshNonce, withPosterRefreshParam } from '../../services/api.js';
import { usePosterRefreshToken } from '../../hooks/usePosterRefreshToken.js';

export interface HeroSlideItem {
  media: NormalizedMediaStub;
  listLabel: string;
  rankNumber?: number;
}

export interface ActivePosterGlowPayload {
  posterUrl: string;
  fallbackUrl?: string;
  primaryGlow: string;
  secondaryGlow: string;
  accentHex: string;
}

interface HeroShowcaseProps {
  slides: HeroSlideItem[];
  trackingMap: Record<string, TrackingRecord>;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onWatchNow?: (media: NormalizedMediaStub) => void;
  onQuickAction: (
    action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite',
    media: NormalizedMediaStub
  ) => void;
  onActivePosterGlowChange?: (payload: ActivePosterGlowPayload) => void;
}

const STABLE_HERO_NEUTRAL_VARS = {
  '--hero-boundary-border': 'rgba(255, 255, 255, 0.16)',
  '--hero-boundary-glow': 'rgba(255, 255, 255, 0.08)',
  '--hero-boundary-secondary': 'rgba(180, 195, 235, 0.12)',
  '--accent-glow': 'rgba(255, 255, 255, 0.08)',
  '--accent-secondary-glow': 'rgba(180, 195, 235, 0.12)',
  '--accent-pineapple': '#ffffff',
  '--accent-pineapple-bright': '#ffffff',
  '--accent-gold': '#ffffff'
} as React.CSSProperties;

export const HeroShowcase: React.FC<HeroShowcaseProps> = ({
  slides,
  trackingMap,
  onSelectMedia,
  onWatchNow,
  onQuickAction,
  onActivePosterGlowChange
}) => {
  const [isTrailerOpen, setIsTrailerOpen] = useState(false);
  const [failedLogoUrls, setFailedLogoUrls] = useState<Record<string, boolean>>({});
  const slidesRef = useRef(slides);
  slidesRef.current = slides;

  const onGlowRef = useRef(onActivePosterGlowChange);
  onGlowRef.current = onActivePosterGlowChange;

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
    autoAdvanceMs: 0,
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

  const posterRefreshToken = usePosterRefreshToken();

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
        return [
          stamp(m.nativeBackdropUrl || m.backdropUrl || m.posterUrl),
          stamp(m.posterUrl),
          stamp(m.logoUrl)
        ];
      },
      controller.signal
    );

    return () => {
      controller.abort();
    };
  }, [slidesSignature, activeIndex, slideDirection, posterRefreshToken]);

  useEffect(() => {
    if (!item || !onGlowRef.current) return;
    const primaryArt = item.nativeBackdropUrl || item.backdropUrl || item.posterUrl || '';
    const secondaryArt = item.nativePosterUrl || item.posterUrl || item.backdropUrl;
    if (!primaryArt) return;

    onGlowRef.current({
      posterUrl: primaryArt,
      fallbackUrl: secondaryArt,
      primaryGlow: 'rgba(255, 255, 255, 0.08)',
      secondaryGlow: 'rgba(180, 195, 235, 0.12)',
      accentHex: STANDARD_NORMAL_PALETTE.accent400
    });
  }, [item?.id, item?.nativeBackdropUrl, item?.backdropUrl, item?.nativePosterUrl, item?.posterUrl]);

  const markLogoFailed = useCallback((url?: string) => {
    if (!url) return;
    setFailedLogoUrls(prevState => (prevState[url] ? prevState : { ...prevState, [url]: true }));
  }, []);

  if (!activeSlide || !item) return null;

  const tracking = trackingMap[item.id];
  const inWatchlist = tracking?.status === 'plan_to_watch';
  const isWatched = tracking?.status === 'watched';
  const isLogoFailed = Boolean(item.logoUrl && failedLogoUrls[item.logoUrl]);

  const synopsis = item.overview
    ? item.overview.length > 205
      ? `${item.overview.slice(0, 205).replace(/\s+\S*$/, '')}…`
      : item.overview
    : '';

  const genresText = (item.genres || []).slice(0, 3).join(' / ');
  const hasMultipleSlides = slides.length > 1;

  return (
    <div className="relative isolate w-full px-3 sm:px-6 md:px-7 pt-2 sm:pt-3 pb-3">
      {/* Subtle Ambient Glow Attached to Hero Stage */}
      <div
        aria-hidden="true"
        style={STABLE_HERO_NEUTRAL_VARS}
        className="pointer-events-none absolute inset-x-4 sm:inset-x-6 -top-2 -bottom-4 rounded-[34px] hero-bleed-glow -z-10"
      />
      <section
        ref={containerRef}
        aria-label="Featured Showcase"
        aria-roledescription={hasMultipleSlides ? 'carousel' : undefined}
        tabIndex={hasMultipleSlides ? 0 : undefined}
        style={STABLE_HERO_NEUTRAL_VARS}
        {...sectionProps}
        className={`group relative z-0 isolate w-full p-1.5 sm:p-2.5 rounded-[22px] sm:rounded-[30px] hero-glass-shell hero-glow-boundary select-none focus:outline-none ${
          hasMultipleSlides ? (isDragging ? 'cursor-grabbing touch-pan-y' : 'cursor-grab touch-pan-y') : ''
        }`}
      >
        {/* Inner Glass-Enclosed Frame */}
        <div className="relative w-full rounded-[16px] sm:rounded-[20px] overflow-hidden hero-glass-viewport bg-[#08090f] border border-white/[0.18]">
          {/* Clear Unobstructed Backdrop Stage + Left-Corner Written Meta */}
          <div className="relative w-full min-h-[340px] sm:min-h-[420px] md:min-h-[460px] lg:min-h-[505px] flex flex-col justify-end overflow-hidden">
            {/* Interactive Horizontal Sliding Backdrop Track */}
            <div
              aria-hidden="true"
              className="absolute inset-0 overflow-hidden z-0 [contain:layout_paint] [transform:translate3d(0,0,0)]"
            >
              <div ref={trackRef} className="flex w-full h-full will-change-transform" style={trackStyle}>
                {trackSlides.map(({ slide, realIdx, slotKey }) => {
                  const m = slide.media;
                  const slideBackdrop = m.nativeBackdropUrl || m.backdropUrl || m.posterUrl;
                  const prevIdx = (activeIndex - 1 + slides.length) % slides.length;
                  const nextIdx = (activeIndex + 1) % slides.length;
                  const isNearActive = realIdx === activeIndex || realIdx === prevIdx || realIdx === nextIdx;
                  return (
                    <div
                      key={slotKey}
                      className="relative min-w-full w-full h-full flex-none overflow-hidden [contain:layout_paint]"
                    >
                      <HeroBackdropImage
                        src={slideBackdrop}
                        fallbackSrc={m.posterUrl}
                        alt={m.title}
                        priority={isNearActive}
                        className="brightness-[1.06] contrast-[1.03]"
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Subtle Specular Glass Highlight + Localized Left-Corner Legibility Scrim */}
            <div
              aria-hidden="true"
              className="absolute inset-0 z-[1] hero-frosted-rim pointer-events-none"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 z-[1] hero-corner-scrim pointer-events-none"
            />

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

            {/* Left Side Corner Written Meta, Clearlogo / Title & Concise Overview */}
            <div className="relative z-10 w-full px-4 sm:px-7 md:px-8 pt-16 pb-4 sm:pb-6 flex flex-col items-start">
              <div className="flex flex-col items-start gap-2 sm:gap-2.5 max-w-xl lg:max-w-2xl min-w-0">
                {/* Unboxed Left-Corner Written Meta */}
                <div className="flex flex-wrap items-center gap-x-2 sm:gap-x-2.5 gap-y-1 text-[11px] sm:text-xs font-mono uppercase tracking-[0.09em] text-stone-100 tabular-nums drop-shadow-[0_2px_8px_rgba(0,0,0,0.92)]">
                  <span className="text-[var(--accent-pineapple)] font-bold">
                    {activeSlide.listLabel}
                    {activeSlide.rankNumber ? ` #${activeSlide.rankNumber}` : ''}
                  </span>
                  <span aria-hidden="true" className="text-white/45">·</span>
                  <span>{item.mediaType === 'tv' ? 'Series' : 'Film'}</span>
                  {item.year && (
                    <>
                      <span aria-hidden="true" className="text-white/45">·</span>
                      <span>{item.year}</span>
                    </>
                  )}
                  {item.voteAverage > 0 && (
                    <>
                      <span aria-hidden="true" className="text-white/45">·</span>
                      <span className="inline-flex items-center gap-1 text-[var(--accent-gold)] font-bold">
                        <Star className="w-3.5 h-3.5 fill-current" />
                        {item.voteAverage.toFixed(1)}
                      </span>
                    </>
                  )}
                  {genresText && (
                    <>
                      <span aria-hidden="true" className="text-white/45 hidden sm:inline">·</span>
                      <span className="hidden sm:inline text-stone-200 normal-case tracking-normal font-sans font-medium">
                        {genresText}
                      </span>
                    </>
                  )}
                </div>

                {/* Official Clearlogo or Display Title */}
                {item.logoUrl && !isLogoFailed ? (
                  <img
                    src={item.logoUrl}
                    alt={item.title}
                    draggable={false}
                    referrerPolicy="no-referrer"
                    onError={() => markLogoFailed(item.logoUrl)}
                    onClick={() => {
                      if (consumeDidDrag()) return;
                      onSelectMedia(item);
                    }}
                    className="max-h-14 sm:max-h-20 md:max-h-24 lg:max-h-28 w-auto max-w-[220px] sm:max-w-[340px] md:max-w-[400px] object-contain object-left drop-shadow-[0_6px_22px_rgba(0,0,0,0.9)] cursor-pointer transition-transform duration-200 hover:scale-[1.015]"
                  />
                ) : (
                  <h1
                    onClick={() => {
                      if (consumeDidDrag()) return;
                      onSelectMedia(item);
                    }}
                    className="text-2xl sm:text-4xl md:text-[2.75rem] lg:text-[3.1rem] font-extrabold font-display text-[#fafaf5] tracking-tight leading-[1.06] text-balance drop-shadow-[0_4px_22px_rgba(0,0,0,0.88)] cursor-pointer hover:text-white transition-colors line-clamp-2"
                  >
                    {item.title}
                  </h1>
                )}

                {/* Concise Written Overview */}
                {synopsis && (
                  <p className="text-xs sm:text-sm md:text-[15px] text-stone-100/95 leading-relaxed max-w-xl line-clamp-2 drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
                    {synopsis}
                  </p>
                )}
              </div>
            </div>

            {/* Inline Backdrop Trailer Popup (replaces backdrop artwork while active) */}
            <BackdropTrailerPlayer
              isOpen={isTrailerOpen}
              onClose={() => setIsTrailerOpen(false)}
              title={item.title}
              mediaType={item.mediaType === 'tv' ? 'tv' : 'movie'}
              mediaId={item.id}
              tmdbId={item.tmdbId}
              className="rounded-t-[16px] sm:rounded-t-[20px]"
            />
          </div>

          {/* Bottom Inline Frosted Controls Rail */}
          <div className="relative z-20 hero-controls-rail px-3.5 sm:px-7 md:px-8 py-2.5 sm:py-3 flex items-center justify-between gap-2.5 sm:gap-4">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar min-w-0">
              <button
                type="button"
                onClick={() => (onWatchNow ? onWatchNow(item) : onSelectMedia(item))}
                className="inline-flex items-center justify-center gap-1.5 sm:gap-2 min-h-[40px] sm:min-h-[42px] px-4 sm:px-5 py-2 rounded-xl bg-white hover:bg-zinc-200 active:scale-[0.97] text-black text-xs sm:text-sm font-extrabold tracking-tight transition-all shadow-lg cursor-pointer whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current shrink-0" />
                <span>Watch Now</span>
              </button>

              <button
                type="button"
                onClick={() => setIsTrailerOpen(prevOpen => !prevOpen)}
                className={`inline-flex items-center justify-center gap-1.5 sm:gap-2 min-h-[40px] sm:min-h-[42px] px-3.5 sm:px-4 py-2 rounded-xl active:scale-[0.97] text-xs sm:text-sm font-semibold border transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                  isTrailerOpen
                    ? 'bg-white text-zinc-950 border-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                    : 'bg-white/12 hover:bg-white/20 text-white border-white/22 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                }`}
              >
                {isTrailerOpen ? (
                  <Square className="w-3 h-3 sm:w-3.5 sm:h-3.5 fill-current text-zinc-950 shrink-0" />
                ) : (
                  <Clapperboard className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-white shrink-0" />
                )}
                <span>{isTrailerOpen ? 'Stop' : 'Trailer'}</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectMedia(item)}
                className="inline-flex items-center justify-center gap-1.5 sm:gap-2 min-h-[40px] sm:min-h-[42px] px-3.5 sm:px-4 py-2 rounded-xl bg-white/10 hover:bg-white/18 active:scale-[0.97] text-[#fafaf5] text-xs sm:text-sm font-semibold border border-white/18 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] transition-all cursor-pointer whitespace-nowrap shrink-0"
              >
                <Info className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-stone-200 shrink-0" />
                <span>Details</span>
              </button>

              <button
                type="button"
                onClick={() => onQuickAction('toggle-watchlist', item)}
                aria-label={inWatchlist ? 'Remove from watchlist' : 'Add to watchlist'}
                className={`inline-flex items-center justify-center gap-1.5 sm:gap-2 min-h-[40px] sm:min-h-[42px] px-3.5 sm:px-4 py-2 rounded-xl border text-xs sm:text-sm font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] active:scale-[0.97] transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                  inWatchlist
                    ? 'bg-white/20 border-white/45 text-white hover:bg-white/25'
                    : isWatched
                    ? 'bg-white/15 border-white/30 text-white'
                    : 'bg-white/[0.06] hover:bg-white/14 border-white/18 text-stone-100'
                }`}
              >
                {inWatchlist || isWatched ? (
                  <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                ) : (
                  <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                )}
                <span>{inWatchlist ? 'In Watchlist' : isWatched ? 'Watched' : 'Watchlist'}</span>
              </button>
            </div>

            {/* Inline Slide Counter, Pagination Pills & Prev/Next Controls */}
            {hasMultipleSlides && (
              <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                <span className="text-[11px] sm:text-xs font-mono text-stone-200 tabular-nums whitespace-nowrap shrink-0">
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
                        className={`h-1.5 rounded-full transition-all duration-200 cursor-pointer ${
                          isSelected
                            ? 'w-7 bg-[var(--accent-pineapple)] shadow-[0_0_10px_var(--accent-pineapple)]'
                            : 'w-2 bg-white/30 hover:bg-white/60'
                        }`}
                      />
                    );
                  })}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={prev}
                    aria-label="Previous slide"
                    className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/20 active:scale-95 border border-white/16 flex items-center justify-center text-white transition-all cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={next}
                    aria-label="Next slide"
                    className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/20 active:scale-95 border border-white/16 flex items-center justify-center text-white transition-all cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
