import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Play,
  ExternalLink,
  Copy,
  Check,
  RefreshCw,
  Maximize2,
  Tv,
  Film,
  Sparkles,
  Layers,
  ShieldCheck,
  Zap,
  Globe,
  Radio,
  Volume2,
  Smartphone,
  AlertCircle,
  Download,
  Plus,
  LayoutGrid,
  List,
  SlidersHorizontal,
  FileText,
  HardDrive,
  Filter
} from 'lucide-react';
import { AddonStreamItem, EpisodeInfo, NormalizedMediaStub } from '../../types/index.js';
import { api } from '../../services/api.js';
import { PosterGlowFrame } from '../common/PosterGlowFrame.js';
import { launchNuvioAction, NuvioTargetMedia } from '../../utils/nuvioCompanion.js';
import { unwrapExternalStreamUrl } from '../../utils/externalPlayers.js';
import { StreamVideoPlayer } from './StreamVideoPlayer.js';
import { MediaImage } from '../common/MediaImage.js';
import { extractStreamDisplayFilename } from '../../utils/streamUrlResolver.js';

interface EpisodeProviderSelectorProps {
  series: NormalizedMediaStub;
  episode: EpisodeInfo;
  currentProgressPercent?: number;
  onPlayStream?: (stream: AddonStreamItem) => void;
  onMarkWatched?: () => void;
  className?: string;
  initialAudio?: 'ja' | 'en';
  autoPlayImmediate?: boolean;
}

type ProviderFilter = 'all' | 'direct' | 'embed' | 'mirror' | 'p2p' | 'companion';
type QualityFilter = 'all' | '4k' | '1080p' | '720p';
type SortOption = 'default' | 'quality_desc' | 'size_desc' | 'size_asc' | 'seeders_desc';
type ViewMode = 'full_cards' | 'portrait' | 'rows';

