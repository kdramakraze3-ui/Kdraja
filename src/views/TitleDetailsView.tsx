import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  ArrowLeft,
  Share2,
  Play,
  Film,
  Tv,
  Heart,
  FolderPlus,
  Check,
  Star,
  X,
  Smartphone,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  Sparkles
} from 'lucide-react';
import {
  NormalizedMedia,
  NormalizedMediaStub,
  SeasonInfo,
  EpisodeInfo,
  TrackingRecord,
  CustomList,
  WatchStatus,
  RecommendationItem,
  TrailerRecapInfo
} from '../types/index.js';
import { api, withPosterRefreshParam } from '../services/api.js';
import { usePosterRefreshToken } from '../hooks/usePosterRefreshToken.js';
import { usePosterUrlPattern, usePosterOrientation } from '../hooks/usePosterUrlPattern.js';
import { buildPosterFromPattern, getTmdbPosterForOrientation } from '../utils/posterPattern.js';
import { useRouter } from '../router/index.js';
import { MediaImage } from '../components/common/MediaImage.js';
import { TrackButton } from '../components/common/TrackButton.js';
import { MediaCard } from '../components/media/MediaCard.js';
import { ActorProfileModal } from '../components/media/ActorProfileModal.js';
import { ShareCardModal } from '../components/media/ShareCardModal.js';
import { UniverseWatchOrder } from '../components/media/UniverseWatchOrder.js';
import { BackdropTrailerPlayer } from '../components/common/BackdropTrailerPlayer.js';
import { NuvioTargetMedia, launchNuvioAction } from '../utils/nuvioCompanion.js';
import { STANDARD_NORMAL_PALETTE } from '../utils/trendingTheme.js';
import {
  extractProminentPosterPalette,
  extendFallbackPalette,
  PosterProminentPalette
} from '../utils/posterPalette.js';
import { buildHeroBoundaryVars, buildPosterBoundaryVars, usePosterColorGlow } from '../hooks/usePosterColorGlow.js';
import { isEligibleForIconicMoment } from '../utils/iconicMoment.js';
import {
  ADDONS_UPDATED_EVENT,
  formatSeasonRecapBadge,
  formatSeasonRecapLabel,
  normalizeSeasonRecaps
} from '../utils/seasonRecap.js';

interface FranchisePosterCardProps {
  part: {
    id: number;
    title: string;
    year?: number;
    posterUrl?: string;
    nativePosterUrl?: string;
    backdropUrl?: string;
    nativeBackdropUrl?: string;
    relationType?: string;
  };
  isCurrent: boolean;
  onNavigate: () => void;
}

