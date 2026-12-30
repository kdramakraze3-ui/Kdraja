import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  ArrowLeft,
  Play,
  RefreshCw,
  AlertCircle,
  Plus,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import { AddonStreamItem, EpisodeInfo, NormalizedMediaStub } from '../types/index.js';
import { api } from '../services/api.js';
import { launchNuvioAction, NuvioTargetMedia } from '../utils/nuvioCompanion.js';
import { useRouter } from '../router/index.js';
import { classifyStreamSource, extractStreamDisplayFilename } from '../utils/streamUrlResolver.js';
import { openStreamInVlc, unwrapExternalStreamUrl } from '../utils/externalPlayers.js';
import {
  getAddonGroupLabel,
  getCleanStreamHost,
  groupStreamsByAddon
} from '../utils/streamSourceSelection.js';
import { StreamRowCard } from '../components/sources/StreamRowCard.js';
import { StreamActionSheet } from '../components/sources/StreamActionSheet.js';

interface SourceSelectionViewProps {
  mediaType: 'movie' | 'tv';
  mediaId: string;
  seasonNumber?: number;
  episodeNumber?: number;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
}

export const SourceSelectionView: React.FC<SourceSelectionViewProps> = ({
  mediaType,
  mediaId,
  seasonNumber = 1,
  episodeNumber = 1
}) => {
  const { navigate } = useRouter();

  const initialSeason = mediaType === 'movie' ? 1 : (seasonNumber || 1);
  const initialEpisode = mediaType === 'movie' ? 1 : (episodeNumber || 1);
  const initialCachedStreams = api.getCachedAddonStreams(
    mediaType,
    mediaId,
    initialSeason,
    initialEpisode
  );

  const [mediaTitle, setMediaTitle] = useState<string>('');
  const [mediaDetails, setMediaDetails] = useState<any>(null);
  const [episodeDetails, setEpisodeDetails] = useState<EpisodeInfo | null>(null);
  const [seasonEpisodes, setSeasonEpisodes] = useState<EpisodeInfo[]>([]);
  const [streams, setStreams] = useState<AddonStreamItem[]>(() => initialCachedStreams || []);
  const [isLoadingStreams, setIsLoadingStreams] = useState<boolean>(() => !initialCachedStreams);
  const [isRegenerating, setIsRegenerating] = useState<boolean>(false);
  const [streamsError, setStreamsError] = useState<string | null>(null);
  const [logoFailed, setLogoFailed] = useState<boolean>(false);

  const [addonFilter, setAddonFilter] = useState<string>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [actionSheetStream, setActionSheetStream] = useState<AddonStreamItem | null>(null);
  const [customStreamInput, setCustomStreamInput] = useState<string>('');
  const [showCustomInput, setShowCustomInput] = useState<boolean>(false);

  const isMovie = mediaType === 'movie';
  const effectiveSeason = isMovie ? 1 : (seasonNumber || 1);
  const effectiveEpisode = isMovie ? 1 : (episodeNumber || 1);

  const isExternalStringId = useMemo(() => {
    if (!mediaId) return false;
    return /^(tt\d+|tvmaze-\d+|tvdb-\d+|tmdb:\d+|onetouchtv:.+|kisskh:.+|idrama:.+|kitsu:\d+|anilist:\d+|mal:\d+)$/i.test(
      mediaId.trim()
    );
  }, [mediaId]);

  const numericTmdbId = useMemo(() => {
    if (!mediaId || isExternalStringId) return undefined;
    const match = mediaId.match(/^\D*(\d+)$/) || mediaId.match(/tmdb-(?:movie|tv)-(\d+)/);
    return match ? parseInt(match[1], 10) : undefined;
  }, [mediaId, isExternalStringId]);

  const detailsLookupId: string | number | undefined = isExternalStringId
    ? mediaId.trim()
    : numericTmdbId;

  useEffect(() => {
    setLogoFailed(false);
  }, [mediaId]);

  useEffect(() => {
    let isMounted = true;
    if (detailsLookupId !== undefined) {
      api
        .getDetails(mediaType, detailsLookupId)
        .then(res => {
          if (isMounted && res) {
            setMediaTitle(res.title);
            setMediaDetails(res);
          }
        })
        .catch(() => {});

      if (!isMovie) {
        api
          .getSeason(detailsLookupId, effectiveSeason)
          .then(seasonRes => {
            if (!isMounted) return;
            const eps = Array.isArray(seasonRes?.episodes) ? seasonRes.episodes : [];
            setSeasonEpisodes(eps);
            const matched = eps.find(e => e.episodeNumber === effectiveEpisode);
            if (matched) {
              setEpisodeDetails(matched);
            } else {
              setEpisodeDetails({
                id: `ep-${effectiveSeason}-${effectiveEpisode}`,
                seriesId: mediaId,
                seasonNumber: effectiveSeason,
                episodeNumber: effectiveEpisode,
                title: `Episode ${effectiveEpisode}`,
                overview: '',
                stillUrl: ''
              });
            }
          })
          .catch(() => {
            if (isMounted) setSeasonEpisodes([]);
          });
      }
    }

    return () => {
      isMounted = false;
    };
  }, [mediaType, detailsLookupId, isMovie, effectiveSeason, effectiveEpisode, mediaId]);

  useEffect(() => {
    let isMounted = true;
    if (!isMovie && mediaDetails?.tmdbId && mediaDetails.tmdbId !== detailsLookupId) {
      api
        .getSeason(mediaDetails.tmdbId, effectiveSeason)
        .then(seasonRes => {
          if (!isMounted) return;
          const eps = Array.isArray(seasonRes?.episodes) ? seasonRes.episodes : [];
          if (eps.length > 0) {
            setSeasonEpisodes(eps);
            const matched = eps.find(e => e.episodeNumber === effectiveEpisode);
            if (matched) {
              setEpisodeDetails(matched);
            }
          }
        })
        .catch(() => {});
    }
    return () => {
      isMounted = false;
    };
  }, [mediaDetails?.tmdbId, detailsLookupId, isMovie, effectiveSeason, effectiveEpisode]);

  const latestStreamHintsRef = useRef({
    mediaTitle,
    numericTmdbId,
    tvdbId: mediaDetails?.tvdbId,
    imdbId: mediaDetails?.imdbId
  });
  latestStreamHintsRef.current = {
    mediaTitle,
    numericTmdbId,
    tvdbId: mediaDetails?.tvdbId,
    imdbId: mediaDetails?.imdbId
  };

  const resolvedEpisodeKeyRef = useRef<string | null>(
    initialCachedStreams ? `${mediaType}:${mediaId}:${initialSeason}:${initialEpisode}` : null
  );

  const fetchStreams = useCallback(
    async (opts?: { forceRefresh?: boolean }) => {
      const forceRefresh = Boolean(opts?.forceRefresh);
      const targetKey = `${mediaType}:${mediaId}:${effectiveSeason}:${effectiveEpisode}`;

      if (!forceRefresh) {
        const cached = api.getCachedAddonStreams(
          mediaType,
          mediaId,
          effectiveSeason,
          effectiveEpisode
        );
        if (cached) {
          resolvedEpisodeKeyRef.current = targetKey;
          setStreams(cached);
          setStreamsError(null);
          setIsLoadingStreams(false);
          return;
        }
      }

      setIsLoadingStreams(true);
      if (forceRefresh) setIsRegenerating(true);
      setStreamsError(null);
      resolvedEpisodeKeyRef.current = targetKey;
      try {
        const hints = latestStreamHintsRef.current;
        const items = await api.resolveAddonStreams(
          mediaType,
          mediaId,
          effectiveSeason,
          effectiveEpisode,
          hints.mediaTitle || undefined,
          hints.numericTmdbId,
          hints.tvdbId,
          hints.imdbId,
          undefined,
          { forceRefresh }
        );
        setStreams(Array.isArray(items) ? items : []);
      } catch (err) {
        console.warn('[SourceSelectionView] Stream resolution error:', err);
        setStreamsError('Unable to reach some addons. Showing available sources.');
      } finally {
        setIsLoadingStreams(false);
        setIsRegenerating(false);
      }
    },
    [mediaType, mediaId, effectiveSeason, effectiveEpisode]
  );

  useEffect(() => {
    const targetKey = `${mediaType}:${mediaId}:${effectiveSeason}:${effectiveEpisode}`;
    const cached = api.getCachedAddonStreams(
      mediaType,
      mediaId,
      effectiveSeason,
      effectiveEpisode
    );
    if (cached) {
      resolvedEpisodeKeyRef.current = targetKey;
      setStreams(cached);
      setIsLoadingStreams(false);
      return;
    }
    if (resolvedEpisodeKeyRef.current === targetKey) {
      return;
    }
    fetchStreams({ forceRefresh: false });
  }, [mediaType, mediaId, effectiveSeason, effectiveEpisode, fetchStreams]);

  const episodeCode = isMovie
    ? ''
    : `S${String(effectiveSeason).padStart(2, '0')}E${String(effectiveEpisode).padStart(2, '0')}`;

  const hasResolvedTitle = Boolean(mediaTitle || mediaDetails?.title);
  const rawIdLabel = mediaId.replace(/^tmdb-(movie|tv)-/, '').replace(/-/g, ' ').trim();
  const isNumericPlaceholderId = !hasResolvedTitle && /^\d+$/.test(rawIdLabel);
  const cleanTitle = mediaTitle || mediaDetails?.title || (isNumericPlaceholderId ? 'Title' : rawIdLabel);

  const seasonOptions = useMemo(() => {
    const count = Math.max(mediaDetails?.numberOfSeasons || 1, effectiveSeason);
    return Array.from({ length: count }, (_, i) => i + 1);
  }, [mediaDetails?.numberOfSeasons, effectiveSeason]);

  const handleCopyLink = (stream: AddonStreamItem) => {
    const rawTarget = stream.directUrl || stream.url || stream.embedUrl || '';
    const targetUrl = unwrapExternalStreamUrl(rawTarget) || rawTarget;
    if (!targetUrl) return;
    navigator.clipboard
      ?.writeText(targetUrl)
      .then(() => {
        const key = stream.id || stream.name;
        setCopiedId(key);
        window.setTimeout(() => setCopiedId(prev => (prev === key ? null : prev)), 2200);
      })
      .catch(() => {});
  };

  const handleOpenSourceInVlc = (stream: AddonStreamItem) => {
    const targetUrl = unwrapExternalStreamUrl(stream.directUrl || stream.url || stream.embedUrl || '');
    if (!targetUrl) return;
    openStreamInVlc(targetUrl, `${cleanTitle} ${episodeCode}`.trim(), () => {
      const key = stream.id || stream.name;
      setCopiedId(key);
      window.setTimeout(() => setCopiedId(prev => (prev === key ? null : prev)), 2500);
    });
  };

  const handlePlayStream = (
    stream: AddonStreamItem,
    options?: { inNewTab?: boolean; transmux?: boolean }
  ) => {
    try {
      const routeKey = isMovie
        ? `movie:${mediaId}`
        : `tv:${mediaId}:${effectiveSeason}:${effectiveEpisode}`;
      sessionStorage.setItem('pineapple_active_stream', JSON.stringify({ routeKey, stream }));
    } catch {}

    const streamParam = encodeURIComponent(stream.id || stream.name || 'default');
    const customUrlParam =
      stream.id && stream.id.startsWith('custom-') && stream.url
        ? `&customUrl=${encodeURIComponent(stream.url)}`
        : '';
    const transmuxParam = options?.transmux ? '&transmux=1' : '';

    const playerPath = isMovie
      ? `/player/movie/${encodeURIComponent(mediaId)}?sourceId=${streamParam}${customUrlParam}${transmuxParam}`
      : `/player/tv/${encodeURIComponent(mediaId)}/${effectiveSeason}/${effectiveEpisode}?sourceId=${streamParam}${customUrlParam}${transmuxParam}`;

    if (options?.inNewTab) {
      window.open(playerPath, '_blank');
    } else {
      navigate(playerPath, { state: { selectedStream: stream } });
    }
  };

  const handleLaunchNuvio = () => {
    const target: NuvioTargetMedia = {
      title: cleanTitle,
      mediaType: isMovie ? 'movie' : 'episode',
      tmdbId: numericTmdbId,
      tvdbId: mediaDetails?.tvdbId,
      imdbId: mediaDetails?.imdbId,
      seasonNumber: isMovie ? undefined : effectiveSeason,
      episodeNumber: isMovie ? undefined : effectiveEpisode,
      episodeId: isMovie ? undefined : `${mediaId}:${effectiveSeason}:${effectiveEpisode}`,
      posterUrl: episodeDetails?.stillUrl || mediaDetails?.posterUrl,
      backdropUrl: mediaDetails?.backdropUrl || episodeDetails?.stillUrl,
      overview: episodeDetails?.overview || mediaDetails?.overview,
      action: 'play'
    };
    launchNuvioAction(target, 'play', 'direct');
  };

  const addCustomStream = (playImmediately: boolean) => {
    if (!customStreamInput.trim()) return;

    const classified = classifyStreamSource(customStreamInput);
    const normalized = classified.normalizedUrl;
    if (!normalized) return;

    const isMagnet = classified.isMagnet;
    const isEmbed = classified.isEmbed;
    const extractedName = extractStreamDisplayFilename(normalized);
    const hostLabel = getCleanStreamHost(normalized);
    const customId = `custom-${Date.now()}`;

    const customItem: AddonStreamItem = {
      id: customId,
      name: extractedName || hostLabel || normalized,
      title: extractedName || normalized,
      url: normalized,
      embedUrl: isEmbed ? normalized : undefined,
      directUrl: isEmbed || isMagnet ? undefined : normalized,
      format: isMagnet ? 'magnet' : isEmbed ? 'iframe' : 'video',
      sourceType: isMagnet ? 'torrent' : isEmbed ? 'embed' : 'http',
      quality: isMagnet ? 'P2P' : '',
      addonName: hostLabel || 'Custom URL',
      isBrowserPlayable: true,
      isHls: classified.isHls,
      isDash: classified.isDash,
      isMkv: classified.isTransmuxContainer,
      isPixeldrain: classified.isPixeldrain,
      pixeldrainFileId: classified.pixeldrainFileId,
      filename: extractedName
    };

    setStreams(prev => [customItem, ...prev]);
    setCustomStreamInput('');
    setShowCustomInput(false);

    if (playImmediately) {
      handlePlayStream(customItem);
      return;
    }

    if (/^https?:/i.test(normalized) || normalized.startsWith('magnet:?')) {
      api
        .inspectLink(normalized)
        .then(meta => {
          if (!meta) return;
          setStreams(prev =>
            prev.map(item => {
              if (item.id !== customId) return item;
              const realFilename = meta.filename || item.filename;
              return {
                ...item,
                name: realFilename || item.name,
                title: realFilename || item.title,
                filename: realFilename,
                quality: meta.quality || item.quality,
                resolution: meta.resolution || item.resolution,
                is4K: meta.is4K ?? item.is4K,
                isMultiAudio: meta.isMultiAudio ?? item.isMultiAudio,
                audioLanguages:
                  meta.audioLanguages && meta.audioLanguages.length > 0
                    ? meta.audioLanguages
                    : item.audioLanguages,
                audioSummary: meta.audioSummary || item.audioSummary,
                languageLabel: meta.languageLabel || item.languageLabel,
                videoCodec: meta.videoCodec || item.videoCodec,
                audioCodec: meta.audioCodec || item.audioCodec,
                audioChannels: meta.audioChannels || item.audioChannels,
                hdrType: meta.hdrType || item.hdrType,
                size: meta.fileSize || item.size
              };
            })
          );
        })
        .catch(() => {});
    }
  };

  const handleAddCustomStream = (e: React.FormEvent) => {
    e.preventDefault();
    addCustomStream(true);
  };

  // Preserve original ordered provider tabs
  const addonTabs = useMemo(() => {
    const labels: string[] = [];
    const seen = new Set<string>();
    for (const s of streams) {
      const label = getAddonGroupLabel(s);
      if (!seen.has(label)) {
        seen.add(label);
        labels.push(label);
      }
    }
    return labels;
  }, [streams]);

  const effectiveAddonFilter =
    addonFilter !== 'all' && !addonTabs.includes(addonFilter) ? 'all' : addonFilter;

  const groupedStreams = useMemo(() => {
    const filtered =
      effectiveAddonFilter === 'all'
        ? streams
        : streams.filter(s => getAddonGroupLabel(s) === effectiveAddonFilter);
    return groupStreamsByAddon(filtered);
  }, [streams, effectiveAddonFilter]);

  const logoUrl = !logoFailed ? mediaDetails?.logoUrl : undefined;

  return (
    <div className="min-h-screen bg-[#060709] text-white pb-24">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-2 sm:pt-5 space-y-4 sm:space-y-5">
        {/* Minimal Centered Clearlogo / Title Header */}
        <header className="flex items-start justify-between gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={() => navigate(`/details/${mediaType}/${encodeURIComponent(mediaId)}`)}
            aria-label="Back to title details"
            className="min-h-[44px] min-w-[44px] rounded-full hover:bg-white/[0.08] text-zinc-200 hover:text-white transition-colors inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-5 h-5" aria-hidden="true" />
          </button>

          <div className="flex-1 min-w-0 flex flex-col items-center text-center pt-1 gap-2">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={cleanTitle}
                referrerPolicy="no-referrer"
                onError={() => setLogoFailed(true)}
                className="max-h-11 sm:max-h-20 w-auto max-w-[210px] sm:max-w-[360px] object-contain drop-shadow-[0_4px_18px_rgba(0,0,0,0.6)]"
              />
            ) : isNumericPlaceholderId ? (
              <div
                aria-label="Loading title"
                className="h-8 sm:h-10 w-44 sm:w-56 rounded-lg bg-white/[0.08] animate-pulse my-1"
              />
            ) : (
              <h1 className="text-2xl sm:text-3xl font-extrabold font-display tracking-tight text-white [text-wrap:balance]">
                {cleanTitle}
              </h1>
            )}

            {/* Minimal TV Episode Switcher */}
            {!isMovie && (
              <nav
                aria-label="Episode navigation"
                className="flex items-center justify-center gap-1.5 flex-wrap pt-1"
              >
                <button
                  type="button"
                  disabled={effectiveEpisode <= 1}
                  onClick={() =>
                    navigate(
                      `/sources/tv/${encodeURIComponent(mediaId)}/${effectiveSeason}/${effectiveEpisode - 1}`
                    )
                  }
                  aria-label="Previous episode"
                  className="min-h-[38px] min-w-[38px] px-2 rounded-full bg-[#16181f] hover:bg-[#1e212b] border border-white/[0.08] text-zinc-200 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                </button>

                <select
                  aria-label="Select season"
                  value={effectiveSeason}
                  onChange={e =>
                    navigate(`/sources/tv/${encodeURIComponent(mediaId)}/${Number(e.target.value)}/1`)
                  }
                  className="min-h-[38px] px-3 rounded-full bg-[#16181f] border border-white/[0.08] text-xs font-medium text-zinc-100 focus:outline-none focus:border-white/30 cursor-pointer"
                >
                  {seasonOptions.map(s => (
                    <option key={s} value={s} className="bg-[#111318]">
                      Season {s}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Select episode"
                  value={effectiveEpisode}
                  onChange={e =>
                    navigate(
                      `/sources/tv/${encodeURIComponent(mediaId)}/${effectiveSeason}/${Number(e.target.value)}`
                    )
                  }
                  className="min-h-[38px] px-3 max-w-[180px] sm:max-w-[260px] rounded-full bg-[#16181f] border border-white/[0.08] text-xs font-medium text-white focus:outline-none focus:border-white/30 cursor-pointer truncate"
                >
                  {seasonEpisodes.length > 0 ? (
                    seasonEpisodes.map(ep => (
                      <option key={ep.episodeNumber} value={ep.episodeNumber} className="bg-[#111318]">
                        E{String(ep.episodeNumber).padStart(2, '0')} · {ep.title || `Episode ${ep.episodeNumber}`}
                      </option>
                    ))
                  ) : (
                    <option value={effectiveEpisode} className="bg-[#111318]">
                      E{String(effectiveEpisode).padStart(2, '0')}
                    </option>
                  )}
                </select>

                <button
                  type="button"
                  onClick={() =>
                    navigate(
                      `/sources/tv/${encodeURIComponent(mediaId)}/${effectiveSeason}/${effectiveEpisode + 1}`
                    )
                  }
                  aria-label="Next episode"
                  className="min-h-[38px] min-w-[38px] px-2 rounded-full bg-[#16181f] hover:bg-[#1e212b] border border-white/[0.08] text-zinc-200 inline-flex items-center justify-center cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </nav>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowCustomInput(prev => !prev)}
            aria-expanded={showCustomInput}
            aria-label="Add custom stream URL"
            title="Add custom stream URL"
            className="min-h-[44px] min-w-[44px] rounded-full hover:bg-white/[0.08] text-zinc-300 hover:text-white transition-colors inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <Plus className="w-5 h-5" aria-hidden="true" />
          </button>
        </header>

        {/* Custom Stream URL Drawer (Collapsed by default) */}
        {showCustomInput && (
          <form
            onSubmit={handleAddCustomStream}
            className="p-3.5 rounded-2xl bg-[#111318] border border-white/[0.1] flex flex-col sm:flex-row items-center gap-2.5"
          >
            <input
              type="text"
              value={customStreamInput}
              onChange={e => setCustomStreamInput(e.target.value)}
              placeholder="Paste .m3u8, .mp4, magnet:?, or embed URL..."
              aria-label="Custom stream URL"
              className="flex-1 w-full min-h-[44px] px-3.5 rounded-xl bg-[#060709] border border-white/[0.1] text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-white/35 font-mono"
            />
            <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
              <button
                type="submit"
                disabled={!customStreamInput.trim()}
                className="flex-1 sm:flex-initial min-h-[44px] px-4 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-bold disabled:opacity-50 cursor-pointer whitespace-nowrap inline-flex items-center justify-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                <span>Play</span>
              </button>
              <button
                type="button"
                disabled={!customStreamInput.trim()}
                onClick={() => addCustomStream(false)}
                className="min-h-[44px] px-3.5 rounded-xl bg-[#181b22] hover:bg-[#20242e] border border-white/[0.1] text-zinc-200 text-xs font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                Add
              </button>
              <button
                type="button"
                onClick={() => setShowCustomInput(false)}
                className="min-h-[44px] px-3 rounded-xl text-zinc-400 hover:text-zinc-200 text-xs font-medium cursor-pointer whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* Single Horizontal Refresh + Addon Filter Pills Bar */}
        <nav
          aria-label="Filter sources by addon"
          className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 pr-2"
        >
          <button
            type="button"
            onClick={() => fetchStreams({ forceRefresh: true })}
            disabled={isLoadingStreams}
            aria-label="Refresh sources"
            title="Refresh stream sources"
            className="min-h-[44px] min-w-[44px] rounded-full bg-[#16181f] hover:bg-[#1e212b] border border-white/[0.08] text-zinc-200 hover:text-white inline-flex items-center justify-center cursor-pointer shrink-0 disabled:opacity-50 disabled:cursor-wait transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${isRegenerating ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => setAddonFilter('all')}
            aria-pressed={effectiveAddonFilter === 'all'}
            className={`min-h-[44px] px-4 rounded-full text-[13px] sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              effectiveAddonFilter === 'all'
                ? 'bg-white text-zinc-950 font-bold'
                : 'bg-[#16181f] hover:bg-[#1e212b] border border-white/[0.08] text-zinc-200'
            }`}
          >
            All
          </button>

          {addonTabs.map(label => {
            const isSelected = effectiveAddonFilter === label;
            return (
              <button
                key={label}
                type="button"
                onClick={() => setAddonFilter(label)}
                aria-pressed={isSelected}
                className={`min-h-[44px] px-4 rounded-full text-[13px] sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-white text-zinc-950 font-bold'
                    : 'bg-[#16181f] hover:bg-[#1e212b] border border-white/[0.08] text-zinc-200'
                }`}
              >
                {label}
              </button>
            );
          })}
        </nav>

        {streamsError && (
          <div className="p-3.5 rounded-2xl bg-[#111318] border border-white/[0.08] text-xs text-zinc-300">
            {streamsError}
          </div>
        )}

        {/* Grouped Addon Stream Cards */}
        <main>
          {isLoadingStreams ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2.5 text-xs text-zinc-400">
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-white" aria-hidden="true" />
                <span>Loading streams…</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div
                    key={i}
                    className="p-4 rounded-2xl bg-[#111318] border border-white/[0.07] space-y-2.5"
                  >
                    <div className="h-4 w-36 rounded bg-white/[0.08] animate-pulse" />
                    <div className="h-3.5 w-full rounded bg-white/[0.05] animate-pulse" />
                    <div className="h-3 w-2/3 rounded bg-white/[0.05] animate-pulse" />
                    <div className="flex gap-1.5 pt-1">
                      <div className="h-5 w-10 rounded-md bg-white/[0.07] animate-pulse" />
                      <div className="h-5 w-14 rounded-md bg-white/[0.07] animate-pulse" />
                      <div className="h-5 w-16 rounded-md bg-white/[0.07] animate-pulse" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : groupedStreams.length > 0 ? (
            <div className="space-y-7">
              {groupedStreams.map(group => (
                <section key={group.label} aria-label={group.label} className="space-y-3">
                  <h2 className="text-base font-bold text-white tracking-tight px-0.5">
                    {group.label}
                  </h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-3">
                    {group.streams.map((stream, idx) => (
                      <StreamRowCard
                        key={stream.id || `${group.label}-${idx}`}
                        stream={stream}
                        onPlay={handlePlayStream}
                        onOpenNuvio={handleLaunchNuvio}
                        onOpenActions={setActionSheetStream}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <div className="py-16 text-center text-zinc-400 bg-[#111318] rounded-2xl border border-white/[0.08] flex flex-col items-center justify-center gap-3 px-4">
              <AlertCircle className="w-7 h-7 text-zinc-500" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-white">No sources found</h2>
              <button
                type="button"
                onClick={() => fetchStreams({ forceRefresh: true })}
                className="min-h-[44px] px-5 rounded-full bg-white text-zinc-950 text-xs font-bold hover:bg-zinc-200 cursor-pointer"
              >
                Retry Providers
              </button>
            </div>
          )}
        </main>
      </div>

      {/* Bottom Sheet / Secondary Actions Drawer (VLC, FFmpeg Transmux, New Tab, Copy URL) */}
      <StreamActionSheet
        stream={actionSheetStream}
        copied={
          Boolean(actionSheetStream) &&
          copiedId === (actionSheetStream?.id || actionSheetStream?.name)
        }
        onClose={() => setActionSheetStream(null)}
        onPlay={handlePlayStream}
        onOpenVlc={handleOpenSourceInVlc}
        onOpenNuvio={handleLaunchNuvio}
        onCopyUrl={handleCopyLink}
      />
    </div>
  );
};