export const EpisodeProviderSelector: React.FC<EpisodeProviderSelectorProps> = ({
  series,
  episode,
  currentProgressPercent = 0,
  onPlayStream,
  onMarkWatched,
  className = '',
  initialAudio = 'ja',
  autoPlayImmediate = false
}) => {
  const [streams, setStreams] = useState<AddonStreamItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<ProviderFilter>('all');
  const [qualityFilter, setQualityFilter] = useState<QualityFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('default');
  const [activeStream, setActiveStream] = useState<AddonStreamItem | null>(null);
  const [isPlayingInApp, setIsPlayingInApp] = useState<boolean>(autoPlayImmediate);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [audioLang, setAudioLang] = useState<'ja' | 'en'>(initialAudio);
  const [customStreamInput, setCustomStreamInput] = useState<string>('');
  const [showCustomInput, setShowCustomInput] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<ViewMode>('full_cards');

  const getCleanHost = (url?: string) => {
    if (!url) return '';
    try {
      if (url.startsWith('http://') || url.startsWith('https://')) {
        return new URL(url).hostname.replace(/^www\./, '');
      }
      if (url.startsWith('magnet:?')) return 'torrent / p2p';
      if (url.startsWith('nuvio://')) return 'nuvio companion';
    } catch {}
    return '';
  };

  const isMovie = series.mediaType === 'movie';

  const isAnime = useMemo(() => {
    const t = (series.title || '').toLowerCase();
    return (
      t.includes('titan') ||
      t.includes('demon') ||
      t.includes('slayer') ||
      t.includes('solo leveling') ||
      t.includes('jujutsu') ||
      t.includes('bleach') ||
      t.includes('frieren') ||
      t.includes('naruto') ||
      t.includes('piece') ||
      t.includes('anime')
    );
  }, [series.title]);

  const episodeCode = isMovie
    ? 'Movie Feature'
    : `S${String(episode.seasonNumber || 1).padStart(2, '0')}E${String(episode.episodeNumber || 1).padStart(2, '0')}`;

  // Fetch streams for this exact episode / movie
  const fetchStreams = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const resolvedImdb = series.imdbId;
      const resolvedTmdb = series.tmdbId || parseInt(String(series.id).replace(/\D/g, ''), 10) || undefined;
      const resolvedTvdb = (series as any).tvdbId;
      const effectiveType = series.mediaType === 'movie' ? 'movie' : 'tv';

      const items = await api.resolveAddonStreams(
        effectiveType,
        series.id,
        effectiveType === 'tv' ? (episode.seasonNumber || 1) : 1,
        effectiveType === 'tv' ? (episode.episodeNumber || 1) : 1,
        series.title,
        resolvedTmdb,
        resolvedTvdb,
        resolvedImdb,
        audioLang
      );

      if (Array.isArray(items) && items.length > 0) {
        setStreams(items);
        // Default to fastest sandbox-immune player (Server 2: Embed.su, Server 1: VidSrc, or highest quality direct)
        const preferred =
          items.find(s => s.id === 'server-embedsu') ||
          items.find(s => s.id === 'server-vidsrc') ||
          items.find(s => s.isBrowserPlayable && s.embedUrl) ||
          items[0];
        setActiveStream(preferred);
        if (autoPlayImmediate) {
          setIsPlayingInApp(true);
        }
      } else {
        setStreams([]);
      }
    } catch (err: any) {
      console.warn('[EpisodeProviderSelector] Error resolving streams:', err);
      setLoadError('Unable to load streams from some addons. Showing available fallbacks.');
    } finally {
      setIsLoading(false);
    }
  }, [series.id, series.title, series.mediaType, series.tmdbId, series.imdbId, (series as any).tvdbId, episode.seasonNumber, episode.episodeNumber, audioLang, autoPlayImmediate]);

  useEffect(() => {
    fetchStreams();
  }, [fetchStreams]);

  // Handle direct Nuvio companion launch
  const handleLaunchNuvio = () => {
    const resolvedImdbId = series.imdbId;
    const resolvedTmdbId = series.tmdbId || parseInt(String(series.id).replace(/\D/g, ''), 10) || undefined;
    const resolvedTvdbId = (series as any).tvdbId;
    const canonicalSeriesId = resolvedImdbId || (resolvedTvdbId ? String(resolvedTvdbId) : (resolvedTmdbId ? String(resolvedTmdbId) : series.title));

    const target: NuvioTargetMedia = {
      title: series.title,
      mediaType: isMovie ? 'movie' : 'episode',
      tmdbId: resolvedTmdbId,
      tvdbId: resolvedTvdbId,
      imdbId: resolvedImdbId,
      seasonNumber: isMovie ? undefined : (episode.seasonNumber || 1),
      episodeNumber: isMovie ? undefined : (episode.episodeNumber || 1),
      episodeId: isMovie ? undefined : `${canonicalSeriesId}:${episode.seasonNumber || 1}:${episode.episodeNumber || 1}`,
      year: series.year,
      posterUrl: series.posterUrl,
      backdropUrl: series.backdropUrl,
      action: 'play',
      progressPercent: currentProgressPercent
    };

    launchNuvioAction(target, 'play', 'direct');
  };

  const handleSelectStream = (stream: AddonStreamItem, playInApp: boolean = true) => {
    setActiveStream(stream);

    if (stream.id === 'provider-nuvio-companion' || (stream.url && stream.url.startsWith('nuvio://'))) {
      handleLaunchNuvio();
      return;
    }

    // Direct / embed / torrent playback
    if (playInApp) {
      setIsPlayingInApp(true);
    }
    if (onPlayStream) {
      onPlayStream(stream);
    }
  };

  const handleCopyLink = (stream: AddonStreamItem) => {
    const rawTarget = stream.directUrl || stream.url || stream.embedUrl || '';
    const targetUrl = unwrapExternalStreamUrl(rawTarget) || rawTarget;
    if (!targetUrl) return;

    navigator.clipboard.writeText(targetUrl).then(() => {
      setCopiedId(stream.id || stream.name);
      setTimeout(() => setCopiedId(null), 2500);
    });
  };

  const handleAddCustomStream = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customStreamInput.trim()) return;

    const trimmed = customStreamInput.trim();
    const isDirect = trimmed.endsWith('.m3u8') || trimmed.endsWith('.mp4');
    const isMagnet = trimmed.startsWith('magnet:?');

    const extractedName = extractStreamDisplayFilename(trimmed);
    const customItem: AddonStreamItem = {
      id: `custom-${Date.now()}`,
      name: extractedName || trimmed,
      title: extractedName || trimmed,
      url: trimmed,
      embedUrl: isDirect || isMagnet ? undefined : trimmed,
      directUrl: isDirect ? trimmed : undefined,
      format: isMagnet ? 'magnet' : isDirect ? 'video' : 'iframe',
      sourceType: isMagnet ? 'torrent' : isDirect ? 'http' : 'embed',
      quality: isMagnet ? 'P2P' : '',
      isBrowserPlayable: true,
      filename: extractedName
    };

    setStreams(prev => [customItem, ...prev]);
    setActiveStream(customItem);
    setIsPlayingInApp(true);
    setCustomStreamInput('');
    setShowCustomInput(false);
  };

  // Parse bytes from size string e.g. "3.17 GB", "950 MB"
  const parseSizeInMb = (sizeStr?: string): number => {
    if (!sizeStr) return 0;
    const match = sizeStr.match(/([\d.]+)\s*(GB|MB|KB|TB)/i);
    if (!match) return 0;
    const val = parseFloat(match[1]);
    const unit = match[2].toUpperCase();
    if (unit === 'TB') return val * 1024 * 1024;
    if (unit === 'GB') return val * 1024;
    if (unit === 'MB') return val;
    if (unit === 'KB') return val / 1024;
    return val;
  };

  // Filtered & Sorted providers
  const filteredStreams = useMemo(() => {
    let result = streams.filter(s => {
      // 1. Category Filter
      if (activeFilter === 'direct') {
        const isDirect = s.format === 'video' || s.sourceType === 'http' || Boolean(s.directUrl) || Boolean(s.isPixeldrain);
        if (!isDirect) return false;
      } else if (activeFilter === 'embed') {
        const isEmbed = s.format === 'iframe' || s.sourceType === 'embed';
        if (!isEmbed) return false;
      } else if (activeFilter === 'mirror') {
        const isMirror = s.playbackStatus === 'external_only' || s.hostingService?.toLowerCase().includes('snvhost');
        if (!isMirror) return false;
      } else if (activeFilter === 'p2p') {
        const isP2P = s.format === 'magnet' || s.sourceType === 'torrent' || s.sourceType === 'anime';
        if (!isP2P) return false;
      } else if (activeFilter === 'companion') {
        const isComp = s.id?.includes('nuvio') || s.addonName?.toLowerCase().includes('nuvio') || s.format === 'external';
        if (!isComp) return false;
      }

      // 2. Quality Filter
      if (qualityFilter !== 'all') {
        const q = `${s.quality || ''} ${s.resolution || ''}`.toLowerCase();
        if (qualityFilter === '4k' && !q.includes('4k') && !q.includes('2160p') && !q.includes('uhd')) {
          return false;
        }
        if (qualityFilter === '1080p' && !q.includes('1080p') && !q.includes('fhd')) {
          return false;
        }
        if (qualityFilter === '720p' && !q.includes('720p') && !q.includes('hd')) {
          return false;
        }
      }

      return true;
    });

    // 3. Sorting
    if (sortBy === 'quality_desc') {
      result = [...result].sort((a, b) => {
        const qScore = (str?: string) => {
          const s = (str || '').toLowerCase();
          if (s.includes('4k') || s.includes('2160p')) return 4;
          if (s.includes('1080p')) return 3;
          if (s.includes('720p')) return 2;
          return 1;
        };
        return qScore(b.resolution || b.quality) - qScore(a.resolution || a.quality);
      });
    } else if (sortBy === 'size_desc') {
      result = [...result].sort((a, b) => parseSizeInMb(b.size) - parseSizeInMb(a.size));
    } else if (sortBy === 'size_asc') {
      result = [...result].sort((a, b) => parseSizeInMb(a.size) - parseSizeInMb(b.size));
    } else if (sortBy === 'seeders_desc') {
      result = [...result].sort((a, b) => (b.seeders || 0) - (a.seeders || 0));
    }

    return result;
  }, [streams, activeFilter, qualityFilter, sortBy]);

  return (
    <div className={`flex flex-col gap-5 ${className}`}>
      {/* Header Info & Audio Toggle Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-[#131510] border border-white/10">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-amber-400 shrink-0 font-mono font-bold text-xs">
            {episode.episodeNumber}
          </div>
          <div className="flex flex-col">
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold text-amber-400">{episodeCode}</span>
              <span className="text-zinc-500">·</span>
              <span className="text-xs font-semibold text-white truncate max-w-[280px]">
                {episode.title}
              </span>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-zinc-400 font-mono">
              <span>{streams.length} multi-providers discovered</span>
              <span>·</span>
              <span className="text-emerald-400 flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" />
                Zero Sandbox Errors
              </span>
            </div>
          </div>
        </div>

        {/* Action Controls & Audio Toggle */}
        <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
          {isAnime && (
            <div className="flex items-center bg-black/50 p-0.5 rounded-lg border border-white/10 text-xs font-mono">
              <button
                type="button"
                onClick={() => setAudioLang('ja')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                  audioLang === 'ja' ? 'bg-amber-400 text-black shadow' : 'text-zinc-400 hover:text-white'
                }`}
                title="Japanese Original Audio with Subtitles"
              >
                🇯🇵 Japanese (Sub)
              </button>
              <button
                type="button"
                onClick={() => setAudioLang('en')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                  audioLang === 'en' ? 'bg-amber-400 text-black shadow' : 'text-zinc-400 hover:text-white'
                }`}
                title="English Dubbed Audio"
              >
                🇺🇸 English (Dub)
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowCustomInput(!showCustomInput)}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300 border border-white/10 text-[11px] font-semibold transition-colors cursor-pointer"
            title="Paste custom video or stream URL"
          >
            <Plus className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden sm:inline">Custom URL</span>
          </button>

          <button
            type="button"
            onClick={fetchStreams}
            disabled={isLoading}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300 border border-white/10 transition-colors cursor-pointer disabled:opacity-50"
            title="Refresh providers"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-amber-400' : ''}`} />
          </button>

          <button
            type="button"
            onClick={handleLaunchNuvio}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 text-xs font-bold transition-all cursor-pointer"
            title="Launch directly in Nuvio companion application (com.nuvio.app)"
          >
            <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
            <span>Play in Nuvio</span>
          </button>
        </div>
      </div>

      {/* Optional Custom Stream URL Input Drawer */}
      {showCustomInput && (
        <form
          onSubmit={handleAddCustomStream}
          className="p-3.5 rounded-xl bg-black/60 border border-amber-400/30 flex flex-col sm:flex-row items-center gap-2 animate-in fade-in duration-150"
        >
          <input
            type="text"
            value={customStreamInput}
            onChange={e => setCustomStreamInput(e.target.value)}
            placeholder="Paste .m3u8, .mp4, or web stream embed link..."
            className="flex-1 w-full px-3 py-1.5 rounded-lg bg-zinc-900 border border-white/10 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-400 font-mono"
          />
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="submit"
              disabled={!customStreamInput.trim()}
              className="flex-1 sm:flex-initial px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-black text-xs font-bold transition-all disabled:opacity-50 cursor-pointer"
            >
              Play Custom Stream
            </button>
            <button
              type="button"
              onClick={() => setShowCustomInput(false)}
              className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-400 text-xs cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Active In-App Video Player with HLS, progressive video, and safe embed support */}
      {isPlayingInApp && activeStream && (
        <StreamVideoPlayer
          stream={activeStream}
          mediaTitle={series.title}
          episodeCode={episodeCode}
          availableStreams={streams}
          onSelectStream={s => handleSelectStream(s, true)}
          onClose={() => setIsPlayingInApp(false)}
          onLaunchNuvio={handleLaunchNuvio}
          onEnded={() => {
            if (onMarkWatched) onMarkWatched();
          }}
        />
      )}

      {/* Category Tabs & View Mode Selector */}
      <div className="flex flex-col gap-3 border-b border-white/10 pb-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Main Category Tabs */}
          <div className="flex items-center gap-1 p-1 bg-[#0b1612] border border-white/10 rounded-xl overflow-x-auto no-scrollbar">
            {(
              [
                { id: 'all', label: 'All Sources', count: streams.length },
                {
                  id: 'direct',
                  label: 'Direct & CDNs',
                  count: streams.filter(s => s.format === 'video' || s.sourceType === 'http' || Boolean(s.directUrl) || Boolean(s.isPixeldrain)).length
                },
                {
                  id: 'embed',
                  label: 'Web Players',
                  count: streams.filter(s => s.format === 'iframe' || s.sourceType === 'embed').length
                },
                {
                  id: 'mirror',
                  label: 'Download Mirrors',
                  count: streams.filter(s => s.playbackStatus === 'external_only' || s.hostingService?.toLowerCase().includes('snvhost')).length
                },
                {
                  id: 'p2p',
                  label: 'Torrents & Debrid',
                  count: streams.filter(s => s.format === 'magnet' || s.sourceType === 'torrent' || s.sourceType === 'anime').length
                },
                {
                  id: 'companion',
                  label: 'Nuvio Companion',
                  count: streams.filter(s => s.id?.includes('nuvio') || s.addonName?.toLowerCase().includes('nuvio') || s.format === 'external').length
                }
              ] as const
            ).map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveFilter(tab.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                  activeFilter === tab.id
                    ? 'bg-amber-400 text-black font-bold shadow'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full ${
                    activeFilter === tab.id ? 'bg-black/25 text-black' : 'bg-white/10 text-zinc-400'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            ))}
          </div>

          {/* View Mode Toggle */}
          <div className="flex items-center bg-[#0e100c] border border-white/10 rounded-lg p-0.5 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setViewMode('full_cards')}
              className={`px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                viewMode === 'full_cards' ? 'bg-amber-400 text-black font-bold shadow' : 'text-zinc-400 hover:text-white'
              }`}
              title="Full Description Cards (Screenshot 2 Match)"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Full Cards</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('portrait')}
              className={`px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                viewMode === 'portrait' ? 'bg-amber-400 text-black font-bold shadow' : 'text-zinc-400 hover:text-white'
              }`}
              title="Portrait Posters"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Posters</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('rows')}
              className={`px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                viewMode === 'rows' ? 'bg-amber-400 text-black font-bold shadow' : 'text-zinc-400 hover:text-white'
              }`}
              title="Compact Rows"
            >
              <List className="w-3.5 h-3.5" />
              <span>Rows</span>
            </button>
          </div>
        </div>

        {/* Filters & Sorting Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-400">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] font-mono text-zinc-500 uppercase tracking-wider flex items-center gap-1">
              <Filter className="w-3 h-3" /> Quality:
            </span>
            {(['all', '4k', '1080p', '720p'] as const).map(q => (
              <button
                key={q}
                onClick={() => setQualityFilter(q)}
                className={`px-2.5 py-0.5 rounded-md text-[11px] font-mono font-semibold transition-all cursor-pointer ${
                  qualityFilter === q
                    ? 'bg-zinc-200 text-black font-bold'
                    : 'bg-white/5 hover:bg-white/10 text-zinc-400'
                }`}
              >
                {q === 'all' ? 'All Qualities' : q.toUpperCase()}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono text-zinc-500 uppercase tracking-wider flex items-center gap-1">
              <SlidersHorizontal className="w-3 h-3" /> Sort:
            </span>
            <select
              value={sortBy}
              onChange={e => setSortBy(e.target.value as SortOption)}
              className="px-2.5 py-1 rounded-lg bg-[#0b1612] border border-white/10 text-[11px] font-mono text-zinc-300 focus:outline-none focus:border-amber-400 cursor-pointer"
            >
              <option value="default">Default Order</option>
              <option value="quality_desc">Quality (4K → 1080p → 720p)</option>
              <option value="size_desc">File Size (Largest First)</option>
              <option value="size_asc">File Size (Smallest First)</option>
              <option value="seeders_desc">Seeders (Most Peers)</option>
            </select>
            <span className="text-zinc-500 font-mono text-[11px]">
              ({filteredStreams.length} available)
            </span>
          </div>
        </div>
      </div>

      {/* Stream Cards Grid */}
      {isLoading ? (
        <div className="flex flex-col gap-3 py-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-32 rounded-2xl bg-zinc-900/40 border border-white/5 animate-pulse"
            />
          ))}
        </div>
      ) : filteredStreams.length > 0 ? (
        viewMode === 'full_cards' ? (
          /* =====================================================================
             FULL DESCRIPTION CARDS (MATCHING SCREENSHOT 2 DIRECTLY)
             ===================================================================== */
          <div className="flex flex-col gap-3.5">
            {filteredStreams.map((stream, idx) => {
              const isCurrentActive = activeStream?.id === stream.id;
              const isBrowserReady = (stream.isBrowserPlayable || stream.format === 'iframe') && (stream.embedUrl || stream.directUrl);
              const isDirectVideo = (stream.format === 'video' || stream.isPixeldrain) && (stream.directUrl || stream.embedUrl);
              const isMagnet = stream.format === 'magnet' || (stream.url && stream.url.startsWith('magnet:?'));
              const isNuvioCompanion = stream.id === 'provider-nuvio-companion' || (stream.url && stream.url.startsWith('nuvio://'));
              const isDownloadMirror = stream.playbackStatus === 'external_only' || stream.hostingService?.toLowerCase().includes('snvhost');

              // Provider Scraper name e.g. "HdHub 1080p" or "PenguPlay 4K"
              const scraperTitle = stream.scraperName || stream.addonName || stream.serverName || stream.name;
              const qualityTag = stream.resolution || stream.quality || '1080p';
              const providerHeader = `${scraperTitle} ${qualityTag}`;

              // Right bracketed tag: e.g. [PixelDrain] [3.17 GB]
              const hosting = stream.hostingService || getCleanHost(stream.url || stream.embedUrl || stream.directUrl) || 'Direct CDN';
              const sizeTag = stream.size || 'Stream';
              const bracketTag = `[${hosting}] [${sizeTag}]`;

              // Complete original filename (never truncated)
              const originalFilename = stream.filename || stream.title || `${series.title}.${episodeCode}.${qualityTag}.WEB-DL.mkv`;

              // Host line: e.g. "PixelDrain | HdHub"
              const hostLine = `${hosting} | ${scraperTitle}`;

              return (
                <div
                  key={stream.id || `${stream.name}-${idx}`}
                  className={`p-4 rounded-2xl border transition-all flex flex-col gap-3 group select-text ${
                    isCurrentActive && isPlayingInApp
                      ? 'bg-[#0f241a] border-amber-400 shadow-xl shadow-amber-950/50 ring-1 ring-amber-400/60'
                      : 'bg-[#081510] border-white/10 hover:border-amber-400/50 hover:bg-[#0c1e17]'
                  }`}
                >
                  {/* Card Header: Scraper Name + Resolution | [Host] [Size] */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/5 pb-2.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <div className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                      <span className="text-sm font-bold text-white group-hover:text-amber-300 transition-colors font-display">
                        {providerHeader}
                      </span>
                      {stream.flag && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-white/10 text-zinc-300">
                          {stream.flag}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-1 rounded-lg bg-black/60 border border-white/10 text-xs font-mono font-bold text-amber-400 tracking-wide">
                        {bracketTag}
                      </span>
                    </div>
                  </div>

                  {/* Body: Complete Scene Filename Box */}
                  <div className="flex items-start justify-between gap-3 p-3 rounded-xl bg-black/50 border border-white/5 font-mono text-xs text-zinc-200">
                    <p className="break-all leading-relaxed select-all">
                      {originalFilename}
                    </p>
                    <button
                      type="button"
                      onClick={() => handleCopyLink(stream)}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white transition-colors cursor-pointer shrink-0"
                      title="Copy full source link"
                    >
                      {copiedId === (stream.id || stream.name) ? (
                        <Check className="w-3.5 h-3.5 text-amber-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  {/* Hostline & Metadata Badges */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2 text-xs text-zinc-400 font-mono">
                      <HardDrive className="w-3.5 h-3.5 text-zinc-500" />
                      <span className="text-zinc-300 font-semibold">{hostLine}</span>
                      {stream.providerNote && (
                        <span className="text-zinc-500 hidden md:inline">· {stream.providerNote}</span>
                      )}
                    </div>

                    {/* Metadata Badges Strip */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {/* Resolution */}
                      {stream.resolution && (
                        <span className="px-2 py-0.5 rounded-md bg-zinc-900 border border-white/10 text-[10px] font-mono font-bold text-zinc-200">
                          {stream.resolution}
                        </span>
                      )}

                      {/* Source */}
                      {stream.releaseSource && (
                        <span className="px-2 py-0.5 rounded-md bg-zinc-900 border border-white/10 text-[10px] font-mono text-amber-300">
                          {stream.releaseSource}
                        </span>
                      )}

                      {/* Video Codec */}
                      {stream.videoCodec && (
                        <span className="px-2 py-0.5 rounded-md bg-zinc-900 border border-white/10 text-[10px] font-mono text-zinc-300">
                          {stream.videoCodec}
                        </span>
                      )}

                      {/* Audio Codec & Channels */}
                      {(stream.audioCodec || stream.audioChannels) && (
                        <span className="px-2 py-0.5 rounded-md bg-zinc-900 border border-white/10 text-[10px] font-mono text-zinc-300 flex items-center gap-1">
                          <Volume2 className="w-2.5 h-2.5 text-emerald-400" />
                          <span>{stream.audioCodec || 'Audio'}{stream.audioChannels ? ` ${stream.audioChannels}` : ''}</span>
                        </span>
                      )}

                      {/* HDR / DV */}
                      {stream.hdrType && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/30 text-[10px] font-mono font-bold text-amber-300">
                          {stream.hdrType}
                        </span>
                      )}

                      {/* Release Tags */}
                      {stream.releaseTags && stream.releaseTags.map(tag => (
                        <span
                          key={tag}
                          className="px-2 py-0.5 rounded-md bg-white/5 border border-white/5 text-[10px] font-mono text-zinc-400"
                        >
                          {tag}
                        </span>
                      ))}

                      {/* Size */}
                      {stream.size && (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/20 text-[10px] font-mono font-bold text-emerald-300">
                          {stream.size}
                        </span>
                      )}

                      {/* Seeders if torrent */}
                      {stream.seeders !== undefined && (
                        <span className="px-2 py-0.5 rounded-md bg-purple-500/10 border border-purple-500/20 text-[10px] font-mono text-purple-300">
                          {stream.seeders} seeds
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Card Actions Bar */}
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/5">
                    <div className="flex items-center gap-2">
                      {isDownloadMirror ? (
                        <a
                          href={stream.url || stream.embedUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold transition-all flex items-center gap-1.5 shadow"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Open Download Mirror (HubCloud / File Locker)</span>
                          <ExternalLink className="w-3 h-3 ml-0.5" />
                        </a>
                      ) : isMagnet ? (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleSelectStream(stream, true)}
                            className={`px-5 py-2 rounded-xl text-xs font-extrabold transition-all flex items-center gap-2 cursor-pointer shadow-md ${
                              isCurrentActive && isPlayingInApp
                                ? 'bg-emerald-400 text-black'
                                : 'bg-amber-400 hover:bg-amber-300 text-black'
                            }`}
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>{isCurrentActive && isPlayingInApp ? 'Streaming' : 'Stream Torrent'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopyLink(stream)}
                            className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300 border border-white/10 text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            <span>{copiedId === (stream.id || stream.name) ? 'Copied' : 'Magnet'}</span>
                          </button>
                        </div>
                      ) : isNuvioCompanion ? (
                        <button
                          type="button"
                          onClick={handleLaunchNuvio}
                          className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow"
                        >
                          <Smartphone className="w-3.5 h-3.5" />
                          <span>Launch in Nuvio APK</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSelectStream(stream, true)}
                          className={`px-5 py-2 rounded-xl text-xs font-extrabold transition-all flex items-center gap-2 cursor-pointer shadow-md ${
                            isCurrentActive && isPlayingInApp
                              ? 'bg-emerald-400 text-black shadow-emerald-950/40'
                              : 'bg-amber-400 hover:bg-amber-300 text-black shadow-amber-950/40'
                          }`}
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>{isCurrentActive && isPlayingInApp ? 'Currently Playing' : 'Play Now'}</span>
                        </button>
                      )}

                      {/* Secondary External Play if URL is present */}
                      {(stream.url || stream.embedUrl) && (
                        <a
                          href={stream.url || stream.embedUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300 border border-white/10 text-xs font-semibold transition-colors flex items-center gap-1"
                          title="Open directly in new browser tab"
                        >
                          <ExternalLink className="w-3 h-3 text-zinc-400" />
                          <span className="hidden sm:inline">New Tab</span>
                        </a>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopyLink(stream)}
                        className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300 border border-white/10 text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
                        title="Copy direct link"
                      >
                        {copiedId === (stream.id || stream.name) ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-amber-400" />
                            <span className="text-amber-400 font-bold">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5 text-zinc-400" />
                            <span className="hidden sm:inline">Copy Link</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : viewMode === 'portrait' ? (
          /* =====================================================================
             PORTRAIT POSTERS VIEW
             ===================================================================== */
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
            {filteredStreams.map((stream, idx) => {
              const isCurrentActive = activeStream?.id === stream.id;
              const isBrowserReady = (stream.isBrowserPlayable || stream.format === 'iframe') && (stream.embedUrl || stream.directUrl);
              const isDirectVideo = (stream.format === 'video' || stream.isPixeldrain) && (stream.directUrl || stream.embedUrl);
              const isMagnet = stream.format === 'magnet' || (stream.url && stream.url.startsWith('magnet:?'));
              const isNuvioCompanion = stream.id === 'provider-nuvio-companion' || (stream.url && stream.url.startsWith('nuvio://'));
              const hostName = stream.hostingService || getCleanHost(stream.url || stream.embedUrl || stream.directUrl);
              const fullName = stream.serverName || stream.name;
              const fullTitle = stream.filename || stream.title || stream.name;

              const handleCardClick = () => {
                handleSelectStream(stream, true);
                if (isMagnet) {
                  handleCopyLink(stream);
                }
              };

              return (
                <div
                  key={stream.id || `${stream.name}-${idx}`}
                  onClick={handleCardClick}
                  className={`p-2.5 rounded-2xl border transition-all flex flex-col justify-between gap-2.5 cursor-pointer group select-none ${
                    isCurrentActive && isPlayingInApp
                      ? 'bg-amber-950/40 border-amber-400 shadow-xl shadow-amber-950/50 ring-1 ring-amber-400/60'
                      : 'bg-[#131510] border-white/10 hover:border-amber-400/50 hover:bg-[#181b14]'
                  }`}
                >
                  {/* Portrait Poster Container */}
                  <PosterGlowFrame
                    src={series.posterUrl || episode.stillUrl}
                    fallbackSrc={episode.stillUrl || series.backdropUrl}
                    className="relative aspect-[2/3] w-full rounded-xl overflow-hidden bg-black/60 shrink-0"
                  >
                    <MediaImage
                      src={series.posterUrl || episode.stillUrl}
                      fallbackSrc={episode.stillUrl || series.backdropUrl}
                      alt={series.title}
                      aspectRatio="poster"
                      mediaType={series.mediaType}
                      title={series.title}
                      year={series.year}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />

                    {/* Quality badge top right */}
                    <div className="absolute top-2 right-2 z-10">
                      <span className="px-1.5 py-0.5 rounded-md bg-black/80 backdrop-blur-md border border-white/10 text-[10px] font-mono font-bold text-zinc-200">
                        {stream.quality || stream.resolution || '1080p'}
                      </span>
                    </div>

                    {/* Episode code top left */}
                    <div className="absolute top-2 left-2 z-10">
                      <span className="px-1.5 py-0.5 rounded bg-black/80 backdrop-blur-md border border-amber-400/30 text-[10px] font-mono font-bold text-amber-400">
                        {episodeCode}
                      </span>
                    </div>

                    {/* Hover Play Circle Icon */}
                    <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/40 z-10">
                      <div className="w-10 h-10 rounded-full bg-amber-400 text-black flex items-center justify-center shadow-lg transform group-hover:scale-110 transition-transform">
                        <Play className="w-5 h-5 fill-current ml-0.5" />
                      </div>
                    </div>

                    {/* Bottom provider tag on poster */}
                    <div className="absolute bottom-2 left-2 right-2 z-10">
                      <span className="text-xs font-bold text-white drop-shadow font-display truncate block group-hover:text-amber-300 transition-colors">
                        {fullName}
                      </span>
                      {hostName && (
                        <span className="text-[10px] text-zinc-400 font-mono truncate block">
                          {hostName}
                        </span>
                      )}
                    </div>
                  </PosterGlowFrame>

                  {/* Body: Full Original Title & Technical Info */}
                  <div className="flex flex-col justify-between flex-1 gap-2 min-w-0">
                    <div className="flex flex-col gap-1 min-w-0">
                      <p className="text-[11px] font-medium text-zinc-200 line-clamp-2 leading-tight break-words font-sans" title={fullTitle}>
                        {fullTitle}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-zinc-400 font-mono">
                        {stream.format && (
                          <span className="uppercase text-amber-400 font-semibold">{stream.format}</span>
                        )}
                        {stream.size && <span>· {stream.size}</span>}
                        {stream.seeders !== undefined && <span className="text-emerald-400">· {stream.seeders} peers</span>}
                      </div>
                    </div>

                    {/* Action Bar */}
                    <div className="pt-2 border-t border-white/5 flex items-center justify-between gap-1.5">
                      {isBrowserReady || isDirectVideo ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            handleSelectStream(stream, true);
                          }}
                          className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                            isCurrentActive && isPlayingInApp
                              ? 'bg-emerald-400 text-black shadow'
                              : 'bg-amber-400 hover:bg-amber-300 text-black shadow-sm'
                          }`}
                        >
                          <Play className="w-3 h-3 fill-current" />
                          <span>{isCurrentActive && isPlayingInApp ? 'Active' : 'Play'}</span>
                        </button>
                      ) : isNuvioCompanion ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            handleLaunchNuvio();
                          }}
                          className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold transition-all cursor-pointer"
                        >
                          <Smartphone className="w-3 h-3" />
                          <span>Nuvio</span>
                        </button>
                      ) : isMagnet ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            handleSelectStream(stream, true);
                          }}
                          className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                            isCurrentActive && isPlayingInApp
                              ? 'bg-emerald-400 text-black shadow'
                              : 'bg-amber-400 hover:bg-amber-300 text-black shadow-sm'
                          }`}
                        >
                          <Play className="w-3 h-3 fill-current" />
                          <span>{isCurrentActive && isPlayingInApp ? 'Active' : 'Stream'}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            handleSelectStream(stream, true);
                          }}
                          className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-black text-xs font-bold transition-all cursor-pointer"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          <span>Play</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCopyLink(stream);
                        }}
                        className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white transition-colors cursor-pointer shrink-0"
                        title="Copy direct stream link"
                      >
                        {copiedId === (stream.id || stream.name) ? (
                          <Check className="w-3.5 h-3.5 text-amber-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* =====================================================================
             COMPACT ROWS VIEW
             ===================================================================== */
          <div className="flex flex-col gap-2">
            {filteredStreams.map((stream, idx) => {
              const isCurrentActive = activeStream?.id === stream.id;
              const hostName = stream.hostingService || getCleanHost(stream.url || stream.embedUrl || stream.directUrl);
              const fullName = stream.serverName || stream.name;
              const fullTitle = stream.filename || stream.title || stream.name;

              return (
                <div
                  key={stream.id || `${stream.name}-${idx}`}
                  onClick={() => handleSelectStream(stream, true)}
                  className={`p-3 rounded-xl border transition-all flex items-center justify-between gap-3 cursor-pointer group ${
                    isCurrentActive && isPlayingInApp
                      ? 'bg-amber-950/40 border-amber-400 ring-1 ring-amber-400/60'
                      : 'bg-[#131510] border-white/10 hover:border-amber-400/50 hover:bg-[#181b14]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <PosterGlowFrame
                      src={series.posterUrl || episode.stillUrl}
                      fallbackSrc={episode.stillUrl || series.backdropUrl}
                      className="relative w-12 sm:w-14 aspect-[2/3] rounded-lg overflow-hidden bg-black/60 shrink-0"
                    >
                      <MediaImage
                        src={series.posterUrl || episode.stillUrl}
                        fallbackSrc={episode.stillUrl || series.backdropUrl}
                        alt={series.title}
                        aspectRatio="poster"
                        mediaType={series.mediaType}
                        title={series.title}
                        className="w-full h-full object-cover"
                      />
                    </PosterGlowFrame>

                    <div className="flex flex-col min-w-0 flex-1 gap-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs sm:text-sm font-bold text-white group-hover:text-amber-300 transition-colors">
                          {fullName}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-zinc-900 border border-white/10 text-[10px] font-mono font-bold text-zinc-300">
                          {stream.quality || stream.resolution || '1080p'}
                        </span>
                        {hostName && (
                          <span className="text-[10px] text-zinc-500 font-mono">
                            ({hostName})
                          </span>
                        )}
                      </div>

                      <p className="text-[11px] text-zinc-300 font-mono truncate" title={fullTitle}>
                        {fullTitle}
                      </p>

                      <div className="flex items-center gap-2 text-[10px] text-zinc-500 font-mono">
                        {stream.format && <span className="uppercase text-amber-400 font-semibold">{stream.format}</span>}
                        {stream.size && <span>· {stream.size}</span>}
                        {stream.seeders !== undefined && <span className="text-emerald-400">· {stream.seeders} peers</span>}
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelectStream(stream, true);
                      }}
                      className="px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-black text-xs font-bold transition-all cursor-pointer"
                    >
                      {isCurrentActive && isPlayingInApp ? 'Active' : 'Play'}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleCopyLink(stream);
                      }}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                      title="Copy link"
                    >
                      {copiedId === (stream.id || stream.name) ? <Check className="w-3.5 h-3.5 text-amber-400" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        <div className="p-8 text-center bg-black/20 rounded-2xl border border-white/5 flex flex-col items-center gap-3">
          <Layers className="w-8 h-8 text-zinc-600" />
          <span className="text-xs text-zinc-400">
            No providers found matching "{activeFilter}". Switch filter to view all available providers.
          </span>
          <button
            type="button"
            onClick={() => {
              setActiveFilter('all');
              setQualityFilter('all');
            }}
            className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs text-zinc-200 font-semibold"
          >
            Show All Providers ({streams.length})
          </button>
        </div>
      )}
    </div>
  );
};
