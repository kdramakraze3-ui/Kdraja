import React, { useState, useEffect, useMemo } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Info,
  Check,
  Plus,
  Play,
  Star
} from 'lucide-react';
import { NormalizedMediaStub, TrackingRecord } from '../../types/index.js';
import { MediaImage } from '../common/MediaImage.js';

interface RotatingHeroProps {
  featuredMedia: NormalizedMediaStub | null;
  trendingMovies: NormalizedMediaStub[];
  trendingTv: NormalizedMediaStub[];
  topAnimeSeries: NormalizedMediaStub[];
  topAnimeMovies: NormalizedMediaStub[];
  trackingMap: Record<string, TrackingRecord>;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite', media: NormalizedMediaStub) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
  onTrackingUpdated?: (tracking: TrackingRecord) => void;
}

const ROTATION_INTERVAL_MS = 7000;

export const RotatingHero: React.FC<RotatingHeroProps> = ({
  featuredMedia,
  trendingMovies,
  trendingTv,
  topAnimeSeries,
  trackingMap,
  onSelectMedia,
  onQuickAction
}) => {
  const slides: NormalizedMediaStub[] = useMemo(() => {
    const list: NormalizedMediaStub[] = [];
    const seen = new Set<string>();

    const pushIfNew = (item?: NormalizedMediaStub) => {
      if (item && !seen.has(item.id)) {
        seen.add(item.id);
        list.push(item);
      }
    };

    for (let i = 0; i < 8; i++) {
      if (trendingMovies[i]) pushIfNew(trendingMovies[i]);
      if (trendingTv[i]) pushIfNew(trendingTv[i]);
      if (topAnimeSeries[i]) pushIfNew(topAnimeSeries[i]);
    }

    return list.slice(0, 8);
  }, [trendingMovies, trendingTv, topAnimeSeries]);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);

  const activeMedia = slides[currentIndex] || featuredMedia;
  const activeTracking = activeMedia ? trackingMap[activeMedia.id] : undefined;
  const isInWatchlist = activeTracking?.status === 'plan_to_watch';

  const handleNext = () => {
    if (slides.length <= 1) return;
    setCurrentIndex(prev => (prev + 1) % slides.length);
  };

  const handlePrev = () => {
    if (slides.length <= 1) return;
    setCurrentIndex(prev => (prev - 1 + slides.length) % slides.length);
  };

  useEffect(() => {
    if (slides.length <= 1 || isHovered) return;
    const timer = setInterval(() => {
      setCurrentIndex(prev => (prev + 1) % slides.length);
    }, ROTATION_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [slides.length, isHovered]);

  if (!activeMedia) return null;

  return (
    <section
      className="relative w-full h-[64vh] sm:h-[72vh] max-h-[720px] min-h-[460px] overflow-hidden select-none group"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* Clean TMDB Backdrop Layer */}
      {slides.map((slide, idx) => {
        const isCurrent = idx === currentIndex;
        const displayImage = slide.backdropUrl || slide.posterUrl;

        return (
          <div
            key={slide.id}
            className={`absolute inset-0 transition-opacity duration-700 ease-in-out ${
              isCurrent ? 'opacity-100 z-0' : 'opacity-0 -z-10 pointer-events-none'
            }`}
          >
            <MediaImage
              src={displayImage}
              fallbackSrc={slide.posterUrl}
              alt={slide.title}
              aspectRatio="backdrop"
              mediaType={slide.mediaType}
              title={slide.title}
              className="w-full h-full object-cover"
            />
          </div>
        );
      })}

      {/* Editorial Vignettes */}
      <div className="absolute inset-0 hero-vignette-bottom pointer-events-none z-10" />
      <div className="absolute inset-0 hero-vignette-left pointer-events-none z-10" />
      <div className="absolute inset-0 bg-gradient-to-t from-[#050507] via-[#050507]/25 to-transparent pointer-events-none z-10" />

      {/* Subtle Navigation Chevrons */}
      {slides.length > 1 && (
        <>
          <button
            type="button"
            onClick={handlePrev}
            aria-label="Previous slide"
            className="absolute left-3 sm:left-6 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-black/45 hover:bg-black/80 text-white/80 hover:text-white border border-white/10 flex items-center justify-center backdrop-blur-md transition-opacity opacity-0 group-hover:opacity-100 cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={handleNext}
            aria-label="Next slide"
            className="absolute right-3 sm:right-6 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-black/45 hover:bg-black/80 text-white/80 hover:text-white border border-white/10 flex items-center justify-center backdrop-blur-md transition-opacity opacity-0 group-hover:opacity-100 cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </>
      )}

      {/* Focused Editorial Hero Content */}
      <div className="absolute bottom-12 sm:bottom-16 left-4 sm:left-10 right-4 sm:right-10 max-w-2xl flex flex-col gap-3 z-20">
        {/* Clean Unboxed Metadata Line */}
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums text-zinc-300">
          <span className="uppercase tracking-[0.16em] text-white font-bold">
            {activeMedia.rank ? `Top 10 #${activeMedia.rank}` : `Featured`}
          </span>
          <span aria-hidden="true" className="text-zinc-600">·</span>
          <span className="uppercase tracking-wider text-zinc-300">
            {activeMedia.mediaType === 'tv' ? 'Series' : 'Film'}
          </span>
          {activeMedia.year && (
            <>
              <span aria-hidden="true" className="text-zinc-600">·</span>
              <span>{activeMedia.year}</span>
            </>
          )}
          {activeMedia.voteAverage > 0 && (
            <>
              <span aria-hidden="true" className="text-zinc-600">·</span>
              <span className="inline-flex items-center gap-1 text-white">
                <Star className="w-3 h-3 fill-current" />
                {activeMedia.voteAverage.toFixed(1)}
              </span>
            </>
          )}
          {activeMedia.genres && activeMedia.genres.length > 0 && (
            <>
              <span aria-hidden="true" className="text-zinc-600 hidden sm:inline">·</span>
              <span className="text-zinc-400 hidden sm:inline font-sans">
                {activeMedia.genres.slice(0, 2).join(', ')}
              </span>
            </>
          )}
        </div>

        {/* Display Title */}
        <h1 className="text-3xl sm:text-5xl md:text-6xl font-black font-display text-white tracking-tight leading-[1.05] drop-shadow-lg">
          {activeMedia.title}
        </h1>

        {/* Concise Synopsis */}
        {activeMedia.overview && (
          <p className="text-xs sm:text-sm text-zinc-300 line-clamp-2 sm:line-clamp-3 leading-relaxed max-w-xl">
            {activeMedia.overview}
          </p>
        )}

        {/* Streamlined 3-Action Row */}
        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => onSelectMedia(activeMedia)}
            className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-white hover:bg-zinc-200 text-black font-bold text-sm transition-colors active:scale-95 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Watch Now</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectMedia(activeMedia)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-medium text-sm border border-white/15 transition-colors backdrop-blur-md active:scale-95 cursor-pointer"
          >
            <Info className="w-4 h-4" />
            <span>Details</span>
          </button>

          <button
            type="button"
            onClick={() => onQuickAction('toggle-watchlist', activeMedia)}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-medium transition-colors backdrop-blur-md active:scale-95 cursor-pointer ${
              isInWatchlist
                ? 'bg-white/20 text-white border-white/40'
                : 'bg-black/45 text-zinc-200 border-white/15 hover:bg-black/70 hover:text-white'
            }`}
          >
            {isInWatchlist ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{isInWatchlist ? 'In Watchlist' : 'Watchlist'}</span>
          </button>
        </div>
      </div>

      {/* Minimal Slide Dots */}
      {slides.length > 1 && (
        <div className="absolute bottom-4 left-4 sm:left-10 z-20 flex items-center gap-2">
          {slides.map((s, idx) => {
            const isSelected = idx === currentIndex;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setCurrentIndex(idx)}
                aria-label={`Slide ${idx + 1}: ${s.title}`}
                className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                  isSelected ? 'w-8 bg-white' : 'w-2 bg-white/25 hover:bg-white/50'
                }`}
              />
            );
          })}
        </div>
      )}
    </section>
  );
};