const FranchisePosterCard: React.FC<FranchisePosterCardProps> = ({ part, isCurrent, onNavigate }) => {
  const posterRefreshToken = usePosterRefreshToken();
  const { pattern, isCustom, orientation } = usePosterUrlPattern();
  const isLandscape = orientation === 'landscape';
  const targetShape = isLandscape ? 'landscape' : 'portrait';
  const customPatternUrl =
    isCustom && part.id
      ? buildPosterFromPattern(
          pattern,
          { mediaType: 'movie', tmdbId: part.id, id: String(part.id) },
          targetShape
        )
      : null;
  const fallbackSrc = getTmdbPosterForOrientation(part, orientation);
  const src = customPatternUrl
    ? withPosterRefreshParam(customPatternUrl, posterRefreshToken)
    : fallbackSrc;

  const { glowRef, glowStyle } = usePosterColorGlow<HTMLDivElement>({
    src,
    fallbackSrc
  });

  return (
    <div
      ref={glowRef}
      style={glowStyle}
      className={`group/franchise relative flex-none ${
        isLandscape
          ? 'w-[228px] sm:w-[264px] md:w-[300px]'
          : 'w-[144px] sm:w-[172px] md:w-[196px] lg:w-[214px]'
      } rounded-2xl overflow-hidden border poster-glow-boundary transition-transform duration-200 ${
        isCurrent
          ? 'bg-white/[0.1] ring-1 ring-white/60'
          : 'bg-white/[0.04] hover:-translate-y-0.5'
      }`}
    >
      {!isCurrent && (
        <button
          type="button"
          title={part.title}
          aria-label={`View ${part.title}`}
          onClick={onNavigate}
          className="absolute inset-0 z-10 w-full h-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 rounded-2xl bg-transparent"
        />
      )}
      <div className={`relative ${isLandscape ? 'aspect-video' : 'aspect-[2/3]'} w-full overflow-hidden pointer-events-none`}>
        <MediaImage
          src={src}
          fallbackSrc={fallbackSrc}
          alt={part.title}
          aspectRatio={isLandscape ? 'backdrop' : 'poster'}
          mediaType="movie"
          mediaId={String(part.id)}
          tmdbId={part.id}
          title={part.title}
          year={part.year}
          className="w-full h-full"
        />
        {isLandscape && !customPatternUrl && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-3 pt-5 pb-2">
            <p className="text-xs font-semibold text-white truncate drop-shadow-sm">{part.title}</p>
            {part.year && (
              <p className="text-[10px] font-mono text-zinc-300/90 tabular-nums">{part.year}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

interface TitleDetailsViewProps {
  mediaType: 'movie' | 'tv';
  mediaId: string;
  initialSeason?: number;
  trackingMap: Record<string, TrackingRecord>;
  lists: CustomList[];
  onTrackingUpdated: (tracking: TrackingRecord) => void;
  onListsUpdated: () => void;
  onOpenNuvio?: (media: NormalizedMediaStub | NuvioTargetMedia) => void;
}

const TECHNICAL_CHAR_PAREN_RE =
  /\s*\((?:voice|uncredited|archive footage|archive sound|cameo|uncredited voice|singing voice|scenes deleted|stunts|motion capture|credit only|as\s+[^)]*|episodes?\s*[^)]*|seasons?\s*[^)]*|young|older|child|teen|flashback|narrator|self|himself|herself|various|additional voices)[^)]*\)/gi;

const NOISE_CHAR_PART_RE =
  /^(?:himself|herself|self|narrator|various|additional voices|background|uncredited|voice|young\s+|old\s+|older\s+|baby\s+|child\s+|teen\s+|flashback\s+)/i;

function cleanCharacterName(raw?: string): string {
  if (!raw) return '';
  let working = raw.replace(TECHNICAL_CHAR_PAREN_RE, '').trim();
  const parenAliases: string[] = [];
  working = working.replace(/\s*\(([^()]{2,34})\)\s*/g, (_m, inner) => {
    const cleanInner = String(inner || '').trim();
    if (
      cleanInner &&
      !NOISE_CHAR_PART_RE.test(cleanInner) &&
      !/\b(?:episode|season|credited|voice|segment|pilot|uncredited|archive|cameo|footage)\b/i.test(cleanInner)
    ) {
      parenAliases.push(cleanInner);
    }
    return ' ';
  });
  working = working.replace(/\s+/g, ' ').trim();
  const rawParts = working
    .split(/\s*\/\s*|\s+a\.?k\.?a\.?\s+/i)
    .map(p => p.replace(/\s+/g, ' ').trim())
    .filter(p => p.length > 0 && !NOISE_CHAR_PART_RE.test(p));
  const distinctParts: string[] = [];
  const seen = new Set<string>();
  for (const part of [...rawParts, ...parenAliases]) {
    const key = part.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      distinctParts.push(part);
    }
  }
  if (distinctParts.length >= 2) return `${distinctParts[0]} / ${distinctParts[1]}`;
  return distinctParts[0] || working.replace(/["“”]/g, '').trim();
}

function toGenreSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export const TitleDetailsView: React.FC<TitleDetailsViewProps> = ({
  mediaType,
  mediaId,
  initialSeason,
  trackingMap,
  lists,
  onTrackingUpdated,
  onListsUpdated,
  onOpenNuvio
}) => {
  const { navigate, goBack } = useRouter();
  const posterRefreshToken = usePosterRefreshToken();
  const orientation = usePosterOrientation();

  const [details, setDetails] = useState<NormalizedMedia | null>(null);
  const [isLoadingDetails, setIsLoadingDetails] = useState(true);
  const [logoFailed, setLogoFailed] = useState(false);
  const [isOverviewExpanded, setIsOverviewExpanded] = useState(false);
  const [palette, setPalette] = useState<PosterProminentPalette>(() =>
    extendFallbackPalette(STANDARD_NORMAL_PALETTE)
  );

  // TV Season & Episode state
  const [selectedSeasonNumber, setSelectedSeasonNumber] = useState<number>(
    initialSeason && initialSeason > 0 ? initialSeason : 1
  );
  const [seasonData, setSeasonData] = useState<SeasonInfo | null>(null);
  const [isLoadingSeason, setIsLoadingSeason] = useState(false);

  // Modals & Popovers
  const [selectedPersonId, setSelectedPersonId] = useState<number | null>(null);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [isTrailerPlaying, setIsTrailerPlaying] = useState(false);
  const [resolvedTrailerKey, setResolvedTrailerKey] = useState<string | null>(null);
  const [seasonAddonTrailerKey, setSeasonAddonTrailerKey] = useState<string | null>(null);
  const [seasonRecaps, setSeasonRecaps] = useState<TrailerRecapInfo[]>([]);
  const [recapAddonName, setRecapAddonName] = useState<string>('');
  const [activeRecapVideo, setActiveRecapVideo] = useState<TrailerRecapInfo | null>(null);
  const activeRecapVideoRef = useRef<TrailerRecapInfo | null>(null);
  activeRecapVideoRef.current = activeRecapVideo;
  const [addonRevision, setAddonRevision] = useState(0);
  const [availableIconicMoment, setAvailableIconicMoment] = useState<{
    videoId: string;
    title: string;
    quote?: string;
    character?: string;
    seasonNumber: number;
    mediaType?: 'tv' | 'movie';
  } | null>(null);
  const [activeIconicMoment, setActiveIconicMoment] = useState<{
    videoId: string;
    title: string;
    quote?: string;
    character?: string;
    seasonNumber: number;
    mediaType?: 'tv' | 'movie';
  } | null>(null);
  const [iconicMomentMode, setIconicMomentMode] = useState(false);
  const [isLoadingIconicMoment, setIsLoadingIconicMoment] = useState(false);
  const [iconicMomentError, setIconicMomentError] = useState<string | null>(null);
  const iconicRequestSeqRef = useRef(0);
  const iconicMomentModeRef = useRef(false);
  iconicMomentModeRef.current = iconicMomentMode;
  const [isSeasonSynopsisExpanded, setIsSeasonSynopsisExpanded] = useState(false);
  const [showCollectionsMenu, setShowCollectionsMenu] = useState(false);
  const [showHeroRatingMenu, setShowHeroRatingMenu] = useState(false);
  const [artworkViewerMode, setArtworkViewerMode] = useState<'poster' | 'backdrop' | null>(null);

  // Recommendations
  const [moreLikeThisItems, setMoreLikeThisItems] = useState<RecommendationItem[]>([]);
  const [isLoadingMoreLikeThis, setIsLoadingMoreLikeThis] = useState(false);

  const collectionsRef = useRef<HTMLDivElement | null>(null);
  const ratingRef = useRef<HTMLDivElement | null>(null);
  const seasonsCarouselRef = useRef<HTMLDivElement | null>(null);
  const episodesCarouselRef = useRef<HTMLDivElement | null>(null);
  const castCarouselRef = useRef<HTMLDivElement | null>(null);
  const franchiseCarouselRef = useRef<HTMLDivElement | null>(null);
  const similarCarouselRef = useRef<HTMLDivElement | null>(null);
  const heroStageRef = useRef<HTMLElement | null>(null);
  const isTrailerPlayingRef = useRef(isTrailerPlaying);
  isTrailerPlayingRef.current = isTrailerPlaying;
  const userPressedVideoBtnRef = useRef(false);

  // Resolve numeric TMDB ID if available
  const numericTmdbId = useMemo(() => {
    if (details?.tmdbId) return details.tmdbId;
    const match = mediaId.match(/^(?:tmdb-(?:movie|tv)-|tmdb:)?(\d+)$/i);
    return match ? parseInt(match[1], 10) : undefined;
  }, [details?.tmdbId, mediaId]);

  const canonicalId = details?.id || mediaId;

  const currentTracking: TrackingRecord | undefined =
    trackingMap[canonicalId] ||
    trackingMap[mediaId] ||
    (numericTmdbId ? trackingMap[`tmdb-${mediaType}-${numericTmdbId}`] : undefined);

  const [watchStatus, setWatchStatus] = useState<WatchStatus>(currentTracking?.status || 'untracked');
  const [userRating, setUserRating] = useState<number | undefined>(currentTracking?.userRating);
  const [isFavorite, setIsFavorite] = useState<boolean>(currentTracking?.favorite || false);
  const [watchedEpisodes, setWatchedEpisodes] = useState<string[]>(currentTracking?.watchedEpisodes || []);

  useEffect(() => {
    if (currentTracking) {
      setWatchStatus(currentTracking.status);
      setUserRating(currentTracking.userRating);
      setIsFavorite(currentTracking.favorite);
      setWatchedEpisodes(currentTracking.watchedEpisodes || []);
    } else {
      setWatchStatus('untracked');
      setUserRating(undefined);
      setIsFavorite(false);
      setWatchedEpisodes([]);
    }
  }, [currentTracking]);

  // Reset per-title state on navigation
  useEffect(() => {
    setDetails(null);
    setIsOverviewExpanded(false);
    setLogoFailed(false);
    setSeasonData(null);
    setMoreLikeThisItems([]);
    setIsTrailerPlaying(false);
    setResolvedTrailerKey(null);
    setSeasonAddonTrailerKey(null);
    setSeasonRecaps([]);
    setRecapAddonName('');
    setActiveRecapVideo(null);
    setAvailableIconicMoment(null);
    setActiveIconicMoment(null);
    setIconicMomentMode(false);
    setIsLoadingIconicMoment(false);
    setIconicMomentError(null);
    iconicRequestSeqRef.current += 1;
    setIsSeasonSynopsisExpanded(false);
    userPressedVideoBtnRef.current = false;
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [mediaType, mediaId]);

  useEffect(() => {
    setSelectedSeasonNumber(initialSeason && initialSeason > 0 ? initialSeason : 1);
  }, [mediaType, mediaId, initialSeason]);

  useEffect(() => {
    const onAddonsUpdated = () => setAddonRevision(r => r + 1);
    window.addEventListener(ADDONS_UPDATED_EVENT, onAddonsUpdated);
    return () => window.removeEventListener(ADDONS_UPDATED_EVENT, onAddonsUpdated);
  }, []);

  // Close popovers on outside click & Escape for artwork/trailer modals
  useEffect(() => {
    if (!showCollectionsMenu && !showHeroRatingMenu) return;
    const onDocClick = (e: MouseEvent) => {
      if (showCollectionsMenu && collectionsRef.current && !collectionsRef.current.contains(e.target as Node)) {
        setShowCollectionsMenu(false);
      }
      if (showHeroRatingMenu && ratingRef.current && !ratingRef.current.contains(e.target as Node)) {
        setShowHeroRatingMenu(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [showCollectionsMenu, showHeroRatingMenu]);

  useEffect(() => {
    if (!artworkViewerMode && !isTrailerPlaying) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (artworkViewerMode) setArtworkViewerMode(null);
        if (isTrailerPlaying) {
          setIsTrailerPlaying(false);
          setActiveIconicMoment(null);
          setActiveRecapVideo(null);
          setIconicMomentMode(false);
          setIsLoadingIconicMoment(false);
          setIconicMomentError(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [artworkViewerMode, isTrailerPlaying]);

  useEffect(() => {
    setIsSeasonSynopsisExpanded(false);
    setAvailableIconicMoment(null);
    setActiveIconicMoment(null);
    setActiveRecapVideo(null);
    setIconicMomentMode(false);
    setIsLoadingIconicMoment(false);
    setIconicMomentError(null);
    iconicRequestSeqRef.current += 1;
    if (activeRecapVideoRef.current || iconicMomentModeRef.current) {
      setIsTrailerPlaying(false);
    }
    userPressedVideoBtnRef.current = false;
  }, [selectedSeasonNumber]);

  // Fetch main title details
  useEffect(() => {
    let active = true;
    setIsLoadingDetails(true);

    api
      .getDetails(mediaType, mediaId)
      .then(res => {
        if (!active) return;
        setDetails(res);
        if (res?.trailerKey) setResolvedTrailerKey(res.trailerKey);
        setIsLoadingDetails(false);
      })
      .catch(err => {
        console.warn('[TitleDetailsView] Failed loading details:', err);
        if (active) setIsLoadingDetails(false);
      });

    return () => {
      active = false;
    };
  }, [mediaType, mediaId]);

  // Extract pixel-derived prominent color palette from poster artwork
  useEffect(() => {
    const primaryArt = details?.posterUrl
      ? withPosterRefreshParam(details.posterUrl, posterRefreshToken)
      : details?.backdropUrl;
    const secondaryArt = details?.backdropUrl || details?.posterUrl;
    if (!primaryArt) {
      setPalette(extendFallbackPalette(STANDARD_NORMAL_PALETTE));
      return;
    }
    let active = true;
    extractProminentPosterPalette(primaryArt, STANDARD_NORMAL_PALETTE, secondaryArt)
      .then(extracted => {
        if (active && extracted) setPalette(extracted);
      })
      .catch(() => {
        if (active) setPalette(extendFallbackPalette(STANDARD_NORMAL_PALETTE));
      });
    return () => {
      active = false;
    };
  }, [details?.posterUrl, details?.backdropUrl, posterRefreshToken]);

  // Fetch TV season episodes
  useEffect(() => {
    if (mediaType !== 'tv') return;
    const lookup = numericTmdbId || mediaId;
    if (!lookup) return;
    let active = true;
    setIsLoadingSeason(true);
    api
      .getSeason(lookup, selectedSeasonNumber)
      .then(res => {
        if (active) {
          setSeasonData(res);
          setIsLoadingSeason(false);
        }
      })
      .catch(() => {
        if (active) setIsLoadingSeason(false);
      });
    return () => {
      active = false;
    };
  }, [mediaType, mediaId, numericTmdbId, selectedSeasonNumber]);

  // Fetch season recaps & seasonal trailer from installed addon (e.g. Streailer)
  useEffect(() => {
    if (mediaType !== 'tv') {
      setSeasonRecaps([]);
      setSeasonAddonTrailerKey(null);
      setRecapAddonName('');
      return;
    }
    const lookupId = numericTmdbId || details?.imdbId || mediaId;
    if (!lookupId) return;

    let active = true;
    api
      .getStreailerVideos('tv', lookupId, {
        season: selectedSeasonNumber,
        imdbId: details?.imdbId
      })
      .then(res => {
        if (!active) return;
        if (!res || res.disabled) {
          setSeasonRecaps([]);
          setSeasonAddonTrailerKey(null);
          setRecapAddonName('');
          if (activeRecapVideoRef.current) {
            setIsTrailerPlaying(false);
          }
          setActiveRecapVideo(null);
          return;
        }
        const normalized = normalizeSeasonRecaps(res.recaps, res.recap);
        setSeasonRecaps(normalized);
        setSeasonAddonTrailerKey(res.trailer?.key || null);
        setRecapAddonName(res.addonName || 'Streailer');
        if (
          activeRecapVideoRef.current &&
          !normalized.some(r => r.key === activeRecapVideoRef.current?.key)
        ) {
          setIsTrailerPlaying(false);
          setActiveRecapVideo(null);
        }
      })
      .catch(() => {
        if (!active) return;
        setSeasonRecaps([]);
        setSeasonAddonTrailerKey(null);
      });

    return () => {
      active = false;
    };
  }, [mediaType, mediaId, numericTmdbId, details?.imdbId, selectedSeasonNumber, addonRevision]);

  // One-time iconic moment clip lookup & auto-play:
  // Strictly gated to completed/ended TV series and released movies.
  useEffect(() => {
    if (!numericTmdbId || numericTmdbId <= 0 || isLoadingDetails || !details?.title) {
      return;
    }
    const eligible = isEligibleForIconicMoment({
      mediaType,
      status: details.status,
      releaseDate: details.releaseDate
    });
    if (!eligible) {
      return;
    }

    const seasonMeta =
      mediaType === 'tv'
        ? details.seasons?.find(s => s.seasonNumber === selectedSeasonNumber)
        : undefined;

    let active = true;
    const request =
      mediaType === 'movie'
        ? api.getIconicMovieMoment({
            tmdbId: numericTmdbId,
            title: details.title,
            mediaId: canonicalId,
            imdbId: details.imdbId,
            year: details.year,
            status: details.status,
            releaseDate: details.releaseDate
          })
        : api.getIconicSeasonMoment({
            tmdbId: numericTmdbId,
            seasonNumber: selectedSeasonNumber,
            title: details.title,
            mediaId: canonicalId,
            imdbId: details.imdbId,
            seasonName: seasonMeta?.name,
            year: details.year,
            status: details.status
          });

    request
      .then(moment => {
        if (!active || !moment || !moment.videoId) return;
        setAvailableIconicMoment({
          videoId: moment.videoId,
          title: moment.title,
          quote: moment.quote,
          character: moment.character,
          seasonNumber: moment.seasonNumber,
          mediaType
        });
      })
      .catch(() => {
        // Silent no-op when no iconic clip is matched
      });

    return () => {
      active = false;
    };
  }, [
    mediaType,
    canonicalId,
    numericTmdbId,
    selectedSeasonNumber,
    isLoadingDetails,
    details?.title,
    details?.imdbId,
    details?.year,
    details?.status,
    details?.releaseDate,
    details?.seasons
  ]);

  // Fetch "More like this" recommendations (sourced from Simkl)
  const targetRecommendationSeedId = useMemo(() => {
    if (numericTmdbId && numericTmdbId > 0) {
      return `tmdb-${mediaType}-${numericTmdbId}`;
    }
    return details?.imdbId || mediaId;
  }, [numericTmdbId, mediaType, details?.imdbId, mediaId]);

  useEffect(() => {
    let active = true;
    setIsLoadingMoreLikeThis(true);
    api
      .getMoreLikeThis(targetRecommendationSeedId, mediaType)
      .then(res => {
        if (!active) return;
        if (res && Array.isArray(res.items) && res.items.length > 0) {
          setMoreLikeThisItems(res.items);
        }
        setIsLoadingMoreLikeThis(false);
      })
      .catch(() => {
        if (active) setIsLoadingMoreLikeThis(false);
      });
    return () => {
      active = false;
    };
  }, [targetRecommendationSeedId, mediaType]);

  const mediaStub: NormalizedMediaStub = useMemo(
    () => ({
      id: canonicalId,
      tmdbId: numericTmdbId,
      tvdbId: details?.tvdbId,
      imdbId: details?.imdbId,
      title: details?.title || 'Loading...',
      originalTitle: details?.originalTitle,
      mediaType,
      year: details?.year,
      voteAverage: details?.voteAverage || 0,
      posterUrl: details?.posterUrl || '',
      backdropUrl: details?.backdropUrl || '',
      logoUrl: details?.logoUrl,
      overview: details?.overview,
      genres: details?.genres,
      numberOfSeasons: details?.numberOfSeasons
    }),
    [canonicalId, numericTmdbId, details, mediaType]
  );

  const saveTrackingState = async (updates: Partial<TrackingRecord>) => {
    try {
      const res = await api.saveTracking({
        mediaId: canonicalId,
        mediaType,
        title: details?.title || mediaId,
        posterUrl: details?.posterUrl,
        backdropUrl: details?.backdropUrl,
        year: details?.year,
        genres: details?.genres,
        status: updates.status ?? watchStatus,
        favorite: updates.favorite ?? isFavorite,
        userRating: updates.userRating !== undefined ? updates.userRating : userRating,
        notes: currentTracking?.notes,
        watchedEpisodes: updates.watchedEpisodes ?? watchedEpisodes
      });
      if (res?.tracking) onTrackingUpdated(res.tracking);
    } catch (err) {
      console.error('[TitleDetailsView] Failed saving tracking:', err);
    }
  };

  const toggleEpisodeWatched = (seasonNum: number, epNum: number) => {
    const key = `S${String(seasonNum).padStart(2, '0')}E${String(epNum).padStart(2, '0')}`;
    const newEpisodes = watchedEpisodes.includes(key)
      ? watchedEpisodes.filter(e => e !== key)
      : [...watchedEpisodes, key];
    setWatchedEpisodes(newEpisodes);

    let newStatus = watchStatus;
    if (newEpisodes.length > 0 && (watchStatus === 'untracked' || watchStatus === 'plan_to_watch')) {
      newStatus = 'watching';
      setWatchStatus('watching');
    }
    saveTrackingState({
      watchedEpisodes: newEpisodes,
      status: newStatus,
      lastWatchedSeason: seasonNum,
      lastWatchedEpisode: epNum
    });
  };

  const handleToggleList = async (listId: string) => {
    try {
      await api.toggleListItem(listId, canonicalId);
      onListsUpdated();
    } catch (err) {
      console.error('[TitleDetailsView] List update error:', err);
    }
  };

  const handleQuickActionSimilar = async (
    action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite',
    targetMedia: NormalizedMediaStub
  ) => {
    const existing = trackingMap[targetMedia.id];
    const nextStatus: WatchStatus =
      action === 'toggle-watched'
        ? existing?.status === 'watched'
          ? 'untracked'
          : 'watched'
        : action === 'toggle-watchlist'
        ? existing?.status === 'plan_to_watch'
          ? 'untracked'
          : 'plan_to_watch'
        : existing?.status || 'untracked';
    const nextFav = action === 'toggle-favorite' ? !existing?.favorite : existing?.favorite || false;

    const res = await api.saveTracking({
      mediaId: targetMedia.id,
      mediaType: targetMedia.mediaType,
      title: targetMedia.title,
      posterUrl: targetMedia.posterUrl,
      backdropUrl: targetMedia.backdropUrl,
      year: targetMedia.year,
      genres: targetMedia.genres,
      status: nextStatus,
      favorite: nextFav
    });
    if (res?.tracking) onTrackingUpdated(res.tracking);
  };

  const nextWatchTarget = useMemo(() => {
    if (mediaType === 'movie') return { season: 1, episode: 1 };
    if (currentTracking?.lastWatchedSeason && currentTracking?.lastWatchedEpisode) {
      return {
        season: currentTracking.lastWatchedSeason,
        episode: currentTracking.lastWatchedEpisode
      };
    }
    if (seasonData?.episodes && seasonData.episodes.length > 0 && watchedEpisodes.length > 0) {
      const unwatched = seasonData.episodes.find(
        ep => !watchedEpisodes.includes(`S${String(ep.seasonNumber).padStart(2, '0')}E${String(ep.episodeNumber).padStart(2, '0')}`)
      );
      if (unwatched) return { season: unwatched.seasonNumber, episode: unwatched.episodeNumber };
    }
    return { season: selectedSeasonNumber || 1, episode: 1 };
  }, [mediaType, currentTracking, seasonData, watchedEpisodes, selectedSeasonNumber]);

  const handlePrimaryWatch = () => {
    if (mediaType === 'movie') {
      navigate(`/sources/movie/${encodeURIComponent(mediaId)}`);
    } else {
      navigate(`/sources/tv/${encodeURIComponent(mediaId)}/${nextWatchTarget.season}/${nextWatchTarget.episode}`);
    }
  };

  const handleLaunchNuvio = () => {
    const isTv = mediaType === 'tv';
    const canonicalSeriesId = details?.imdbId || (numericTmdbId ? String(numericTmdbId) : details?.title || mediaId);
    const hasProgress = (currentTracking?.progressPercent || 0) > 0 && (currentTracking?.progressPercent || 0) < 95;
    const actionType = hasProgress ? 'resume' : 'play';

    const target: NuvioTargetMedia = {
      title: details?.title || mediaId,
      mediaType: isTv ? 'episode' : 'movie',
      tmdbId: numericTmdbId,
      tvdbId: details?.tvdbId,
      imdbId: details?.imdbId,
      seasonNumber: isTv ? nextWatchTarget.season : undefined,
      episodeNumber: isTv ? nextWatchTarget.episode : undefined,
      episodeId: isTv ? `${canonicalSeriesId}:${nextWatchTarget.season}:${nextWatchTarget.episode}` : undefined,
      year: details?.year,
      posterUrl: details?.posterUrl || '',
      backdropUrl: details?.backdropUrl || '',
      overview: details?.overview,
      action: actionType,
      progressPercent: currentTracking?.progressPercent
    };

    if (onOpenNuvio) {
      onOpenNuvio(target);
    } else {
      launchNuvioAction(target, actionType, 'direct');
    }
  };

  const scrollToHeroStageIfOffscreen = () => {
    const el = heroStageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.top < 0 || rect.bottom < 140) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const primarySeasonRecap = seasonRecaps[0] || null;
  const isPlayingRecap = isTrailerPlaying && Boolean(activeRecapVideo);
  const isPlayingIconic = isTrailerPlaying && !activeRecapVideo && iconicMomentMode;
  const isPlayingOfficialTrailer = isTrailerPlaying && !activeRecapVideo && !iconicMomentMode;

  const closeBackdropPlayer = () => {
    iconicRequestSeqRef.current += 1;
    setIsTrailerPlaying(false);
    setActiveIconicMoment(null);
    setActiveRecapVideo(null);
    setIconicMomentMode(false);
    setIsLoadingIconicMoment(false);
    setIconicMomentError(null);
  };

  const handleToggleSeriesTrailer = () => {
    userPressedVideoBtnRef.current = true;
    setShowHeroRatingMenu(false);
    setShowCollectionsMenu(false);
    if (isPlayingOfficialTrailer) {
      closeBackdropPlayer();
      return;
    }
    iconicRequestSeqRef.current += 1;
    setIconicMomentMode(false);
    setIsLoadingIconicMoment(false);
    setIconicMomentError(null);
    setActiveIconicMoment(null);
    setActiveRecapVideo(null);
    setIsTrailerPlaying(true);
    scrollToHeroStageIfOffscreen();
  };

  const handlePlaySeasonRecap = (recap: TrailerRecapInfo) => {
    userPressedVideoBtnRef.current = true;
    setShowHeroRatingMenu(false);
    setShowCollectionsMenu(false);
    if (isTrailerPlaying && activeRecapVideo?.key === recap.key) {
      closeBackdropPlayer();
      return;
    }
    iconicRequestSeqRef.current += 1;
    setIconicMomentMode(false);
    setIsLoadingIconicMoment(false);
    setIconicMomentError(null);
    setActiveIconicMoment(null);
    setActiveRecapVideo(recap);
    setIsTrailerPlaying(true);
    scrollToHeroStageIfOffscreen();
  };

  const handleToggleIconicMoment = async () => {
    userPressedVideoBtnRef.current = true;
    setShowHeroRatingMenu(false);
    setShowCollectionsMenu(false);
    if (isPlayingIconic) {
      closeBackdropPlayer();
      return;
    }

    setActiveRecapVideo(null);
    setIconicMomentMode(true);
    setIconicMomentError(null);
    setIsTrailerPlaying(true);
    scrollToHeroStageIfOffscreen();

    if (
      availableIconicMoment &&
      (mediaType === 'movie' || availableIconicMoment.seasonNumber === selectedSeasonNumber)
    ) {
      setActiveIconicMoment(availableIconicMoment);
      setIsLoadingIconicMoment(false);
      return;
    }

    if (!numericTmdbId || numericTmdbId <= 0 || !details?.title) {
      setActiveIconicMoment(null);
      setIsLoadingIconicMoment(false);
      setIconicMomentError('No iconic moment clip found for this title.');
      return;
    }

    const seq = ++iconicRequestSeqRef.current;
    const seasonMeta =
      mediaType === 'tv'
        ? details.seasons?.find(s => s.seasonNumber === selectedSeasonNumber)
        : undefined;

    setActiveIconicMoment(null);
    setIsLoadingIconicMoment(true);

    try {
      const moment =
        mediaType === 'movie'
          ? await api.getIconicMovieMoment({
              tmdbId: numericTmdbId,
              title: details.title,
              mediaId: canonicalId,
              imdbId: details.imdbId,
              year: details.year,
              status: details.status,
              releaseDate: details.releaseDate,
              manual: true
            })
          : await api.getIconicSeasonMoment({
              tmdbId: numericTmdbId,
              seasonNumber: selectedSeasonNumber,
              title: details.title,
              mediaId: canonicalId,
              imdbId: details.imdbId,
              seasonName: seasonMeta?.name,
              year: details.year,
              status: details.status,
              manual: true
            });

      if (iconicRequestSeqRef.current !== seq) return;
      setIsLoadingIconicMoment(false);

      if (moment && moment.videoId) {
        const mapped = {
          videoId: moment.videoId,
          title: moment.title,
          quote: moment.quote,
          character: moment.character,
          seasonNumber: moment.seasonNumber,
          mediaType
        };
        setAvailableIconicMoment(mapped);
        setActiveIconicMoment(mapped);
        setIconicMomentError(null);
      } else {
        setActiveIconicMoment(null);
        setIconicMomentError(
          mediaType === 'tv'
            ? `No iconic moment clip found for Season ${selectedSeasonNumber}.`
            : 'No iconic moment clip found for this title.'
        );
      }
    } catch {
      if (iconicRequestSeqRef.current !== seq) return;
      setIsLoadingIconicMoment(false);
      setActiveIconicMoment(null);
      setIconicMomentError('Could not load iconic moment right now.');
    }
  };

  const effectiveMoreLikeThis: Array<NormalizedMediaStub & { matchScore?: number; reason?: string; fromSimkl?: boolean }> = useMemo(() => {
    if (moreLikeThisItems.length > 0) return moreLikeThisItems;
    return details?.similar || [];
  }, [moreLikeThisItems, details?.similar]);

  const isAnime = useMemo(() => {
    if (!details) return false;
    return Boolean(
      (details as any).isAnime ||
        (details.genres || []).some(g => g.toLowerCase() === 'anime')
    );
  }, [details]);

  const { pattern, isCustom } = usePosterUrlPattern();
  const targetPosterShape = 'portrait';
  const title = details?.title || 'Loading...';
  const customPosterResolved = useMemo(() => {
    if (!details || !isCustom) return '';
    return (
      buildPosterFromPattern(
        pattern,
        {
          id: details.id || mediaId,
          mediaType,
          tmdbId: details.tmdbId,
          imdbId: details.imdbId
        },
        targetPosterShape
      ) || ''
    );
  }, [pattern, isCustom, details, mediaId, mediaType]);
  const tmdbPosterFallback = useMemo(
    () => (details ? details.posterUrl || '' : ''),
    [details]
  );
  const poster = customPosterResolved
    ? withPosterRefreshParam(customPosterResolved, posterRefreshToken)
    : tmdbPosterFallback
    ? withPosterRefreshParam(tmdbPosterFallback, posterRefreshToken)
    : '';
  const backdrop = details?.backdropUrl || poster || '';
  const overview = (details?.overview || '').trim();
  const genres = details?.genres || [];
  const voteAverage = details?.voteAverage || 0;

  const displaySeasons = useMemo(() => {
    if (details?.seasons && details.seasons.length > 0) {
      return details.seasons.filter(s => s.seasonNumber > 0);
    }
    return [{ seasonNumber: 1, name: 'Season 1', episodeCount: details?.numberOfEpisodes || 0, overview: '' }];
  }, [details?.seasons, details?.numberOfEpisodes]);

  const selectedSeasonSummary = useMemo(
    () =>
      displaySeasons.find(s => s.seasonNumber === selectedSeasonNumber) ||
      details?.seasons?.find(s => s.seasonNumber === selectedSeasonNumber) ||
      null,
    [displaySeasons, details?.seasons, selectedSeasonNumber]
  );

  const rawSelectedSeasonOverview = (
    seasonData?.overview ||
    (selectedSeasonSummary as { overview?: string } | null)?.overview ||
    ''
  ).trim();
  const firstEpisodeOverview = (seasonData?.episodes?.[0]?.overview || '').trim();
  const selectedSeasonOverview =
    rawSelectedSeasonOverview &&
    firstEpisodeOverview &&
    rawSelectedSeasonOverview.toLowerCase() === firstEpisodeOverview.toLowerCase()
      ? ''
      : rawSelectedSeasonOverview;
  const selectedSeasonLabel =
    selectedSeasonNumber === 0
      ? 'Specials'
      : selectedSeasonSummary?.name || seasonData?.name || `Season ${selectedSeasonNumber}`;
  const isLongSeasonOverview = selectedSeasonOverview.length > 260;

  const totalSeriesEpisodes = useMemo(() => {
    const sum = displaySeasons.reduce((acc, s) => acc + (s.episodeCount || 0), 0);
    return sum || details?.numberOfEpisodes || 0;
  }, [displaySeasons, details?.numberOfEpisodes]);

  const seriesWatchedCount = watchedEpisodes.length;
  const seriesProgressPct =
    totalSeriesEpisodes > 0 ? Math.min(100, Math.round((seriesWatchedCount / totalSeriesEpisodes) * 100)) : 0;

  const seasonEpisodeKeys = useMemo(() => {
    if (!seasonData?.episodes || seasonData.episodes.length === 0) return [];
    return seasonData.episodes.map(
      ep => `S${String(ep.seasonNumber).padStart(2, '0')}E${String(ep.episodeNumber).padStart(2, '0')}`
    );
  }, [seasonData?.episodes]);

  const seasonWatchedCount = useMemo(
    () => seasonEpisodeKeys.filter(k => watchedEpisodes.includes(k)).length,
    [seasonEpisodeKeys, watchedEpisodes]
  );

  const allSeasonWatched = seasonEpisodeKeys.length > 0 && seasonWatchedCount === seasonEpisodeKeys.length;

  const toggleSeasonWatched = () => {
    if (seasonEpisodeKeys.length === 0) return;
    const newEpisodes = allSeasonWatched
      ? watchedEpisodes.filter(k => !seasonEpisodeKeys.includes(k))
      : Array.from(new Set([...watchedEpisodes, ...seasonEpisodeKeys]));
    setWatchedEpisodes(newEpisodes);

    let newStatus = watchStatus;
    if (!allSeasonWatched && (watchStatus === 'untracked' || watchStatus === 'plan_to_watch')) {
      newStatus = 'watching';
      setWatchStatus('watching');
    }
    saveTrackingState({
      watchedEpisodes: newEpisodes,
      status: newStatus,
      lastWatchedSeason: selectedSeasonNumber,
      lastWatchedEpisode: seasonData?.episodes?.[0]?.episodeNumber || 1
    });
  };

  const scrollCarousel = (ref: React.RefObject<HTMLDivElement | null>, direction: 'left' | 'right') => {
    if (!ref.current) return;
    const offset = Math.max(320, Math.round(ref.current.clientWidth * 0.78));
    ref.current.scrollBy({ left: direction === 'left' ? -offset : offset, behavior: 'smooth' });
  };

  const officialTagline = useMemo(() => {
    const raw = (details?.tagline || '').trim();
    if (!raw || raw === 'Experience cinematic greatness.') return '';
    return raw;
  }, [details?.tagline]);

  const crewHighlights = useMemo(() => {
    const list = details?.crew || [];
    const byGroup = {
      creators: [] as string[],
      directors: [] as string[],
      writers: [] as string[]
    };
    const seen = {
      creators: new Set<string>(),
      directors: new Set<string>(),
      writers: new Set<string>()
    };
    for (const c of list) {
      const job = (c.job || '').toLowerCase();
      if (job.includes('creator') && !seen.creators.has(c.name)) {
        seen.creators.add(c.name);
        byGroup.creators.push(c.name);
      } else if (job === 'director' && !seen.directors.has(c.name)) {
        seen.directors.add(c.name);
        byGroup.directors.push(c.name);
      } else if ((job.includes('writer') || job.includes('screenplay')) && !seen.writers.has(c.name)) {
        seen.writers.add(c.name);
        byGroup.writers.push(c.name);
      }
    }
    return byGroup;
  }, [details?.crew]);

  const externalRatings = useMemo(
    () => (details?.mdblistEnrichment?.ratings || []).filter(r => r.value > 0),
    [details?.mdblistEnrichment?.ratings]
  );

  const hasDetailCredits = Boolean(
    details?.releaseDate ||
      (details?.originalTitle && details.originalTitle !== title) ||
      details?.mdblistEnrichment?.releasedDigital ||
      crewHighlights.creators.length > 0 ||
      crewHighlights.directors.length > 0 ||
      crewHighlights.writers.length > 0 ||
      externalRatings.length > 0
  );

  const cssVars = useMemo(() => {
    const baseCanvas = palette.canvas && palette.canvas !== '#050507' ? palette.canvas : '#0d101b';
    const midTone = palette.gradientMid && palette.gradientMid !== '#050507' ? palette.gradientMid : '#161b2e';
    const wash = palette.gradientWash || 'rgba(30, 41, 75, 0.42)';
    const primaryGlow = palette.glow || 'rgba(130, 165, 255, 0.24)';
    const secondaryGlow = palette.secondaryGlow || 'rgba(180, 195, 245, 0.18)';

    return {
      '--details-canvas': baseCanvas,
      '--details-surface': palette.surface || '#131726',
      '--details-card': 'rgba(255, 255, 255, 0.065)',
      '--details-gradient-mid': midTone,
      '--details-gradient-wash': wash,
      '--details-border-tint': palette.borderTint || 'rgba(255, 255, 255, 0.16)',
      '--details-accent': palette.accent400 || 'var(--accent-gold, #e4e4e7)',
      '--details-accent-bright': palette.accent300 || '#ffffff',
      '--details-accent-soft': 'rgba(255, 255, 255, 0.14)',
      '--details-glow': primaryGlow,
      '--accent-glow': primaryGlow,
      '--accent-secondary-glow': secondaryGlow
    } as React.CSSProperties;
  }, [palette]);

  const heroBoundaryStyle = useMemo(
    () => buildHeroBoundaryVars(palette),
    [palette]
  );

  if (isLoadingDetails && !details) {
    return (
      <div
        style={{
          ...cssVars,
          backgroundColor: 'var(--details-canvas)',
          backgroundImage:
            'radial-gradient(ellipse 80% 50% at 20% 10%, var(--accent-glow) 0%, transparent 64%), linear-gradient(180deg, var(--details-gradient-mid) 0%, var(--details-canvas) 60%, #0d101b 100%)'
        }}
        className="min-h-screen pb-24"
      >
        <div className="max-w-[1440px] mx-auto px-3 sm:px-6 md:px-7 pt-2 sm:pt-3 pb-4">
          <div className="p-1.5 sm:p-2.5 rounded-[22px] sm:rounded-[30px] hero-glass-shell hero-glow-boundary">
            <div className="rounded-[16px] sm:rounded-[20px] overflow-hidden hero-glass-viewport bg-[#090b10] border border-white/[0.16]">
              <div className="min-h-[360px] sm:min-h-[440px] lg:min-h-[490px] flex flex-col justify-between p-4 sm:p-8">
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded-full bg-white/[0.1] animate-pulse" />
                  <div className="flex gap-2">
                    <div className="w-24 h-10 rounded-full bg-white/[0.1] animate-pulse" />
                    <div className="w-10 h-10 rounded-full bg-white/[0.1] animate-pulse" />
                  </div>
                </div>
                <div className="flex items-end gap-6 pt-12">
                  <div className="hidden sm:block w-[156px] lg:w-[176px] aspect-[2/3] rounded-2xl bg-white/[0.09] animate-pulse shrink-0" />
                  <div className="flex-1 space-y-3.5 max-w-2xl">
                    <div className="h-3.5 w-32 rounded bg-white/[0.1] animate-pulse" />
                    <div className="h-11 w-3/4 rounded-xl bg-white/[0.11] animate-pulse" />
                    <div className="h-4 w-1/2 rounded bg-white/[0.09] animate-pulse" />
                    <div className="h-14 w-full rounded-xl bg-white/[0.08] animate-pulse" />
                  </div>
                </div>
              </div>
              <div className="hero-controls-rail px-4 sm:px-8 py-3 flex items-center gap-2.5">
                <div className="h-10 w-36 rounded-xl bg-white/[0.14] animate-pulse" />
                <div className="h-10 w-28 rounded-xl bg-white/[0.1] animate-pulse" />
                <div className="h-10 w-24 rounded-xl bg-white/[0.09] animate-pulse" />
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const isLongOverview = overview.length > 260;

  return (
    <div
      style={cssVars}
      className="relative isolate title-details-typography text-[#fafaf5] pb-36 min-h-screen overflow-x-clip"
    >
      {/* Atmospheric Luminous Canvas Backdrop Layer (GPU-light gradients, zero fullscreen CSS blur lag) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        style={{
          backgroundColor: 'var(--details-canvas)',
          backgroundImage:
            'radial-gradient(ellipse 85% 55% at 16% 10%, var(--accent-glow) 0%, transparent 62%), radial-gradient(ellipse 80% 50% at 86% 24%, var(--accent-secondary-glow) 0%, transparent 64%), radial-gradient(ellipse 90% 60% at 50% 92%, var(--details-gradient-wash) 0%, transparent 72%), linear-gradient(180deg, var(--details-gradient-mid) 0%, var(--details-canvas) 58%, #0d101b 100%)'
        }}
      />

      {/* 1. FROSTED GLASS-ENCLOSED HERO SHOWCASE */}
      <div className="relative z-30 max-w-[1440px] mx-auto px-0 sm:px-6 md:px-7 pt-0 sm:pt-3 pb-3 sm:pb-4">
        {/* Subtle Outer Ambient Glow (tablet/desktop, zero CSS blur filter cost) */}
        <div
          aria-hidden="true"
          className="hidden sm:block pointer-events-none absolute inset-x-4 -top-2 -bottom-2 rounded-[36px] hero-bleed-glow -z-10"
        />

        <section
          ref={heroStageRef}
          style={heroBoundaryStyle}
          className="relative w-full p-0 sm:p-2.5 rounded-none sm:rounded-[30px] sm:hero-glass-shell sm:hero-glow-boundary scroll-mt-16"
        >
          {/* Inner Frosted Glass Frame */}
          <div className="relative w-full rounded-none sm:rounded-[20px] sm:hero-glass-viewport bg-[#090b10] border-0 border-b border-white/[0.08] sm:border sm:border-white/[0.2]">
            {/* Clear Visible Backdrop Stage + Floating Top Bar + Bottom-Left Written Identity */}
            <div className="relative z-10 w-full min-h-[360px] sm:min-h-[430px] md:min-h-[470px] lg:min-h-[510px] rounded-none sm:rounded-t-[20px] overflow-hidden flex flex-col justify-between">

              {/* High-Visibility Backdrop Artwork */}
              <div aria-hidden="true" className="absolute inset-0 z-[1] overflow-hidden rounded-none sm:rounded-t-[16px]">
                {backdrop ? (
                  <img
                    src={backdrop}
                    alt={title}
                    referrerPolicy="no-referrer"
                    loading="eager"
                    decoding="sync"
                    className="w-full h-full object-cover object-[center_22%] brightness-[1.12] contrast-[1.04] saturate-[1.12] scale-[1.01] transition-opacity duration-500"
                  />
                ) : (
                  <div
                    className="w-full h-full"
                    style={{
                      background:
                        'linear-gradient(135deg, var(--details-gradient-mid) 0%, var(--details-surface) 55%, var(--details-canvas) 100%)'
                    }}
                  />
                )}
              </div>

              {/* Specular Rim + Localized Corner Legibility Scrim */}
              <div aria-hidden="true" className="absolute inset-0 z-[1] hero-frosted-rim pointer-events-none" />
              <div aria-hidden="true" className="absolute inset-0 z-[1] hero-corner-scrim pointer-events-none" />

              {/* Clean Floating Frosted Top Bar */}
              <div className="relative z-20 flex items-center justify-end sm:justify-between px-4 sm:px-6 md:px-8 pt-3.5 sm:pt-4 w-full">
                <button
                  type="button"
                  onClick={() => goBack('/')}
                  aria-label="Go back"
                  className="hidden sm:flex w-10 h-10 rounded-full hero-frosted-chip text-white items-center justify-center transition-all duration-200 hover:scale-105 cursor-pointer"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>

                <div className="flex items-center gap-2">
                  {backdrop && (
                    <button
                      type="button"
                      onClick={() => setArtworkViewerMode('backdrop')}
                      title="Inspect Backdrop & Poster"
                      className="px-3 min-h-[36px] sm:min-h-[40px] rounded-full hero-frosted-chip hover:border-white/30 text-xs font-semibold text-stone-100 hidden sm:flex items-center gap-1.5 transition-all duration-200 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-[var(--details-accent-bright)]" />
                      <span>Artwork</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleLaunchNuvio}
                    title="Open in Nuvio APK"
                    className="px-3 sm:px-4 min-h-[36px] sm:min-h-[40px] rounded-full hero-frosted-chip hover:border-white/30 text-xs sm:text-sm font-semibold text-white flex items-center gap-1.5 transition-all duration-200 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Smartphone className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[var(--details-accent-bright)]" />
                    <span>Nuvio APK</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsShareModalOpen(true)}
                    aria-label="Share title"
                    title="Share"
                    className="w-9 h-9 sm:w-10 sm:h-10 rounded-full hero-frosted-chip hover:border-white/30 text-white flex items-center justify-center transition-all duration-200 cursor-pointer"
                  >
                    <Share2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Left-Corner Written Identity & Poster */}
              <div className="relative z-10 px-4 sm:px-7 md:px-8 pt-10 pb-5 sm:pb-6 w-full">
                <div className="flex flex-col sm:flex-row sm:items-end gap-4 sm:gap-6 max-w-4xl">
                  {/* Desktop/Tablet Poster */}
                  <button
                    type="button"
                    onClick={() => poster && setArtworkViewerMode('poster')}
                    title={poster ? 'View full poster' : title}
                    style={buildPosterBoundaryVars(palette)}
                    className="group/poster relative hidden sm:block w-[134px] md:w-[154px] lg:w-[172px] aspect-[2/3] rounded-2xl overflow-hidden border poster-glow-boundary shrink-0 bg-black/50 cursor-pointer text-left transition-transform duration-200 hover:scale-[1.02]"
                  >
                    {poster ? (
                      <MediaImage
                        src={poster}
                        fallbackSrc={tmdbPosterFallback}
                        alt={title}
                        aspectRatio="poster"
                        mediaType={mediaType}
                        mediaId={details?.id || mediaId}
                        tmdbId={details?.tmdbId}
                        imdbId={details?.imdbId}
                        title={title}
                        priority
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-zinc-400">
                        {mediaType === 'tv' ? <Tv className="w-8 h-8" /> : <Film className="w-8 h-8" />}
                      </div>
                    )}
                  </button>

                  {/* Left-Corner Written Metadata, Logo / Title, Tagline, Synopsis & Genres */}
                  <div className="flex-1 min-w-0 flex flex-col gap-2">
                    <div className="flex items-end gap-3.5 sm:block">
                      {/* Mobile Poster */}
                      <button
                        type="button"
                        onClick={() => poster && setArtworkViewerMode('poster')}
                        title={poster ? 'View full poster' : title}
                        style={buildPosterBoundaryVars(palette)}
                        className="sm:hidden w-20 aspect-[2/3] rounded-xl overflow-hidden border poster-glow-boundary shrink-0 bg-black/50 cursor-pointer"
                      >
                        {poster ? (
                          <MediaImage
                            src={poster}
                            fallbackSrc={tmdbPosterFallback}
                            alt={title}
                            aspectRatio="poster"
                            mediaType={mediaType}
                            mediaId={details?.id || mediaId}
                            tmdbId={details?.tmdbId}
                            imdbId={details?.imdbId}
                            title={title}
                            priority
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-zinc-400">
                            {mediaType === 'tv' ? <Tv className="w-5 h-5" /> : <Film className="w-5 h-5" />}
                          </div>
                        )}
                      </button>

                      <div className="flex flex-col items-start gap-1.5 sm:gap-2 min-w-0 flex-1">
                        {/* Unboxed Written Type & Telemetry Row */}
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] sm:text-xs font-mono uppercase tracking-[0.09em] text-stone-200 tabular-nums drop-shadow-[0_2px_8px_rgba(0,0,0,0.92)]">
                          <span style={{ color: 'var(--details-accent-bright)' }} className="font-bold">
                            {mediaType === 'tv' ? 'Series' : 'Film'}
                          </span>
                          {mediaType === 'tv' && details?.airingNow && (
                            <>
                              <span aria-hidden="true" className="text-white/40">·</span>
                              <span className="text-emerald-300 font-semibold">
                                S{details.latestSeason || details.numberOfSeasons || 1} Airing
                              </span>
                            </>
                          )}
                          {details?.mdblistEnrichment?.certification && (
                            <>
                              <span aria-hidden="true" className="text-white/40">·</span>
                              <span>{details.mdblistEnrichment.certification}</span>
                            </>
                          )}
                          {details?.year && (
                            <>
                              <span aria-hidden="true" className="text-white/40">·</span>
                              <span>{details.year}</span>
                            </>
                          )}
                          {details?.runtime ? (
                            <>
                              <span aria-hidden="true" className="text-white/40">·</span>
                              <span>{mediaType === 'tv' ? `${details.runtime}m / ep` : `${details.runtime}m`}</span>
                            </>
                          ) : null}
                          {mediaType === 'tv' && (
                            <>
                              <span aria-hidden="true" className="text-white/40">·</span>
                              <span>
                                {displaySeasons.length} {displaySeasons.length === 1 ? 'Season' : 'Seasons'}
                              </span>
                              {totalSeriesEpisodes > 0 && (
                                <>
                                  <span aria-hidden="true" className="text-white/40">·</span>
                                  <span>{totalSeriesEpisodes} Eps</span>
                                </>
                              )}
                            </>
                          )}
                          {voteAverage > 0 && (
                            <>
                              <span aria-hidden="true" className="text-white/40">·</span>
                              <span className="inline-flex items-center gap-1 font-extrabold text-[var(--details-accent-bright)]">
                                <Star className="w-3.5 h-3.5 fill-current" />
                                <span>{voteAverage.toFixed(1)}</span>
                              </span>
                            </>
                          )}
                        </div>

                        {/* Official Clear Logo or Display Title */}
                        {details?.logoUrl && !logoFailed ? (
                          <img
                            src={details.logoUrl}
                            alt={title}
                            referrerPolicy="no-referrer"
                            onError={() => setLogoFailed(true)}
                            className="max-h-16 sm:max-h-24 md:max-h-28 max-w-[260px] sm:max-w-[400px] object-contain object-left drop-shadow-[0_6px_22px_rgba(0,0,0,0.92)]"
                          />
                        ) : (
                          <h1 className="text-3xl sm:text-5xl md:text-6xl font-black font-display text-white tracking-tight leading-[1.02] [text-wrap:balance] drop-shadow-[0_4px_24px_rgba(0,0,0,0.95)] max-w-2xl">
                            {title}
                          </h1>
                        )}

                        {officialTagline && (
                          <p className="td-keep-tagline text-xs sm:text-sm md:text-base font-semibold italic leading-snug max-w-xl drop-shadow-[0_2px_10px_rgba(0,0,0,0.88)]">
                            “{officialTagline}”
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Concise Left-Corner Synopsis + Smooth Expand */}
                    {overview && (
                      <div className="max-w-2xl">
                        <p
                          className={`text-sm sm:text-base md:text-lg font-medium text-stone-100 leading-relaxed drop-shadow-[0_2px_12px_rgba(0,0,0,0.9)] ${
                            isLongOverview && !isOverviewExpanded ? 'line-clamp-2 sm:line-clamp-3' : ''
                          }`}
                        >
                          {overview}
                        </p>
                        {isLongOverview && (
                          <button
                            type="button"
                            onClick={() => setIsOverviewExpanded(prev => !prev)}
                            className="mt-1 text-xs font-bold hover:underline underline-offset-4 cursor-pointer transition-opacity duration-200"
                            style={{ color: 'var(--details-accent-bright)' }}
                          >
                            {isOverviewExpanded ? 'Show less' : 'Read more'}
                          </button>
                        )}
                      </div>
                    )}

                    {/* Unboxed Clickable Genres */}
                    {genres.length > 0 && (
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs sm:text-sm font-medium text-stone-200 drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
                        {genres.slice(0, 5).map((genre, idx) => {
                          const slug = toGenreSlug(genre);
                          return (
                            <React.Fragment key={genre}>
                              {idx > 0 && <span aria-hidden="true" className="text-white/40">·</span>}
                              <button
                                type="button"
                                onClick={() =>
                                  navigate(isAnime ? `/anime/genre/${encodeURIComponent(slug)}` : `/genre/${encodeURIComponent(slug)}`)
                                }
                                className="hover:text-white hover:underline underline-offset-4 transition-colors duration-200 cursor-pointer whitespace-nowrap shrink-0"
                              >
                                {genre}
                              </button>
                            </React.Fragment>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Inline Backdrop Video Player (normal official trailer, season recap, or iconic moment) */}
              <BackdropTrailerPlayer
                isOpen={isTrailerPlaying}
                onClose={closeBackdropPlayer}
                title={title}
                mediaType={mediaType}
                mediaId={details?.id || mediaId}
                tmdbId={numericTmdbId}
                imdbId={details?.imdbId}
                seasonNumber={undefined}
                subtitleBadge={
                  activeRecapVideo
                    ? formatSeasonRecapBadge(activeRecapVideo)
                    : iconicMomentMode
                      ? mediaType === 'movie'
                        ? 'Iconic Moment'
                        : `S${activeIconicMoment?.seasonNumber ?? selectedSeasonNumber} Iconic Moment`
                      : 'Trailer'
                }
                captionText={
                  activeRecapVideo
                    ? activeRecapVideo.name
                    : iconicMomentMode && activeIconicMoment
                      ? activeIconicMoment.quote
                        ? `${activeIconicMoment.quote}${activeIconicMoment.character ? ` — ${activeIconicMoment.character}` : ''}`
                        : activeIconicMoment.title
                      : undefined
                }
                autoMuted={false}
                externalLoading={iconicMomentMode ? isLoadingIconicMoment : false}
                externalError={iconicMomentMode ? iconicMomentError : null}
                fallbackSearchQuery={
                  iconicMomentMode
                    ? `${title}${mediaType === 'tv' ? ` season ${selectedSeasonNumber}` : ''} iconic scene`
                    : `${title} official trailer`
                }
                initialTrailerKey={
                  activeRecapVideo
                    ? activeRecapVideo.key
                    : iconicMomentMode
                      ? activeIconicMoment?.videoId || null
                      : resolvedTrailerKey || null
                }
                className="rounded-none sm:rounded-t-[20px]"
              />
            </div>

            {/* Bottom Inline Frosted Controls Rail (higher z-30 so popovers float cleanly above both video player & content below) */}
            <div className="relative z-30 hero-controls-rail rounded-none sm:rounded-b-[20px] px-4 sm:px-7 md:px-8 py-3 flex flex-wrap xl:flex-nowrap items-center justify-between gap-2.5 sm:gap-3">
              <div className="flex flex-wrap xl:flex-nowrap items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={handlePrimaryWatch}
                  className="td-keep-contrast inline-flex items-center justify-center gap-1.5 sm:gap-2 px-4 sm:px-5 min-h-[40px] sm:min-h-[42px] rounded-xl bg-white hover:bg-zinc-200 active:scale-[0.98] text-black text-xs sm:text-sm font-extrabold shadow-lg transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current shrink-0" />
                  <span>
                    {mediaType === 'movie'
                      ? 'Watch Movie'
                      : watchedEpisodes.length > 0
                      ? `Resume S${nextWatchTarget.season} E${nextWatchTarget.episode}`
                      : `Watch S${nextWatchTarget.season} E${nextWatchTarget.episode}`}
                  </span>
                </button>

                <TrackButton
                  media={mediaStub}
                  currentStatus={watchStatus}
                  variant="modal"
                  className="shrink-0 [&>button]:rounded-xl [&>button]:min-h-[40px] sm:[&>button]:min-h-[42px] [&>button]:text-xs sm:[&>button]:text-sm"
                  onStatusChange={(newStatus, _, rec) => {
                    setWatchStatus(newStatus);
                    if (rec) {
                      onTrackingUpdated(rec);
                    } else {
                      saveTrackingState({ status: newStatus });
                    }
                  }}
                />

                {(resolvedTrailerKey || seasonAddonTrailerKey || numericTmdbId || details?.imdbId) && (
                  <button
                    type="button"
                    data-testid="hero-trailer-btn"
                    onClick={handleToggleSeriesTrailer}
                    className={`inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-4 min-h-[40px] sm:min-h-[42px] rounded-xl border text-xs sm:text-sm font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] transition-colors duration-200 cursor-pointer whitespace-nowrap shrink-0 ${
                      isPlayingOfficialTrailer
                        ? 'bg-white text-zinc-950 border-white font-bold'
                        : 'bg-white/12 hover:bg-white/20 border-white/20 text-white'
                    }`}
                  >
                    {isPlayingOfficialTrailer ? (
                      <X className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                    ) : (
                      <Film className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[var(--details-accent-bright)] shrink-0" />
                    )}
                    <span>{isPlayingOfficialTrailer ? 'Stop Trailer' : 'Trailer'}</span>
                  </button>
                )}

                {mediaType === 'tv' && primarySeasonRecap && (
                  <button
                    type="button"
                    data-testid="hero-season-recap-btn"
                    onClick={() => handlePlaySeasonRecap(primarySeasonRecap)}
                    title={primarySeasonRecap.name}
                    className={`inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-4 min-h-[40px] sm:min-h-[42px] rounded-xl border text-xs sm:text-sm font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] transition-colors duration-200 cursor-pointer whitespace-nowrap shrink-0 ${
                      isTrailerPlaying && activeRecapVideo?.key === primarySeasonRecap.key
                        ? 'bg-white text-zinc-950 border-white font-bold'
                        : 'bg-white/10 hover:bg-white/20 border-white/18 text-white'
                    }`}
                  >
                    {isTrailerPlaying && activeRecapVideo?.key === primarySeasonRecap.key ? (
                      <X className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                    ) : (
                      <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current text-[var(--details-accent-bright)] shrink-0" />
                    )}
                    <span>
                      {isTrailerPlaying && activeRecapVideo?.key === primarySeasonRecap.key
                        ? 'Stop Recap'
                        : formatSeasonRecapLabel(primarySeasonRecap)}
                    </span>
                  </button>
                )}

                {(numericTmdbId || details?.imdbId || details?.title) && (
                  <button
                    type="button"
                    data-testid="hero-iconic-moment-btn"
                    onClick={handleToggleIconicMoment}
                    title={availableIconicMoment?.title || 'Watch Iconic Moment'}
                    className={`inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-4 min-h-[40px] sm:min-h-[42px] rounded-xl border text-xs sm:text-sm font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] transition-colors duration-200 cursor-pointer whitespace-nowrap shrink-0 ${
                      isPlayingIconic
                        ? 'bg-white text-zinc-950 border-white font-bold'
                        : 'bg-white/10 hover:bg-white/20 border-white/18 text-white'
                    }`}
                  >
                    {isPlayingIconic ? (
                      <X className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[var(--details-accent-bright)] shrink-0" />
                    )}
                    <span>{isPlayingIconic ? 'Stop Moment' : 'Iconic Moment'}</span>
                  </button>
                )}

                <div ref={ratingRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setShowHeroRatingMenu(prev => !prev)}
                    className={`inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-4 min-h-[40px] sm:min-h-[42px] rounded-xl text-xs sm:text-sm font-semibold border shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] transition-colors duration-200 cursor-pointer whitespace-nowrap shrink-0 ${
                      userRating
                        ? 'bg-white text-zinc-950 border-white font-bold'
                        : 'bg-white/10 hover:bg-white/18 text-stone-100 border-white/18'
                    }`}
                  >
                    <Star className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${userRating ? 'fill-current' : ''}`} />
                    <span>{userRating ? `${userRating}/10` : 'Rate'}</span>
                  </button>

                  {showHeroRatingMenu && (
                    <div className="absolute left-0 sm:left-auto sm:right-0 bottom-full mb-2 w-64 rounded-2xl bg-[#11131a]/98 border border-white/20 shadow-2xl p-3.5 z-50 flex flex-col gap-2.5">
                      <div className="flex items-center justify-between text-xs font-semibold text-zinc-300">
                        <span>Your Rating</span>
                        <span className="font-mono tabular-nums" style={{ color: 'var(--details-accent-bright)' }}>
                          {userRating ? `${userRating}/10` : 'Select'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-0.5">
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(star => (
                          <button
                            key={star}
                            type="button"
                            onClick={() => {
                              const next = userRating === star ? undefined : star;
                              setUserRating(next);
                              saveTrackingState({ userRating: next });
                              setShowHeroRatingMenu(false);
                            }}
                            title={`Rate ${star}/10`}
                            className="p-0.5 hover:scale-110 transition-transform duration-150 cursor-pointer"
                          >
                            <Star
                              className={`w-4 h-4 ${
                                userRating && star <= userRating
                                  ? 'fill-white text-white'
                                  : 'text-zinc-600 hover:text-zinc-400'
                              }`}
                            />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const nextFav = !isFavorite;
                    setIsFavorite(nextFav);
                    saveTrackingState({ favorite: nextFav });
                  }}
                  aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                  title={isFavorite ? 'Favorited' : 'Favorite'}
                  className={`inline-flex items-center justify-center w-[40px] h-[40px] sm:w-[42px] sm:h-[42px] rounded-xl border shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] transition-colors duration-200 cursor-pointer shrink-0 ${
                    isFavorite
                      ? 'bg-rose-500/20 text-rose-300 border-rose-400/50'
                      : 'bg-white/10 hover:bg-white/18 text-stone-100 border-white/18'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${isFavorite ? 'fill-current' : ''}`} />
                </button>

                <div ref={collectionsRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setShowCollectionsMenu(prev => !prev)}
                    aria-label="Save to collection"
                    title="Save to collection"
                    className="inline-flex items-center justify-center w-[40px] h-[40px] sm:w-[42px] sm:h-[42px] rounded-xl bg-white/10 hover:bg-white/18 border border-white/18 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] text-stone-100 transition-colors duration-200 cursor-pointer shrink-0"
                  >
                    <FolderPlus className="w-4 h-4" />
                  </button>

                  {showCollectionsMenu && (
                    <div className="absolute right-0 bottom-full mb-2 w-60 rounded-2xl bg-[#11131a]/98 border border-white/20 shadow-2xl p-2 z-50 flex flex-col gap-1">
                      <span className="text-xs font-semibold text-zinc-400 px-2.5 py-1">
                        Save to Collection
                      </span>
                      {lists.length > 0 ? (
                        lists.map(list => {
                          const inList = list.itemIds.includes(canonicalId) || list.itemIds.includes(mediaId);
                          return (
                            <button
                              key={list.id}
                              type="button"
                              onClick={() => handleToggleList(list.id)}
                              className={`flex items-center justify-between px-3 py-2 rounded-xl text-sm font-medium transition-colors duration-150 cursor-pointer ${
                                inList ? 'bg-white/15 text-white font-semibold' : 'text-zinc-200 hover:bg-white/[0.07]'
                              }`}
                            >
                              <span className="truncate">{list.name}</span>
                              {inList && <Check className="w-4 h-4 shrink-0" />}
                            </button>
                          );
                        })
                      ) : (
                        <span className="px-2.5 py-2 text-sm text-zinc-500">No custom lists yet.</span>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Right Inline Status Summary */}
              <div className="hidden xl:flex items-center gap-3 text-xs font-mono text-stone-300 tabular-nums shrink-0 whitespace-nowrap">
                {mediaType === 'tv' && totalSeriesEpisodes > 0 ? (
                  <span>
                    {seriesWatchedCount > 0
                      ? `${seriesWatchedCount}/${totalSeriesEpisodes} watched (${seriesProgressPct}%)`
                      : details?.status || `${displaySeasons.length} Seasons`}
                  </span>
                ) : (
                  details?.releaseDate && <span>Released {details.releaseDate}</span>
                )}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* 2. STREAMLINED CONTENT BODY */}
      <div className="relative z-10 px-4 sm:px-7 lg:px-10 pt-5 sm:pt-7 flex flex-col gap-11 max-w-[1440px] mx-auto w-full">
        {/* A. TV SEASONS & EPISODES */}
        {mediaType === 'tv' && (
          <section className="flex flex-col gap-6">
            {/* Vertical Season Poster Selector */}
            {displaySeasons.length > 0 && (
              <div className="flex flex-col gap-3.5">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-2xl sm:text-3xl font-extrabold font-display tracking-tight text-white">
                    Seasons
                  </h2>
                  {displaySeasons.length > 4 && (
                    <div className="hidden sm:flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => scrollCarousel(seasonsCarouselRef, 'left')}
                        aria-label="Scroll seasons left"
                        className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/10 text-zinc-200 flex items-center justify-center transition-colors duration-200 cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => scrollCarousel(seasonsCarouselRef, 'right')}
                        aria-label="Scroll seasons right"
                        className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/10 text-zinc-200 flex items-center justify-center transition-colors duration-200 cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>

                <div
                  ref={seasonsCarouselRef}
                  className="flex items-start gap-3.5 sm:gap-4 overflow-x-auto no-scrollbar py-1 px-0.5 scroll-smooth"
                >
                  {displaySeasons.map(s => {
                    const isSelected = selectedSeasonNumber === s.seasonNumber;
                    const seasonPoster = s.posterUrl || poster || backdrop;
                    const seasonName =
                      s.seasonNumber === 0 ? 'Specials' : s.name || `Season ${s.seasonNumber}`;

                    return (
                      <button
                        key={s.seasonNumber}
                        type="button"
                        onClick={() => setSelectedSeasonNumber(s.seasonNumber)}
                        aria-pressed={isSelected}
                        className="group/season flex-none w-[128px] sm:w-[148px] md:w-[164px] flex flex-col items-center text-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 rounded-[18px]"
                      >
                        <div
                          className={`w-full p-[3px] rounded-[18px] border-2 transition-all duration-200 ${
                            isSelected
                              ? 'border-white shadow-[0_10px_28px_rgba(0,0,0,0.48)]'
                              : 'border-transparent group-hover/season:border-white/30'
                          }`}
                        >
                          <div className="relative aspect-[2/3] w-full rounded-[13px] overflow-hidden bg-zinc-900">
                            <MediaImage
                              src={seasonPoster}
                              fallbackSrc={poster || backdrop}
                              alt={seasonName}
                              aspectRatio="poster"
                              mediaType="tv"
                              title={seasonName}
                              disableCustomPattern
                              priority={s.seasonNumber <= 6}
                              className="w-full h-full object-cover transition-transform duration-300 group-hover/season:scale-[1.03]"
                            />
                          </div>
                        </div>

                        <span
                          className={`mt-2.5 px-1 w-full truncate text-sm sm:text-[15px] tracking-tight transition-colors duration-200 ${
                            isSelected
                              ? 'font-bold text-white'
                              : 'font-medium text-zinc-400 group-hover/season:text-zinc-200'
                          }`}
                        >
                          {seasonName}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Episodes Header & Progress */}
            <div className="flex flex-col gap-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 flex-wrap">
                  <h2 className="text-2xl sm:text-3xl font-extrabold font-display tracking-tight">
                    Episodes
                  </h2>
                  {totalSeriesEpisodes > 0 && (
                    <span className="text-xs sm:text-sm font-mono text-zinc-400 tabular-nums">
                      {seriesWatchedCount}/{totalSeriesEpisodes} watched · {seriesProgressPct}%
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {seasonEpisodeKeys.length > 0 && (
                    <button
                      type="button"
                      onClick={toggleSeasonWatched}
                      className={`px-3.5 min-h-[38px] rounded-xl text-xs sm:text-sm font-semibold border transition-colors duration-200 cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
                        allSeasonWatched
                          ? 'bg-white text-zinc-950 border-white font-bold'
                          : 'bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 border-white/15'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>
                        {allSeasonWatched
                          ? 'Season Watched'
                          : `Mark S${selectedSeasonNumber} Watched (${seasonWatchedCount}/${seasonEpisodeKeys.length})`}
                      </span>
                    </button>
                  )}

                  {seasonData?.episodes && seasonData.episodes.length > 2 && (
                    <div className="hidden sm:flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => scrollCarousel(episodesCarouselRef, 'left')}
                        aria-label="Scroll episodes left"
                        className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/10 text-zinc-200 flex items-center justify-center transition-colors duration-200 cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => scrollCarousel(episodesCarouselRef, 'right')}
                        aria-label="Scroll episodes right"
                        className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/10 text-zinc-200 flex items-center justify-center transition-colors duration-200 cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {totalSeriesEpisodes > 0 && seriesWatchedCount > 0 && (
                <div className="w-full h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${seriesProgressPct}%`,
                      backgroundColor: 'var(--details-accent)'
                    }}
                  />
                </div>
              )}

              {seasonRecaps.length > 0 && (
                <div
                  data-testid="season-recap-bar"
                  className="pt-1 flex flex-wrap items-center gap-2"
                >
                  <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400 mr-1">
                    Season Recap{recapAddonName ? ` · ${recapAddonName}` : ''}
                  </span>
                  {seasonRecaps.map(recap => {
                    const isPlayingThisRecap =
                      isTrailerPlaying && activeRecapVideo?.key === recap.key;
                    return (
                      <button
                        key={recap.key}
                        type="button"
                        onClick={() => handlePlaySeasonRecap(recap)}
                        title={recap.name}
                        aria-pressed={isPlayingThisRecap}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-xl text-xs font-semibold border transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                          isPlayingThisRecap
                            ? 'bg-white text-zinc-950 border-white font-bold'
                            : 'bg-white/[0.06] hover:bg-white/[0.14] border-white/15 text-zinc-100'
                        }`}
                      >
                        {isPlayingThisRecap ? (
                          <X className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <Play className="w-3 h-3 fill-current text-[var(--details-accent-bright)] shrink-0" />
                        )}
                        <span>{formatSeasonRecapLabel(recap)}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {selectedSeasonOverview && (
                <div className="pt-1 max-w-3xl">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400 mb-1">
                    {selectedSeasonLabel} Synopsis
                  </p>
                  <p
                    className={`text-sm sm:text-[15px] leading-relaxed text-zinc-300 ${
                      isLongSeasonOverview && !isSeasonSynopsisExpanded ? 'line-clamp-3' : ''
                    }`}
                  >
                    {selectedSeasonOverview}
                  </p>
                  {isLongSeasonOverview && (
                    <button
                      type="button"
                      onClick={() => setIsSeasonSynopsisExpanded(prev => !prev)}
                      className="mt-1 text-xs font-semibold text-[var(--details-accent-bright)] hover:text-white transition-colors cursor-pointer"
                    >
                      {isSeasonSynopsisExpanded ? 'Show less' : 'Read more'}
                    </button>
                  )}
                </div>
              )}
            </div>

            {initialSeason &&
              displaySeasons.length > 0 &&
              !displaySeasons.some(s => s.seasonNumber === initialSeason) && (
                <div className="p-3 rounded-xl bg-white/[0.06] border border-white/20 text-zinc-200 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>
                    Season {initialSeason} is not yet available. Showing Season {selectedSeasonNumber}.
                  </span>
                </div>
              )}

            {/* Vertical Episodes List Skeleton (matches loaded row height so switching seasons never jumps scroll) */}
            {isLoadingSeason ? (
              <div className="flex flex-col gap-3.5">
                {Array.from({ length: Math.min(10, Math.max(6, selectedSeasonSummary?.episodeCount || 8)) }).map((_, idx) => (
                  <div
                    key={idx}
                    className="w-full rounded-2xl border border-white/[0.08] bg-zinc-900/75 p-3.5 sm:p-4 flex items-center justify-between gap-4 animate-pulse"
                  >
                    <div className="flex items-center gap-3.5 flex-1 min-w-0">
                      <div className="w-8 h-6 rounded bg-white/[0.06] shrink-0" />
                      <div className="aspect-video w-[140px] sm:w-[180px] rounded-xl bg-white/[0.06] shrink-0" />
                      <div className="flex-1 space-y-2 min-w-0">
                        <div className="h-3 w-28 rounded bg-white/[0.06]" />
                        <div className="h-4 w-56 max-w-full rounded bg-white/[0.08]" />
                        <div className="h-3 w-full max-w-md rounded bg-white/[0.05]" />
                      </div>
                    </div>
                    <div className="hidden sm:flex items-center gap-2.5 shrink-0">
                      <div className="h-9 w-20 rounded-xl bg-white/[0.08]" />
                      <div className="h-9 w-9 rounded-xl bg-white/[0.06]" />
                    </div>
                  </div>
                ))}
              </div>
            ) : seasonData?.episodes && seasonData.episodes.length > 0 ? (
              <div className="flex flex-col gap-3.5">
                {seasonData.episodes.map(ep => {
                  const epKey = `S${String(ep.seasonNumber).padStart(2, '0')}E${String(ep.episodeNumber).padStart(2, '0')}`;
                  const isEpWatched = watchedEpisodes.includes(epKey);
                  const isResumeTarget =
                    !isEpWatched &&
                    currentTracking?.lastWatchedSeason === ep.seasonNumber &&
                    currentTracking?.lastWatchedEpisode === ep.episodeNumber &&
                    (currentTracking?.progressPercent || 0) > 0;
                  const epProgressPct = isEpWatched
                    ? 100
                    : isResumeTarget
                    ? Math.min(100, Math.max(4, Math.round(currentTracking?.progressPercent || 0)))
                    : 0;

                  return (
                    <div
                      key={ep.id}
                      className={`group/ep relative w-full rounded-2xl border transition-colors duration-200 p-3.5 sm:p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-lg ${
                        isEpWatched
                          ? 'bg-zinc-900/95 border-white/40 ring-1 ring-white/20'
                          : 'bg-[#10131c]/92 border-white/14 hover:border-white/30 hover:bg-[#141824]'
                      }`}
                    >
                      <button
                        type="button"
                        aria-label={`Select sources for S${ep.seasonNumber} E${ep.episodeNumber} ${ep.title || ''}`}
                        onClick={() => {
                          navigate(`/sources/tv/${encodeURIComponent(mediaId)}/${ep.seasonNumber}/${ep.episodeNumber}`);
                        }}
                        className="absolute inset-0 z-10 w-full h-full cursor-pointer rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 bg-transparent"
                      />

                      {/* Left: Episode Number & 16:9 Thumbnail */}
                      <div className="flex items-center gap-3.5 w-full sm:w-auto min-w-0 pointer-events-none">
                        <span className="font-mono font-black text-lg sm:text-xl text-zinc-400 w-8 text-center shrink-0 tabular-nums">
                          {ep.episodeNumber}
                        </span>

                        <div className="relative aspect-video w-[140px] sm:w-[180px] rounded-xl overflow-hidden bg-black shrink-0">
                          <MediaImage
                            src={ep.stillUrl || seasonData.backdropUrl || backdrop}
                            alt={ep.title}
                            aspectRatio="backdrop"
                            mediaType="episode"
                            title={ep.title}
                            className="w-full h-full object-cover group-hover/ep:scale-105 transition-transform duration-300 ease-out"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-80" />

                          <span
                            aria-hidden="true"
                            className="absolute inset-0 m-auto w-10 h-10 rounded-full bg-white text-black flex items-center justify-center opacity-0 group-hover/ep:opacity-100 transition-opacity duration-200 shadow-xl"
                          >
                            <Play className="w-4 h-4 fill-current ml-0.5" />
                          </span>

                          {ep.runtime ? (
                            <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/85 text-[10px] font-mono font-bold text-zinc-200">
                              {ep.runtime}m
                            </span>
                          ) : null}

                          {isEpWatched && (
                            <span
                              title="Watched"
                              className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-white text-black flex items-center justify-center shadow"
                            >
                              <Check className="w-3 h-3 stroke-[2.5]" />
                            </span>
                          )}

                          {epProgressPct > 0 && (
                            <div className="absolute inset-x-0 bottom-0 h-1 bg-black/60">
                              <div
                                className="h-full transition-all duration-300 rounded-r"
                                style={{
                                  width: `${epProgressPct}%`,
                                  backgroundColor: 'var(--details-accent)'
                                }}
                              />
                            </div>
                          )}
                        </div>

                        {/* Middle: Title, airdate, overview */}
                        <div className="flex flex-col gap-1 flex-1 min-w-0">
                          <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-zinc-400">
                            <span className="font-extrabold text-white">
                              S{ep.seasonNumber} E{ep.episodeNumber}
                            </span>
                            {ep.airDate && (
                              <>
                                <span>·</span>
                                <span>{ep.airDate}</span>
                              </>
                            )}
                            {ep.voteAverage && ep.voteAverage > 0 ? (
                              <>
                                <span>·</span>
                                <span className="inline-flex items-center gap-1 text-zinc-200 font-bold">
                                  <Star className="w-3 h-3 fill-current text-zinc-200" />
                                  {ep.voteAverage.toFixed(1)}
                                </span>
                              </>
                            ) : null}
                          </div>

                          <h4 className="text-sm sm:text-base font-extrabold font-display text-white line-clamp-1 group-hover/ep:text-zinc-200 transition-colors">
                            {ep.title || `Episode ${ep.episodeNumber}`}
                          </h4>

                          <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">
                            {ep.overview || 'Episode details available.'}
                          </p>
                        </div>
                      </div>

                      {/* Right: Action Buttons */}
                      <div className="relative z-20 flex items-center gap-2.5 self-end sm:self-center shrink-0">
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            navigate(`/sources/tv/${encodeURIComponent(mediaId)}/${ep.seasonNumber}/${ep.episodeNumber}`);
                          }}
                          className="px-4 py-2 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-extrabold inline-flex items-center gap-1.5 transition-all shadow-md cursor-pointer whitespace-nowrap"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>{isResumeTarget ? 'Resume' : 'Play'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            toggleEpisodeWatched(ep.seasonNumber, ep.episodeNumber);
                          }}
                          title={isEpWatched ? 'Mark unwatched' : 'Mark watched'}
                          aria-label={isEpWatched ? 'Mark episode unwatched' : 'Mark episode watched'}
                          className={`w-9 h-9 rounded-xl flex items-center justify-center border transition-all cursor-pointer shrink-0 ${
                            isEpWatched
                              ? 'bg-white text-black border-white shadow'
                              : 'bg-white/5 text-zinc-400 border-white/10 hover:text-white hover:bg-white/10'
                          }`}
                        >
                          <Check className="w-4 h-4 stroke-[2.5]" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-8 text-center text-sm text-zinc-400 rounded-2xl border border-white/[0.08] bg-black/20">
                Episode details currently resolving.
              </div>
            )}
          </section>
        )}

        {/* B. CAST CAROUSEL */}
        {details?.cast && details.cast.length > 0 && (
          <section className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-2xl sm:text-3xl font-extrabold font-display tracking-tight">Cast</h2>

              {details.cast.length > 4 && (
                <div className="hidden sm:flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => scrollCarousel(castCarouselRef, 'left')}
                    aria-label="Scroll cast left"
                    className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/10 text-zinc-200 flex items-center justify-center transition-colors duration-200 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollCarousel(castCarouselRef, 'right')}
                    aria-label="Scroll cast right"
                    className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/10 text-zinc-200 flex items-center justify-center transition-colors duration-200 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            <div
              ref={castCarouselRef}
              className="flex items-stretch gap-4 overflow-x-auto no-scrollbar scroll-smooth pb-2"
            >
              {details.cast.map(c => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedPersonId(c.id)}
                  className="group/cast flex-none w-[132px] sm:w-[148px] text-left flex flex-col gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 rounded-xl"
                >
                  <div className="w-full aspect-[3/4] rounded-xl overflow-hidden bg-zinc-900 border border-white/10 group-hover/cast:border-white/30 transition-colors duration-200">
                    {c.profilePath ? (
                      <img
                        src={c.profilePath}
                        alt={c.name}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        className="w-full h-full object-cover object-top group-hover/cast:scale-[1.03] transition-transform duration-300 ease-out"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center font-bold text-zinc-400 text-2xl bg-zinc-900">
                        {c.name[0]}
                      </div>
                    )}
                  </div>
                  <div className="px-0.5 min-w-0">
                    <div className="text-base font-bold text-white truncate">{c.name}</div>
                    <div className="text-sm text-zinc-400 truncate mt-0.5">
                      {cleanCharacterName(c.character) || 'Cast'}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* C. CLEAN UNBOXED CREDITS & RATINGS STRIP (Zero Duplicate Overview or Nested Boxes) */}
        {hasDetailCredits && (
          <section className="flex flex-col gap-6 pt-8 border-t border-white/[0.08]">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-x-8 gap-y-5 text-sm sm:text-base">
              {details?.releaseDate && (
                <div>
                  <div className="text-zinc-500 font-medium text-xs sm:text-sm">Release Date</div>
                  <div className="text-zinc-100 font-bold mt-1 tabular-nums">{details.releaseDate}</div>
                </div>
              )}
              {details?.mdblistEnrichment?.releasedDigital && (
                <div>
                  <div className="text-zinc-500 font-medium text-xs sm:text-sm">Digital Release</div>
                  <div className="text-zinc-100 font-bold mt-1 tabular-nums">
                    {details.mdblistEnrichment.releasedDigital}
                  </div>
                </div>
              )}
              {details?.originalTitle && details.originalTitle !== title && (
                <div>
                  <div className="text-zinc-500 font-medium text-xs sm:text-sm">Original Title</div>
                  <div className="text-zinc-100 font-bold mt-1 truncate">{details.originalTitle}</div>
                </div>
              )}
              {crewHighlights.creators.length > 0 && (
                <div>
                  <div className="text-zinc-500 font-medium text-xs sm:text-sm">Created By</div>
                  <div className="text-zinc-100 font-bold mt-1">{crewHighlights.creators.join(', ')}</div>
                </div>
              )}
              {crewHighlights.directors.length > 0 && (
                <div>
                  <div className="text-zinc-500 font-medium text-xs sm:text-sm">Director</div>
                  <div className="text-zinc-100 font-bold mt-1">{crewHighlights.directors.join(', ')}</div>
                </div>
              )}
              {crewHighlights.writers.length > 0 && (
                <div>
                  <div className="text-zinc-500 font-medium text-xs sm:text-sm">Writers</div>
                  <div className="text-zinc-100 font-bold mt-1">{crewHighlights.writers.slice(0, 3).join(', ')}</div>
                </div>
              )}
            </div>

            {externalRatings.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm sm:text-base pt-4 border-t border-white/[0.06] tabular-nums">
                {externalRatings.map(r => (
                  <div key={r.source} className="flex items-baseline gap-2">
                    <span className="text-lg sm:text-xl font-extrabold text-white">
                      {r.source === 'tomatoes' || r.source === 'tomatoesaudience' || r.source === 'trakt' || r.source === 'kitsu'
                        ? `${r.value}%`
                        : r.source === 'letterboxd'
                        ? `${r.value}/5`
                        : r.value}
                    </span>
                    <span className="text-xs sm:text-sm text-zinc-400">{r.label}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* D. FRANCHISE COLLECTION & UNIVERSE WATCH ORDER */}
        {details?.collection?.parts && details.collection.parts.length > 0 && (
          <section className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-baseline gap-3 min-w-0">
                <h2 className="text-2xl sm:text-3xl font-extrabold font-display tracking-tight truncate">
                  {details.collection.name}
                </h2>
                <span className="text-xs sm:text-sm font-mono text-zinc-400 tabular-nums shrink-0">
                  {details.collection.parts.length} Films
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const colParts: NormalizedMediaStub[] = details.collection!.parts.map(p => ({
                      id: `tmdb-movie-${p.id}`,
                      tmdbId: p.id,
                      title: p.title,
                      mediaType: 'movie',
                      posterUrl: p.posterUrl,
                      backdropUrl: p.posterUrl,
                      year: p.year || undefined,
                      releaseDate: p.releaseDate || undefined,
                      voteAverage: p.voteAverage
                    }));
                    navigate(`/see-all/collection/franchise-${encodeURIComponent(String(details.collection!.id))}`, {
                      state: {
                        title: details.collection!.name,
                        subtitle: `${colParts.length} Films`,
                        items: colParts,
                        backTo: window.location.pathname
                      }
                    });
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/10 text-xs font-semibold text-zinc-200 hover:text-white transition-colors cursor-pointer"
                >
                  <span>See all</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                {details.collection.parts.length > 4 && (
                  <div className="hidden sm:flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => scrollCarousel(franchiseCarouselRef, 'left')}
                      aria-label="Scroll collection left"
                      className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/10 text-zinc-200 flex items-center justify-center transition-colors duration-200 cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => scrollCarousel(franchiseCarouselRef, 'right')}
                      aria-label="Scroll collection right"
                      className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/10 text-zinc-200 flex items-center justify-center transition-colors duration-200 cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>
            <div
              ref={franchiseCarouselRef}
              className="flex items-stretch gap-4 overflow-x-auto no-scrollbar scroll-smooth py-3 px-1"
            >
              {details.collection.parts.map(part => (
                <FranchisePosterCard
                  key={part.id}
                  part={part}
                  isCurrent={part.relationType === 'current'}
                  onNavigate={() => navigate(`/details/movie/tmdb-movie-${part.id}`)}
                />
              ))}
            </div>
          </section>
        )}

        {numericTmdbId && (
          <UniverseWatchOrder
            mediaId={numericTmdbId}
            trackingMap={trackingMap}
            onQuickAction={handleQuickActionSimilar}
            onSelectTitle={(tId, mType) => navigate(`/details/${mType}/tmdb-${mType}-${tId}`)}
          />
        )}

        {/* E. MORE LIKE THIS */}
        {(isLoadingMoreLikeThis || effectiveMoreLikeThis.length > 0) && (
          <section className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-2xl sm:text-3xl font-extrabold font-display tracking-tight">
                More Like This
              </h2>
              {effectiveMoreLikeThis.length > 0 && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      navigate(`/see-all/collection/similar-${encodeURIComponent(String(numericTmdbId || details?.id || 'related'))}`, {
                        state: {
                          title: 'More Like This',
                          subtitle: details?.title ? `Recommended with ${details.title}` : `${effectiveMoreLikeThis.length} titles`,
                          items: effectiveMoreLikeThis,
                          backTo: window.location.pathname
                        }
                      });
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/10 text-xs font-semibold text-zinc-200 hover:text-white transition-colors cursor-pointer"
                  >
                    <span>See all</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                  {effectiveMoreLikeThis.length > 4 && (
                    <div className="hidden sm:flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => scrollCarousel(similarCarouselRef, 'left')}
                        aria-label="Scroll recommendations left"
                        className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/10 text-zinc-200 flex items-center justify-center transition-colors duration-200 cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => scrollCarousel(similarCarouselRef, 'right')}
                        aria-label="Scroll recommendations right"
                        className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/10 text-zinc-200 flex items-center justify-center transition-colors duration-200 cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {isLoadingMoreLikeThis && effectiveMoreLikeThis.length === 0 ? (
              <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div
                    key={i}
                    className={`flex-none ${
                      orientation === 'landscape'
                        ? 'w-[228px] sm:w-[264px] md:w-[300px] aspect-video'
                        : 'w-[144px] sm:w-[172px] md:w-[196px] aspect-[2/3]'
                    } rounded-2xl bg-white/[0.05] animate-pulse`}
                  />
                ))}
              </div>
            ) : (
              <div
                ref={similarCarouselRef}
                className="flex items-stretch gap-4 overflow-x-auto no-scrollbar scroll-smooth pb-2"
              >
                {effectiveMoreLikeThis.map(item => (
                  <MediaCard
                    key={item.id}
                    media={item}
                    tracking={trackingMap[item.id]}
                    aspectRatio={orientation === 'landscape' ? 'backdrop' : 'poster'}
                    layout="row"
                    onSelect={selected => navigate(`/details/${selected.mediaType}/${encodeURIComponent(selected.id)}`)}
                    onQuickAction={handleQuickActionSimilar}
                    onTrackingUpdated={onTrackingUpdated}
                  />
                ))}
              </div>
            )}
          </section>
        )}
      </div>

      {/* MODALS */}


      {selectedPersonId !== null && (
        <ActorProfileModal
          personId={selectedPersonId}
          onClose={() => setSelectedPersonId(null)}
          onSelectMedia={media => {
            setSelectedPersonId(null);
            navigate(`/details/${media.mediaType}/${encodeURIComponent(media.id)}`);
          }}
        />
      )}

      <ShareCardModal
        isOpen={isShareModalOpen}
        onClose={() => setIsShareModalOpen(false)}
        title={title}
        mediaType={mediaType}
        year={details?.year}
        posterUrl={poster}
        backdropUrl={backdrop}
        overview={overview}
        voteAverage={voteAverage}
        userRating={userRating}
        genres={genres}
      />

      {/* Full-Screen Poster & Backdrop Viewer */}
      {artworkViewerMode && (poster || backdrop) && (
        <div
          className="fixed inset-0 z-[100] bg-black/95 backdrop-blur-xl flex flex-col animate-smooth-in"
          onClick={() => setArtworkViewerMode(null)}
        >
          <div
            className="flex items-center justify-between px-4 sm:px-6 py-4 shrink-0"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center gap-2">
              {poster && (
                <button
                  type="button"
                  onClick={() => setArtworkViewerMode('poster')}
                  className={`px-4 py-1.5 rounded-full text-sm font-semibold transition-colors cursor-pointer ${
                    artworkViewerMode === 'poster'
                      ? 'td-keep-contrast bg-white text-black'
                      : 'bg-white/10 text-zinc-300 hover:bg-white/20'
                  }`}
                >
                  Poster
                </button>
              )}
              {backdrop && (
                <button
                  type="button"
                  onClick={() => setArtworkViewerMode('backdrop')}
                  className={`px-4 py-1.5 rounded-full text-sm font-semibold transition-colors cursor-pointer ${
                    artworkViewerMode === 'backdrop'
                      ? 'td-keep-contrast bg-white text-black'
                      : 'bg-white/10 text-zinc-300 hover:bg-white/20'
                  }`}
                >
                  Backdrop
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setArtworkViewerMode(null)}
              aria-label="Close artwork viewer"
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 min-h-0 flex items-center justify-center p-4 sm:p-8">
            <img
              src={artworkViewerMode === 'poster' ? poster || backdrop : backdrop || poster}
              alt={title}
              referrerPolicy="no-referrer"
              onClick={e => e.stopPropagation()}
              className="max-w-full max-h-full object-contain rounded-xl shadow-2xl select-none"
            />
          </div>
        </div>
      )}
    </div>
  );
};
