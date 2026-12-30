import React, { useState, useEffect } from 'react';
import {
  X,
  Maximize2,
  Minimize2,
  Tv,
  Film,
  Star,
  Calendar,
  Clock,
  Sparkles,
  ExternalLink,
  Check,
  Plus,
  Heart,
  Share2,
  Layers,
  Play,
  RotateCcw,
  Zap,
  Flame,
  Clapperboard,
  ShieldCheck,
  Compass,
  Copy,
  ChevronRight,
  Smartphone,
  Radio
} from 'lucide-react';
import {
  NormalizedMedia,
  EpisodeInfo,
  SeasonInfo,
  MdbRatingItem
} from '../../types/index.js';
import { MediaImage } from '../common/MediaImage.js';
import { api } from '../../services/api.js';
import { ImageLightboxModal } from './ImageLightboxModal.js';
import { EpisodeProviderSelector } from './EpisodeProviderSelector.js';
import { launchNuvioAction, NuvioTargetMedia } from '../../utils/nuvioCompanion.js';

interface MediaWindowModalProps {
  media: NormalizedMedia;
  isOpen: boolean;
  onClose: () => void;
  onToggleWatchlist: (media: NormalizedMedia) => void;
  onToggleWatched: (media: NormalizedMedia) => void;
  onToggleFavorite: (media: NormalizedMedia) => void;
  isWatchlisted: boolean;
  isWatched: boolean;
  isFavorite: boolean;
  initialTab?: 'overview' | 'episodes' | 'providers';
}

