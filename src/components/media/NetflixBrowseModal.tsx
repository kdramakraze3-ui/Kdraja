import React, { useState, useMemo } from 'react';
import { X, Star, Check, Plus, Heart, Play, Flame, Filter, ArrowUpDown, Smartphone } from 'lucide-react';
import { NormalizedMediaStub, TrackingRecord, WatchStatus } from '../../types/index.js';
import { MediaImage } from '../common/MediaImage.js';
import { usePosterUrlPattern } from '../../hooks/usePosterUrlPattern.js';
import { usePosterRefreshToken } from '../../hooks/usePosterRefreshToken.js';
import { withPosterRefreshParam } from '../../services/api.js';
import {
  buildPosterFromPattern,
  getMediaGridClassName,
  getTmdbPosterForOrientation
} from '../../utils/posterPattern.js';

interface NetflixBrowseModalProps {
  isOpen: boolean;
  onClose: () => void;
  categoryTitle: string;
  categorySubtitle?: string;
  isLive24h?: boolean;
  items: NormalizedMediaStub[];
  trackingMap: Record<string, TrackingRecord>;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite', media: NormalizedMediaStub) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
}

export const NetflixBrowseModal: React.FC<NetflixBrowseModalProps> = ({
  isOpen,
  onClose,
  categoryTitle,
  categorySubtitle,
  isLive24h = false,
  items,
  trackingMap,
  onSelectMedia,
  onQuickAction,
  onOpenNuvio
}) => {
  const [selectedGenre, setSelectedGenre] = useState<string>('All');
  const [sortBy, setSortBy] = useState<'rank' | 'rating' | 'year' | 'title'>('rank');
  const { pattern, isCustom, orientation } = usePosterUrlPattern();
  const posterRefreshToken = usePosterRefreshToken();
  const isLandscape = orientation === 'landscape';

  // Extract unique genres across items
  const allGenres = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      if (item.genres) {
        for (const g of item.genres) set.add(g);
      }
    }
    return ['All', ...Array.from(set).sort()];
  }, [items]);

  // Filter & sort
  const filteredItems = useMemo(() => {
    let result = [...items];

    if (selectedGenre !== 'All') {
      result = result.filter(item => item.genres?.includes(selectedGenre));
    }

    if (sortBy === 'rating') {
      result.sort((a, b) => b.voteAverage - a.voteAverage);
    } else if (sortBy === 'year') {
      result.sort((a, b) => (b.year || 0) - (a.year || 0));
    } else if (sortBy === 'title') {
      result.sort((a, b) => a.title.localeCompare(b.title));
    } else {
      // Default rank / order
      result.sort((a, b) => (a.rank || 999) - (b.rank || 999));
    }

    return result;
  }, [items, selectedGenre, sortBy]);

  if (!isOpen) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 overflow-y-auto bg-black/90 backdrop-blur-md flex flex-col p-3 sm:p-6 md:p-8 animate-in fade-in duration-200"
    >
      <div
        onClick={e => e.stopPropagation()}
        className="relative w-full max-w-7xl mx-auto bg-[#0a110d] border border-white/10 rounded-3xl shadow-2xl overflow-hidden my-auto flex flex-col min-h-[80vh]"
      >
        {/* Top Netflix Cinematic Banner Header */}
        <div className="relative px-6 sm:px-10 py-8 border-b border-white/10 bg-gradient-to-b from-[#111e17] via-[#0a110d] to-[#0a110d]">
          {/* Close button */}
          <button
            onClick={onClose}
            aria-label="Close"
            className="absolute top-6 right-6 w-10 h-10 rounded-full bg-black/60 hover:bg-black text-zinc-300 hover:text-white border border-white/10 flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="flex flex-col gap-2 max-w-3xl">
            <div className="flex items-center gap-3">
              <span className="text-xs font-mono font-bold text-amber-400 uppercase tracking-widest">
                🍍 Pineapple Collection Grid
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl md:text-4xl font-black font-display text-white tracking-tight">
              {categoryTitle}
            </h1>

            {categorySubtitle && (
              <p className="text-sm text-zinc-400 leading-relaxed max-w-2xl">
                {categorySubtitle}
              </p>
            )}
          </div>

          {/* Filter & Sort Controls */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-white/5">
            {/* Genre Filter Chips */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1">
              {allGenres.slice(0, 10).map(genre => (
                <button
                  key={genre}
                  onClick={() => setSelectedGenre(genre)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                    selectedGenre === genre
                      ? 'bg-amber-400 text-black font-bold shadow-md shadow-amber-950/40'
                      : 'bg-white/5 text-zinc-400 hover:text-white hover:bg-white/10 border border-white/5'
                  }`}
                >
                  {genre}
                </button>
              ))}
            </div>

            {/* Sort Selector */}
            <div className="flex items-center gap-2 text-xs text-zinc-400 shrink-0">
              <ArrowUpDown className="w-3.5 h-3.5 text-amber-400" />
              <span>Sort:</span>
              <select
                value={sortBy}
                onChange={e => setSortBy(e.target.value as any)}
                className="bg-black/60 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
              >
                <option value="rank">Popularity / Rank</option>
                <option value="rating">Highest Rated</option>
                <option value="year">Newest Release</option>
                <option value="title">Title (A-Z)</option>
              </select>
            </div>
          </div>
        </div>

        {/* Media Grid */}
        <div className="flex-1 p-6 sm:p-10 overflow-y-auto max-h-[65vh]">
          {filteredItems.length === 0 ? (
            <div className="py-20 text-center flex flex-col items-center justify-center text-zinc-500">
              <Filter className="w-10 h-10 mb-2 opacity-50" />
              <p className="text-sm">No titles match the selected genre.</p>
            </div>
          ) : (
            <div className={getMediaGridClassName(orientation)}>
              {filteredItems.map((media, idx) => {
                const tracking = trackingMap[media.id];
                const status: WatchStatus = tracking?.status || 'untracked';
                const isWatched = status === 'watched';
                const isPlan = status === 'plan_to_watch';
                const isFavorite = tracking?.favorite || false;
                const rank = media.rank || idx + 1;
                const customUrl = isCustom
                  ? buildPosterFromPattern(pattern, media, isLandscape ? 'landscape' : 'portrait')
                  : null;
                const fallbackUrl = getTmdbPosterForOrientation(media, orientation);
                const primarySrc = customUrl
                  ? withPosterRefreshParam(customUrl, posterRefreshToken)
                  : fallbackUrl;

                return (
                  <div
                    key={media.id}
                    onClick={() => onSelectMedia(media)}
                    title={media.title}
                    aria-label={media.title}
                    className="group relative flex flex-col rounded-2xl overflow-hidden bg-white/[0.045] backdrop-blur-md border border-white/[0.11] hover:border-white/30 transition-all duration-300 transform hover:-translate-y-1 hover:shadow-2xl hover:shadow-black/60 cursor-pointer select-none"
                  >
                    {/* Poster View */}
                    <div className={`relative ${isLandscape ? 'aspect-video' : 'aspect-[2/3]'} w-full overflow-hidden bg-black/40`}>
                      <MediaImage
                        src={primarySrc}
                        fallbackSrc={fallbackUrl}
                        alt={media.title}
                        aspectRatio={isLandscape ? 'backdrop' : 'poster'}
                        mediaType={media.mediaType}
                        mediaId={media.id}
                        tmdbId={media.tmdbId}
                        imdbId={media.imdbId}
                        title={media.title}
                        year={media.year}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />

                      {isLandscape && !customUrl && (
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-3 pt-5 pb-2">
                          <p className="text-xs font-semibold text-white truncate drop-shadow-sm">{media.title}</p>
                          {media.year && (
                            <p className="text-[10px] font-mono text-zinc-300/90 tabular-nums">{media.year}</p>
                          )}
                        </div>
                      )}

                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />

                      {/* Rank badge if present */}
                      {media.rank && (
                        <div className="absolute top-2 left-2 z-20 px-2 py-0.5 rounded bg-black/80 backdrop-blur-md border border-amber-400/30 text-[11px] font-black font-mono text-amber-400">
                          #{rank}
                        </div>
                      )}

                      {/* Hover Play Button */}
                      <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/25">
                        <div className="w-10 h-10 rounded-full bg-amber-400 text-black flex items-center justify-center shadow-xl">
                          <Play className="w-5 h-5 fill-current ml-0.5" />
                        </div>
                      </div>

                      {/* Hover Quick Action Buttons */}
                      <div className="absolute inset-x-2.5 bottom-2.5 z-20 flex items-center justify-between opacity-0 group-hover:opacity-100 transition-opacity">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              onQuickAction('toggle-watched', media);
                            }}
                            title={isWatched ? 'Watched' : 'Mark watched'}
                            className={`w-6 h-6 rounded-md flex items-center justify-center transition-all ${
                              isWatched ? 'bg-emerald-500 text-black' : 'bg-black/60 text-zinc-400 hover:text-white'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                          </button>

                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              onQuickAction('toggle-watchlist', media);
                            }}
                            title={isPlan ? 'In watchlist' : 'Add to watchlist'}
                            className={`w-6 h-6 rounded-md flex items-center justify-center transition-all ${
                              isPlan ? 'bg-blue-500 text-black' : 'bg-black/60 text-zinc-400 hover:text-white'
                            }`}
                          >
                            <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                          </button>

                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              onQuickAction('toggle-favorite', media);
                            }}
                            title={isFavorite ? 'Favorited' : 'Add to favorites'}
                            className={`w-6 h-6 rounded-md flex items-center justify-center transition-all ${
                              isFavorite ? 'bg-amber-400 text-zinc-950 font-bold' : 'bg-black/60 text-zinc-400 hover:text-white'
                            }`}
                          >
                            <Heart className={`w-3.5 h-3.5 ${isFavorite ? 'fill-white' : ''}`} />
                          </button>
                        </div>

                        <div className="flex items-center gap-2">
                          {onOpenNuvio && (
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                onOpenNuvio(media);
                              }}
                              title="Open in Nuvio APK"
                              className="px-2 py-1 rounded-md bg-amber-400 hover:bg-amber-300 text-black text-[10px] font-bold flex items-center gap-1 transition-all active:scale-95 shadow-sm"
                            >
                              <Smartphone className="w-3 h-3 stroke-[2.5]" />
                              <span>Nuvio</span>
                            </button>
                          )}
                          <span className="text-[10px] text-zinc-500 font-mono">Details ↗</span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer info */}
        <div className="px-6 sm:px-10 py-4 border-t border-white/10 bg-black/40 flex items-center justify-between text-xs text-zinc-400">
          <span>Showing {filteredItems.length} titles</span>
          <span className="font-mono text-zinc-500">Nuvio Cinematic Companion</span>
        </div>
      </div>
    </div>
  );
};
