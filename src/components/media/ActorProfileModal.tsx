import React, { useState, useEffect } from 'react';
import { X, Star, Calendar, MapPin, Film, Tv, Sparkles, ExternalLink } from 'lucide-react';
import { PersonDetails, NormalizedMediaStub } from '../../types/index.js';
import { api } from '../../services/api.js';
import { MediaImage } from '../common/MediaImage.js';

interface ActorProfileModalProps {
  personId: number | null;
  actorName?: string;
  onClose: () => void;
  onSelectMedia: (media: NormalizedMediaStub) => void;
}

export const ActorProfileModal: React.FC<ActorProfileModalProps> = ({
  personId,
  actorName,
  onClose,
  onSelectMedia
}) => {
  const [person, setPerson] = useState<PersonDetails | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [filterType, setFilterType] = useState<'all' | 'movie' | 'tv'>('all');
  const [isBioExpanded, setIsBioExpanded] = useState(false);

  useEffect(() => {
    if (!personId) return;
    setIsLoading(true);
    api.getPersonDetails(personId)
      .then(res => {
        setPerson(res);
        setIsLoading(false);
      })
      .catch(err => {
        console.warn('[ActorModal] Error fetching person details:', err);
        setIsLoading(false);
      });
  }, [personId]);

  if (!personId) return null;

  const filteredCredits = (person?.credits || []).filter(c => {
    if (filterType === 'all') return true;
    return c.mediaType === filterType;
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
      <div
        className="relative w-full max-w-4xl max-h-[92vh] flex flex-col rounded-3xl bg-[#0e100c] border border-white/10 shadow-2xl overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Modal Top Bar */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-[#050e0a]">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse" />
            <span className="text-xs font-bold uppercase tracking-wider text-amber-400 font-mono">
              TMDB Artist Profile & Filmography
            </span>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/15 text-zinc-300 hover:text-white flex items-center justify-center transition-all cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content Container */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {isLoading ? (
            <div className="space-y-6 animate-pulse">
              <div className="flex flex-col sm:flex-row gap-6 items-center sm:items-start">
                <div className="w-36 h-48 rounded-2xl bg-zinc-800" />
                <div className="flex-1 space-y-3 w-full">
                  <div className="h-8 w-1/2 bg-zinc-800 rounded-lg" />
                  <div className="h-4 w-1/3 bg-zinc-800 rounded-lg" />
                  <div className="h-20 w-full bg-zinc-800 rounded-lg" />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-28 rounded-xl bg-zinc-800" />
                ))}
              </div>
            </div>
          ) : person ? (
            <>
              {/* Actor Header Card */}
              <div className="flex flex-col sm:flex-row gap-6 items-center sm:items-start p-5 rounded-2xl bg-black/40 border border-white/5">
                <div className="relative w-32 sm:w-40 aspect-[2/3] rounded-2xl overflow-hidden bg-zinc-900 border border-white/10 shrink-0 shadow-xl">
                  {person.profileUrl ? (
                    <img
                      src={person.profileUrl}
                      alt={person.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-3xl font-black text-amber-400 bg-emerald-950">
                      {person.name[0]}
                    </div>
                  )}
                  {person.popularity && (
                    <div className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-black/80 backdrop-blur-md border border-white/10 text-[10px] font-mono text-amber-400 font-bold flex items-center gap-1">
                      <Sparkles className="w-2.5 h-2.5 text-amber-400" />
                      <span>{person.popularity}</span>
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-2 min-w-0 flex-1 text-center sm:text-left">
                  <h1 className="text-2xl sm:text-3xl font-extrabold text-white font-display tracking-tight">
                    {person.name}
                  </h1>

                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3 text-xs text-zinc-400">
                    {person.knownForDepartment && (
                      <span className="px-2 py-0.5 rounded bg-amber-400/10 text-amber-300 font-semibold border border-amber-400/20">
                        {person.knownForDepartment}
                      </span>
                    )}
                    {person.birthday && (
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-zinc-500" />
                        <span>Born {person.birthday}</span>
                      </span>
                    )}
                    {person.placeOfBirth && (
                      <span className="flex items-center gap-1 truncate max-w-[240px]">
                        <MapPin className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                        <span className="truncate">{person.placeOfBirth}</span>
                      </span>
                    )}
                  </div>

                  {/* Biography text */}
                  {person.biography && (
                    <div className="mt-2 text-xs sm:text-sm text-zinc-300 leading-relaxed">
                      <p className={isBioExpanded ? '' : 'line-clamp-3'}>
                        {person.biography}
                      </p>
                      {person.biography.length > 200 && (
                        <button
                          onClick={() => setIsBioExpanded(!isBioExpanded)}
                          className="mt-1 text-xs font-semibold text-amber-400 hover:text-amber-300 cursor-pointer"
                        >
                          {isBioExpanded ? 'Read less' : 'Read more biography...'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Chronological Filmography Header & Tabs */}
              <div className="space-y-4 pt-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold font-display text-white tracking-tight flex items-center gap-2">
                      <Film className="w-5 h-5 text-amber-400" />
                      Filmography & Credits
                    </h2>
                    <span className="text-xs text-zinc-400 font-mono">
                      Spanning from latest to oldest work ({filteredCredits.length} titles)
                    </span>
                  </div>

                  {/* Filter Tabs */}
                  <div className="flex items-center gap-1 bg-black/40 p-1 rounded-xl border border-white/5 self-start sm:self-auto text-xs">
                    <button
                      onClick={() => setFilterType('all')}
                      className={`px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                        filterType === 'all'
                          ? 'bg-amber-400 text-black font-bold shadow'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      All Works
                    </button>
                    <button
                      onClick={() => setFilterType('movie')}
                      className={`px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                        filterType === 'movie'
                          ? 'bg-amber-400 text-black font-bold shadow'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      Movies
                    </button>
                    <button
                      onClick={() => setFilterType('tv')}
                      className={`px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                        filterType === 'tv'
                          ? 'bg-amber-400 text-black font-bold shadow'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      TV Shows
                    </button>
                  </div>
                </div>

                {/* Landscape Filmography Cards Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {filteredCredits.map(credit => {
                    const stub: NormalizedMediaStub = {
                      id: `tmdb-${credit.mediaType}-${credit.id}`,
                      tmdbId: credit.id,
                      title: credit.title,
                      mediaType: credit.mediaType,
                      year: credit.year,
                      voteAverage: credit.voteAverage,
                      posterUrl: credit.posterUrl,
                      backdropUrl: credit.backdropUrl || credit.posterUrl,
                      overview: credit.overview
                    };

                    return (
                      <div
                        key={`${credit.mediaType}-${credit.id}`}
                        onClick={() => {
                          onSelectMedia(stub);
                          onClose();
                        }}
                        className="group flex items-stretch gap-3.5 p-3 rounded-2xl bg-black/30 border border-white/5 hover:border-amber-400/50 hover:bg-white/[0.04] transition-all cursor-pointer shadow-sm hover:shadow-amber-950/20"
                      >
                        {/* Landscape / Portrait Image */}
                        <div className="relative w-20 sm:w-24 aspect-[2/3] rounded-xl overflow-hidden bg-zinc-900 shrink-0 border border-white/10 group-hover:scale-102 transition-transform">
                          <MediaImage
                            src={credit.posterUrl}
                            alt={credit.title}
                            aspectRatio="poster"
                            mediaType={credit.mediaType}
                            title={credit.title}
                            year={credit.year}
                          />
                          <div className="absolute top-1 left-1 px-1 py-0.5 rounded bg-black/80 text-[9px] font-mono font-bold text-zinc-300">
                            {credit.mediaType === 'tv' ? 'TV' : 'Film'}
                          </div>
                        </div>

                        {/* Text and details */}
                        <div className="flex flex-col justify-between min-w-0 flex-1 py-0.5">
                          <div>
                            <div className="flex items-center justify-between gap-1">
                              <h3 className="text-xs sm:text-sm font-bold text-white group-hover:text-amber-300 transition-colors truncate">
                                {credit.title}
                              </h3>
                              {credit.year && (
                                <span className="text-[11px] font-mono text-zinc-400 shrink-0 font-semibold">
                                  {credit.year}
                                </span>
                              )}
                            </div>

                            <p className="text-[11px] text-zinc-400 font-medium truncate mt-0.5">
                              Role: <span className="text-zinc-200">{credit.character || 'Self / Cast'}</span>
                            </p>

                            {credit.overview && (
                              <p className="text-[11px] text-zinc-500 line-clamp-2 mt-1 leading-relaxed">
                                {credit.overview}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center justify-between pt-1">
                            {credit.voteAverage > 0 ? (
                              <span className="flex items-center gap-1 text-[11px] font-mono font-bold text-amber-300">
                                <Star className="w-3 h-3 fill-amber-300 text-amber-300" />
                                {credit.voteAverage.toFixed(1)}
                              </span>
                            ) : (
                              <span className="text-[10px] text-zinc-500 font-mono">Unrated</span>
                            )}
                            <span className="text-[10px] text-amber-400 font-semibold group-hover:translate-x-0.5 transition-transform">
                              View Details ›
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            <div className="py-12 text-center text-zinc-400 text-sm">
              No artist profile found.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