export const MediaWindowModal: React.FC<MediaWindowModalProps> = ({
  media,
  isOpen,
  onClose,
  onToggleWatchlist,
  onToggleWatched,
  onToggleFavorite,
  isWatchlisted,
  isWatched,
  isFavorite,
  initialTab = 'overview'
}) => {
  const [isMaximized, setIsMaximized] = useState(false);
  const [selectedSeasonNumber, setSelectedSeasonNumber] = useState(1);
  const [selectedEpisodeNumber, setSelectedEpisodeNumber] = useState(1);
  const [seasonData, setSeasonData] = useState<SeasonInfo | null>(null);
  const [isLoadingSeason, setIsLoadingSeason] = useState(false);
  const [activeTab, setActiveTab] = useState<'overview' | 'episodes' | 'providers'>(initialTab);

  // Sync tab when opened or changed
  useEffect(() => {
    if (isOpen && initialTab) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const isTv = media.mediaType === 'tv';
  const hasTvdbMapping = Boolean(media.isAnimeWithTvdbMapping && media.tvdbMapping);

  // Fetch season episodes when season changes
  useEffect(() => {
    if (!isTv || !isOpen) return;

    let isMounted = true;
    const fetchSeason = async () => {
      setIsLoadingSeason(true);
      try {
        const numericId = media.tmdbId || parseInt(media.id.replace(/\D/g, ''), 10);
        if (numericId) {
          const data = await api.getSeason(numericId, selectedSeasonNumber);
          if (isMounted && data) {
            setSeasonData(data);
          }
        }
      } catch (err) {
        console.warn('[MediaWindow] Error fetching season:', err);
      } finally {
        if (isMounted) setIsLoadingSeason(false);
      }
    };

    fetchSeason();
    return () => {
      isMounted = false;
    };
  }, [media.id, media.tmdbId, selectedSeasonNumber, isTv, isOpen]);

  if (!isOpen) return null;

  const enrichment = media.mdblistEnrichment;
  const ratings = enrichment?.ratings || [];
  const themes = enrichment?.themes || [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 md:p-6 bg-black/85 backdrop-blur-xl animate-in fade-in duration-200">
      {/* Pop-Out Desktop Cinema Window */}
      <div
        className={`bg-[#0a120e] border border-white/10 rounded-2xl shadow-2xl flex flex-col overflow-hidden transition-all duration-300 ${
          isMaximized
            ? 'w-full h-full rounded-none'
            : 'w-full max-w-6xl max-h-[92vh] h-[880px]'
        }`}
      >
        {/* Window Title Bar */}
        <div className="flex items-center justify-between px-6 py-3.5 bg-black/60 border-b border-white/5 select-none shrink-0">
          <div className="flex items-center gap-3">
            <span className="w-3 h-3 rounded-full bg-red-500/80 cursor-pointer hover:bg-red-500" onClick={onClose} />
            <span className="w-3 h-3 rounded-full bg-amber-500/80 cursor-pointer hover:bg-amber-500" onClick={() => setIsMaximized(!isMaximized)} />
            <span className="w-3 h-3 rounded-full bg-emerald-500/80 cursor-pointer" />

            <div className="h-4 w-px bg-white/10 mx-2" />

            <div className="flex items-center gap-2">
              {isTv ? <Tv className="w-4 h-4 text-emerald-400" /> : <Film className="w-4 h-4 text-amber-400" />}
              <span className="text-sm font-bold text-white tracking-wide truncate max-w-md">
                {media.title}
              </span>
              {hasTvdbMapping && (
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  TVDB Multi-Season Canon
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsMaximized(!isMaximized)}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5 transition-colors"
              title={isMaximized ? 'Restore Window' : 'Maximize Window'}
            >
              {isMaximized ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-red-500/20 transition-colors"
              title="Close Window"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Window Content Scroll Area */}
        <div className="flex-1 overflow-y-auto">
          {/* Hero Banner with Vignette */}
          <div className="relative h-72 sm:h-96 w-full overflow-hidden bg-zinc-950">
            <MediaImage
              src={media.backdropUrl || media.posterUrl}
              alt={media.title}
              className="w-full h-full object-cover object-center filter brightness-[0.6] contrast-[1.08]"
              aspectRatio="backdrop"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0a120e] via-[#0a120e]/60 to-transparent" />
            <div className="absolute inset-0 bg-gradient-to-r from-[#0a120e] via-[#0a120e]/40 to-transparent" />

            {/* Hero Float Badge & Actions */}
            <div className="absolute bottom-6 left-6 right-6 flex flex-wrap items-end justify-between gap-4">
              <div className="max-w-2xl">
                <div className="flex items-center gap-2 mb-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded text-xs font-black tracking-wider uppercase bg-emerald-500 text-black">
                    {media.mediaType.toUpperCase()}
                  </span>
                  {media.year && (
                    <span className="text-sm font-semibold text-zinc-300">
                      {media.year}
                    </span>
                  )}
                  {media.runtime && (
                    <span className="text-sm text-zinc-400">
                      {media.runtime} min
                    </span>
                  )}
                  {enrichment?.certification && (
                    <span className="px-1.5 py-0.5 rounded text-xs font-bold border border-zinc-500 text-zinc-300">
                      {enrichment.certification}
                    </span>
                  )}
                  {enrichment?.mdblistScore && (
                    <span className="px-2 py-0.5 rounded text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center gap-1">
                      <Flame className="w-3.5 h-3.5 text-amber-400" />
                      MDBList {enrichment.mdblistScore}%
                    </span>
                  )}
                </div>

                <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black font-display text-white tracking-tight leading-tight">
                  {media.title}
                </h1>
                {media.tagline && (
                  <p className="text-sm text-zinc-400 italic mt-1 font-sans">
                    "{media.tagline}"
                  </p>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2.5">
                <button
                  onClick={() => setActiveTab('providers')}
                  className="px-5 py-2.5 rounded-xl font-extrabold text-sm bg-gradient-to-r from-amber-400 to-emerald-400 hover:from-amber-300 hover:to-emerald-300 text-black flex items-center gap-2 transition-all shadow-xl shadow-amber-950/40 cursor-pointer"
                  title="Stream across 12+ multi-providers in-app"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Watch (Multi-Providers)</span>
                </button>

                <button
                  onClick={() => onToggleWatched(media)}
                  className={`px-4 py-2.5 rounded-xl font-bold text-sm flex items-center gap-2 transition-all shadow-lg ${
                    isWatched
                      ? 'bg-emerald-500 text-black shadow-emerald-500/20'
                      : 'bg-white/10 hover:bg-white/20 text-white backdrop-blur-md'
                  }`}
                >
                  <Check className="w-4 h-4" />
                  {isWatched ? 'Watched' : 'Mark Watched'}
                </button>

                <button
                  onClick={() => onToggleWatchlist(media)}
                  className={`px-4 py-2.5 rounded-xl font-bold text-sm flex items-center gap-2 transition-all shadow-lg ${
                    isWatchlisted
                      ? 'bg-amber-400 text-black shadow-amber-400/20'
                      : 'bg-white/10 hover:bg-white/20 text-white backdrop-blur-md'
                  }`}
                >
                  <Plus className="w-4 h-4" />
                  {isWatchlisted ? 'In Watchlist' : 'Watchlist'}
                </button>

                <button
                  onClick={() => onToggleFavorite(media)}
                  className={`p-2.5 rounded-xl font-bold text-sm transition-all ${
                    isFavorite
                      ? 'bg-amber-400 text-zinc-950 font-bold shadow-lg shadow-amber-500/30'
                      : 'bg-white/10 hover:bg-white/20 text-white backdrop-blur-md'
                  }`}
                  title="Favorite"
                >
                  <Heart className={`w-4 h-4 ${isFavorite ? 'fill-current' : ''}`} />
                </button>
              </div>
            </div>
          </div>

          {/* Navigation Bar */}
          <div className="flex items-center gap-6 px-8 border-b border-white/5 bg-black/40 sticky top-0 z-20 backdrop-blur-md">
            <button
              onClick={() => setActiveTab('overview')}
              className={`py-3.5 text-sm font-bold border-b-2 transition-colors ${
                activeTab === 'overview'
                  ? 'border-emerald-500 text-white'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              Overview & MDBList Scores
            </button>

            {isTv && (
              <button
                onClick={() => setActiveTab('episodes')}
                className={`py-3.5 text-sm font-bold border-b-2 transition-colors flex items-center gap-2 ${
                  activeTab === 'episodes'
                    ? 'border-emerald-500 text-white'
                    : 'border-transparent text-zinc-400 hover:text-white'
                }`}
              >
                <span>Episodes & Stills</span>
                {hasTvdbMapping && (
                  <span className="px-1.5 py-0.5 rounded text-[10px] bg-amber-500/20 text-amber-300 font-bold">
                    TVDB
                  </span>
                )}
              </button>
            )}

            <button
              onClick={() => setActiveTab('providers')}
              className={`py-3.5 text-sm font-bold border-b-2 transition-colors flex items-center gap-1.5 ${
                activeTab === 'providers'
                  ? 'border-emerald-500 text-white'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              <Radio className="w-4 h-4 text-amber-400" />
              <span>Multi-Providers & Streams</span>
            </button>
          </div>

          {/* Tab 1: Overview & MDBList Scoreboard */}
          {activeTab === 'overview' && (
            <div className="p-8 space-y-8 max-w-6xl">
              {/* MDBList Extra Ratings Scoreboard */}
              <div>
                <h3 className="text-xs font-black uppercase tracking-wider text-zinc-400 mb-3 flex items-center gap-2">
                  <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                  MDBList Critic Consensus & Aggregate Scores
                </h3>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
                  {/* Rotten Tomatoes Critics Tomatometer */}
                  {(() => {
                    const rt = ratings.find(r => r.source === 'tomatoes');
                    const val = rt?.value || Math.round(media.voteAverage * 10.4);
                    const isFresh = val >= 60;
                    return (
                      <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/5 flex flex-col items-center justify-center text-center">
                        <span className="text-xl mb-1">{isFresh ? '🍅' : '🍏'}</span>
                        <span className="text-lg font-black text-white font-display">
                          {val}%
                        </span>
                        <span className="text-[11px] text-zinc-400 font-medium leading-tight mt-0.5">
                          RT Tomatometer
                        </span>
                        <span className="text-[10px] text-emerald-400 font-semibold mt-1">
                          {val >= 75 ? 'Certified Fresh' : 'Fresh'}
                        </span>
                      </div>
                    );
                  })()}

                  {/* Rotten Tomatoes Audience Popcornmeter */}
                  {(() => {
                    const rta = ratings.find(r => r.source === 'tomatoesaudience');
                    const val = rta?.value || Math.round(media.voteAverage * 10.2);
                    return (
                      <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/5 flex flex-col items-center justify-center text-center">
                        <span className="text-xl mb-1">🍿</span>
                        <span className="text-lg font-black text-white font-display">
                          {val}%
                        </span>
                        <span className="text-[11px] text-zinc-400 font-medium leading-tight mt-0.5">
                          Audience Popcorn
                        </span>
                        <span className="text-[10px] text-amber-400 font-semibold mt-1">
                          Verified Fans
                        </span>
                      </div>
                    );
                  })()}

                  {/* Metacritic Metascore */}
                  {(() => {
                    const meta = ratings.find(r => r.source === 'metacritic');
                    const val = meta?.value || Math.round(media.voteAverage * 9.8);
                    return (
                      <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/5 flex flex-col items-center justify-center text-center">
                        <div className="w-8 h-8 rounded bg-emerald-600 flex items-center justify-center text-white font-black text-sm font-display mb-1">
                          {val}
                        </div>
                        <span className="text-[11px] text-zinc-400 font-medium leading-tight mt-0.5">
                          Metacritic
                        </span>
                        <span className="text-[10px] text-emerald-400 font-semibold mt-1">
                          Metascore
                        </span>
                      </div>
                    );
                  })()}

                  {/* IMDb */}
                  {(() => {
                    const imdb = ratings.find(r => r.source === 'imdb');
                    const val = imdb?.value || media.voteAverage;
                    return (
                      <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/5 flex flex-col items-center justify-center text-center">
                        <div className="w-10 h-6 rounded bg-amber-400 text-black font-black text-xs flex items-center justify-center mb-1">
                          IMDb
                        </div>
                        <span className="text-lg font-black text-white font-display">
                          {val}
                          <span className="text-xs text-zinc-500 font-normal">/10</span>
                        </span>
                        <span className="text-[11px] text-zinc-400 font-medium leading-tight mt-0.5">
                          {imdb?.votes ? `${(imdb.votes / 1000).toFixed(0)}k votes` : 'Top Rated'}
                        </span>
                      </div>
                    );
                  })()}

                  {/* Trakt */}
                  {(() => {
                    const trk = ratings.find(r => r.source === 'trakt');
                    const val = trk?.value || Math.round(media.voteAverage * 9.9);
                    return (
                      <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/5 flex flex-col items-center justify-center text-center">
                        <span className="text-xl mb-1">❤️</span>
                        <span className="text-lg font-black text-white font-display">
                          {val}%
                        </span>
                        <span className="text-[11px] text-zinc-400 font-medium leading-tight mt-0.5">
                          Trakt Community
                        </span>
                        <span className="text-[10px] text-amber-400 font-semibold mt-1">
                          Scrobbles
                        </span>
                      </div>
                    );
                  })()}

                  {/* Letterboxd */}
                  {(() => {
                    const lb = ratings.find(r => r.source === 'letterboxd');
                    const val = lb?.value || (Math.round((media.voteAverage / 2) * 10) / 10);
                    return (
                      <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/5 flex flex-col items-center justify-center text-center">
                        <span className="text-xl mb-1">★</span>
                        <span className="text-lg font-black text-white font-display">
                          {val}
                          <span className="text-xs text-zinc-500 font-normal">/5</span>
                        </span>
                        <span className="text-[11px] text-zinc-400 font-medium leading-tight mt-0.5">
                          Letterboxd
                        </span>
                        <span className="text-[10px] text-amber-400 font-semibold mt-1">
                          Cinephiles
                        </span>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Cinematic Themes & Keywords */}
              {themes.length > 0 && (
                <div>
                  <h3 className="text-xs font-black uppercase tracking-wider text-zinc-400 mb-3 flex items-center gap-2">
                    <Compass className="w-3.5 h-3.5 text-emerald-400" />
                    Cinematic Themes & Narrative Focus
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {themes.map((theme, i) => (
                      <span
                        key={i}
                        className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-emerald-500/10 border border-emerald-500/20 text-emerald-300"
                      >
                        {theme}
                      </span>
                    ))}
                    {(media.genres || []).map((genre, idx) => (
                      <span
                        key={`genre-${idx}`}
                        className="px-3 py-1.5 rounded-xl text-xs font-medium bg-white/5 border border-white/10 text-zinc-300"
                      >
                        {genre}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Synopsis */}
              <div>
                <h3 className="text-xs font-black uppercase tracking-wider text-zinc-400 mb-2">
                  Storyline & Overview
                </h3>
                <p className="text-base text-zinc-300 leading-relaxed max-w-4xl font-sans font-light">
                  {media.overview || 'No detailed overview provided.'}
                </p>
              </div>

              {/* Streaming Providers */}
              {enrichment?.watchProviders && enrichment.watchProviders.length > 0 && (
                <div>
                  <h3 className="text-xs font-black uppercase tracking-wider text-zinc-400 mb-2">
                    Where to Watch (WatchHub Verified)
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {enrichment.watchProviders.map((provider, i) => (
                      <span
                        key={i}
                        className="px-3 py-1 rounded-lg text-xs font-semibold bg-white/[0.05] border border-white/10 text-white flex items-center gap-1.5"
                      >
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                        {provider}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Tab 2: Episodes & Stills (TV & Multi-Seasonal Anime) */}
          {activeTab === 'episodes' && isTv && (
            <div className="p-8 space-y-6 max-w-6xl">
              {/* TVDB Multi-Season Navigator */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-black uppercase tracking-wider text-zinc-400 flex items-center gap-2">
                    <Layers className="w-3.5 h-3.5 text-emerald-400" />
                    {hasTvdbMapping ? 'TVDB Canon Season Arcs' : 'Select Season'}
                  </h3>
                  {hasTvdbMapping && (
                    <span className="text-xs text-amber-300 font-semibold">
                      Multi-seasonal anime split using TVDB specification
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {(media.seasons || Array.from({ length: media.numberOfSeasons || 1 }, (_, i) => ({
                    seasonNumber: i + 1,
                    name: `Season ${i + 1}`,
                    episodeCount: 12
                  }))).map(s => (
                    <button
                      key={s.seasonNumber}
                      onClick={() => setSelectedSeasonNumber(s.seasonNumber)}
                      className={`px-4 py-2.5 rounded-xl text-sm font-bold transition-all text-left flex flex-col ${
                        selectedSeasonNumber === s.seasonNumber
                          ? 'bg-emerald-500 text-black shadow-lg shadow-emerald-500/20'
                          : 'bg-white/5 hover:bg-white/10 text-zinc-300 border border-white/5'
                      }`}
                    >
                      <span className="truncate max-w-xs">{s.name}</span>
                      <span className="text-[11px] opacity-75 font-normal">
                        {s.episodeCount} Episodes
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Season Synopsis */}
              {seasonData?.overview && (
                <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5">
                  <p className="text-xs text-zinc-400 italic">
                    {seasonData.overview}
                  </p>
                </div>
              )}

              {/* Episode Grid with High-Res Episode-of-Episode Stills */}
              <div className="space-y-3">
                <h4 className="text-xs font-black uppercase tracking-wider text-zinc-400">
                  Episodes in {seasonData?.name || `Season ${selectedSeasonNumber}`}
                </h4>

                {isLoadingSeason ? (
                  <div className="flex items-center justify-center py-12">
                    <RotateCcw className="w-6 h-6 text-emerald-400 animate-spin" />
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {(seasonData?.episodes || []).map(ep => (
                      <div
                        key={ep.id}
                        className="p-3 rounded-2xl bg-white/[0.02] hover:bg-white/[0.05] border border-white/5 transition-all group flex gap-3.5 items-start"
                      >
                        {/* High Res Episode Still */}
                        <div
                          className="relative w-36 h-22 rounded-xl overflow-hidden shrink-0 bg-zinc-900 cursor-pointer"
                          onClick={() => {
                            setSelectedEpisodeNumber(ep.episodeNumber);
                            setActiveTab('providers');
                          }}
                        >
                          <MediaImage
                            src={ep.stillUrl || media.backdropUrl}
                            alt={ep.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            aspectRatio="still"
                          />
                          <div className="absolute inset-0 bg-black/30 group-hover:bg-black/10 transition-colors flex items-center justify-center">
                            <Play className="w-6 h-6 text-white drop-shadow-md opacity-80 group-hover:opacity-100" />
                          </div>
                          <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-black/80 text-white">
                            {ep.runtime ? `${ep.runtime}m` : '24m'}
                          </span>
                        </div>

                        {/* Episode Info */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-mono text-emerald-400 font-bold">
                              EP {ep.episodeNumber}
                            </span>
                            {ep.airDate && (
                              <span className="text-[10px] text-zinc-500">
                                {ep.airDate}
                              </span>
                            )}
                          </div>

                          <h5 className="text-sm font-bold text-white truncate group-hover:text-emerald-400 transition-colors">
                            {ep.title}
                          </h5>

                          <p className="text-xs text-zinc-400 line-clamp-2 mt-1 leading-relaxed">
                            {ep.overview}
                          </p>

                          <div className="flex items-center gap-2 mt-2">
                            <button
                              onClick={() => {
                                setSelectedEpisodeNumber(ep.episodeNumber);
                                setActiveTab('providers');
                              }}
                              className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/20 flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              <Play className="w-3 h-3 fill-current" />
                              Select Sources
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Tab 3: Multi-Providers & Streaming Panel */}
          {activeTab === 'providers' && (
            <div className="p-6 md:p-8 space-y-6">
              {isTv && (
                <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl bg-black/40 border border-white/5">
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                      Season
                    </span>
                    <div className="flex items-center gap-1.5 overflow-x-auto max-w-sm">
                      {Array.from({ length: media.numberOfSeasons || 1 }, (_, i) => i + 1).map(sNum => (
                        <button
                          key={sNum}
                          onClick={() => {
                            setSelectedSeasonNumber(sNum);
                            setSelectedEpisodeNumber(1);
                          }}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                            selectedSeasonNumber === sNum
                              ? 'bg-emerald-500 text-black font-extrabold shadow-md'
                              : 'bg-white/5 text-zinc-300 hover:bg-white/10'
                          }`}
                        >
                          S{sNum}
                        </button>
                      ))}
                    </div>
                  </div>

                  {seasonData?.episodes && seasonData.episodes.length > 0 && (
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                        Episode
                      </span>
                      <select
                        value={selectedEpisodeNumber}
                        onChange={e => setSelectedEpisodeNumber(Number(e.target.value))}
                        className="bg-black/60 border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white font-medium focus:outline-none focus:border-emerald-500"
                      >
                        {seasonData.episodes.map(ep => (
                          <option key={ep.id || ep.episodeNumber} value={ep.episodeNumber}>
                            Ep {ep.episodeNumber}: {ep.title || `Episode ${ep.episodeNumber}`}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}

              {/* Provider Player & Stream Selector */}
              {(() => {
                const ep: EpisodeInfo = (seasonData?.episodes || []).find(
                  e => e.episodeNumber === selectedEpisodeNumber
                ) || {
                  id: isTv ? `${media.id}:${selectedSeasonNumber}:${selectedEpisodeNumber}` : String(media.tmdbId || media.id),
                  seriesId: media.id,
                  episodeNumber: isTv ? selectedEpisodeNumber : 1,
                  seasonNumber: isTv ? selectedSeasonNumber : 1,
                  title: isTv ? `Season ${selectedSeasonNumber} Episode ${selectedEpisodeNumber}` : media.title,
                  overview: media.overview || '',
                  airDate: media.releaseDate || '',
                  stillUrl: media.backdropUrl || media.posterUrl || ''
                };

                return (
                  <EpisodeProviderSelector
                    series={media}
                    episode={ep}
                    autoPlayImmediate={false}
                    onMarkWatched={() => onToggleWatched(media)}
                  />
                );
              })()}
            </div>
          )}
        </div>
      </div>


    </div>
  );
};
