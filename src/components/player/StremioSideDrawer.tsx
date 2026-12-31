import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Play,
  Check,
  Radio,
  Tv,
  ChevronLeft,
  ChevronRight,
  Clock,
  Search,
  Sparkles
} from 'lucide-react';
import { AddonStreamItem, EpisodeInfo } from '../../types/index.js';
import { MediaImage } from '../common/MediaImage.js';

import { NuvioAccentTheme, NUVIO_ACCENT_THEMES } from '../../utils/nuvioPlayerSettings.js';
import {
  ProviderFilter,
  QualityFilter,
  SortOption,
  classifyStream,
  filterAndSortStreams
} from '../../utils/streamSourceSelection.js';
import {
  DEFAULT_NUVIO_AUTOPLAY_FILTERS,
  NuvioAutoplayFilters,
  rankAndSelectAutoplayStream
} from '../../utils/nuvioAutoplayFilter.js';
import {
  PlayerChapter,
  formatPlayerTime,
  getCurrentChapterIndex
} from '../../utils/stremioPlayerLogic.js';

export interface StremioSeasonSummary {
  seasonNumber: number;
  name?: string;
  episodeCount?: number;
}

export interface StremioSideDrawerProps {
  isOpen: boolean;
  initialTab?: 'sources' | 'episodes' | 'chapters';
  onClose: () => void;
  onToggle: () => void;
  showEdgeHandle: boolean;
  mediaTitle: string;
  logoUrl?: string;
  mediaType?: 'movie' | 'tv';
  year?: number;
  overview?: string;
  posterUrl?: string;
  episodeCode?: string;
  accent?: NuvioAccentTheme;
  availableStreams: AddonStreamItem[];
  activeStream: AddonStreamItem;
  onSelectStream?: (stream: AddonStreamItem) => void;
  seasons?: StremioSeasonSummary[];
  selectedSeason?: number;
  onSelectSeason?: (seasonNumber: number) => void;
  episodes?: EpisodeInfo[];
  isLoadingEpisodes?: boolean;
  currentSeason?: number;
  currentEpisode?: number;
  onSelectEpisode?: (seasonNumber: number, episodeNumber: number) => void;
  chapters?: PlayerChapter[];
  currentTime?: number;
  onJumpToChapter?: (startSeconds: number) => void;
  autoplayFilters?: NuvioAutoplayFilters;
}

export const StremioSideDrawer: React.FC<StremioSideDrawerProps> = React.memo(({
  isOpen,
  initialTab,
  onClose,
  onToggle,
  showEdgeHandle,
  mediaTitle,
  logoUrl,
  mediaType,
  year,
  overview,
  posterUrl,
  episodeCode,
  accent = NUVIO_ACCENT_THEMES.white,
  availableStreams,
  activeStream,
  onSelectStream,
  seasons = [],
  selectedSeason = 1,
  onSelectSeason,
  episodes = [],
  isLoadingEpisodes = false,
  currentSeason = 1,
  currentEpisode = 1,
  onSelectEpisode,
  chapters = [],
  currentTime = 0,
  onJumpToChapter,
  autoplayFilters = DEFAULT_NUVIO_AUTOPLAY_FILTERS
}) => {
  const hasEpisodesTab = Boolean(
    onSelectEpisode && (episodes.length > 0 || seasons.length > 0 || isLoadingEpisodes)
  );
  const hasChaptersTab = chapters.length > 0;
  const [activeTab, setActiveTab] = useState<'sources' | 'episodes' | 'chapters'>(() =>
    initialTab || (hasEpisodesTab && availableStreams.length <= 1 ? 'episodes' : 'sources')
  );
  const [sourceSearch, setSourceSearch] = useState('');
  const [sourceQuality, setSourceQuality] = useState<QualityFilter>('all');
  const [sourceType, setSourceType] = useState<ProviderFilter>('all');
  const [sourceCachedOnly, setSourceCachedOnly] = useState(false);
  const [sourceSort, setSourceSort] = useState<SortOption>('recommended');

  useEffect(() => {
    if (!isOpen || !initialTab) return;
    if (initialTab === 'episodes' && !hasEpisodesTab) return;
    if (initialTab === 'chapters' && !hasChaptersTab) return;
    setActiveTab(initialTab);
  }, [isOpen, initialTab, hasEpisodesTab, hasChaptersTab]);

  useEffect(() => {
    if (!hasEpisodesTab && activeTab === 'episodes') {
      setActiveTab('sources');
    } else if (!hasChaptersTab && activeTab === 'chapters') {
      setActiveTab('sources');
    }
  }, [hasEpisodesTab, hasChaptersTab, activeTab]);

  const rawSources = useMemo(
    () => (availableStreams.length > 0 ? availableStreams : [activeStream]),
    [availableStreams, activeStream]
  );

  const filteredSources = useMemo(() => {
    if (rawSources.length <= 1) return rawSources;
    return filterAndSortStreams(rawSources, {
      activeFilter: sourceType,
      addonFilter: 'all',
      languageFilter: 'all',
      qualityFilter: sourceQuality,
      cachedOnly: sourceCachedOnly,
      sortBy: sourceSort,
      searchQuery: sourceSearch
    });
  }, [rawSources, sourceType, sourceQuality, sourceCachedOnly, sourceSort, sourceSearch]);

  const currentChapterIdx = getCurrentChapterIndex(chapters, currentTime);
  const validSeasons = seasons.filter(s => s.seasonNumber > 0);
  const canOpen = availableStreams.length > 0 || hasEpisodesTab || hasChaptersTab || Boolean(overview);

  if (!canOpen) return null;

  return (
    <>
      {/* Subtle right-edge drawer handle */}
      <button
        type="button"
        onClick={e => {
          e.stopPropagation();
          onToggle();
        }}
        onDoubleClick={e => e.stopPropagation()}
        aria-label={isOpen ? 'Close side panel' : 'Open side panel'}
        title="Sources, Episodes & Chapters (D)"
        className={`hidden sm:flex absolute right-0 top-1/2 -translate-y-1/2 z-30 w-8 h-16 rounded-l-2xl bg-[#0e0f16]/80 hover:bg-[#181a24] backdrop-blur-xl border border-r-0 border-white/15 text-zinc-200 hover:text-white items-center justify-center shadow-xl transition-all duration-200 cursor-pointer ${
          showEdgeHandle || isOpen ? 'opacity-100 translate-x-0' : 'opacity-0 translate-x-3 pointer-events-none'
        }`}
      >
        {isOpen ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
      </button>

      {isOpen && (
        <div
          className="absolute inset-0 z-40 flex justify-end bg-black/55 backdrop-blur-xs"
          onClick={e => {
            e.stopPropagation();
            onClose();
          }}
          onDoubleClick={e => e.stopPropagation()}
        >
          <aside
            role="dialog"
            aria-label="Stream sources, episodes, and chapters"
            onClick={e => e.stopPropagation()}
            className="w-full max-w-[420px] h-full rounded-l-2xl bg-[#0b0c12]/96 backdrop-blur-2xl border-l border-white/12 flex flex-col shadow-[-20px_0_60px_rgba(0,0,0,0.85)] text-white overflow-hidden"
          >
            {/* Header with Metadata Summary */}
            <div className="p-4 sm:p-5 border-b border-white/10 flex items-start justify-between gap-3 shrink-0">
              <div className="flex items-start gap-3 min-w-0">
                {posterUrl && (
                  <div className="w-12 aspect-[2/3] rounded-lg overflow-hidden bg-zinc-900 shrink-0 border border-white/10">
                    <MediaImage
                      src={posterUrl}
                      alt={mediaTitle}
                      aspectRatio="poster"
                      mediaType={mediaType === 'tv' ? 'tv' : 'movie'}
                      title={mediaTitle}
                      priority
                      className="w-full"
                    />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-[11px] font-mono" style={{ color: accent.hex }}>
                    {episodeCode ? <span>{episodeCode}</span> : <span>{mediaType === 'tv' ? 'Series' : 'Movie'}</span>}
                    {year && <span className="text-zinc-400">· {year}</span>}
                  </div>
                  {logoUrl ? (
                    <img
                      src={logoUrl}
                      alt={mediaTitle}
                      referrerPolicy="no-referrer"
                      className="max-h-8 w-auto object-contain object-left mt-1"
                    />
                  ) : (
                    <h2 className="text-sm sm:text-base font-bold text-white line-clamp-1 mt-0.5">
                      {mediaTitle}
                    </h2>
                  )}
                  {overview && (
                    <p className="text-xs text-zinc-400 line-clamp-2 mt-1 leading-relaxed">
                      {overview}
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close drawer"
                className="min-w-[40px] min-h-[40px] rounded-xl bg-white/8 hover:bg-white/15 text-zinc-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Tab Switcher: Sources | Episodes | Chapters */}
            {(hasEpisodesTab || hasChaptersTab || availableStreams.length > 0) && (
              <div className="px-4 py-2.5 border-b border-white/10 flex items-center gap-1.5 shrink-0 bg-black/25">
                <button
                  type="button"
                  onClick={() => setActiveTab('sources')}
                  style={
                    activeTab === 'sources'
                      ? { backgroundColor: accent.hex, color: accent.contrastText }
                      : undefined
                  }
                  className={`flex-1 min-h-[38px] px-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    activeTab === 'sources'
                      ? 'font-bold'
                      : 'bg-white/6 hover:bg-white/12 text-zinc-300'
                  }`}
                >
                  <Radio className="w-3.5 h-3.5" />
                  <span>Sources ({availableStreams.length || 1})</span>
                </button>

                {hasEpisodesTab && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('episodes')}
                    style={
                      activeTab === 'episodes'
                        ? { backgroundColor: accent.hex, color: accent.contrastText }
                        : undefined
                    }
                    className={`flex-1 min-h-[38px] px-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      activeTab === 'episodes'
                        ? 'font-bold'
                        : 'bg-white/6 hover:bg-white/12 text-zinc-300'
                    }`}
                  >
                    <Tv className="w-3.5 h-3.5" />
                    <span>Episodes</span>
                  </button>
                )}

                {hasChaptersTab && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('chapters')}
                    style={
                      activeTab === 'chapters'
                        ? { backgroundColor: accent.hex, color: accent.contrastText }
                        : undefined
                    }
                    className={`flex-1 min-h-[38px] px-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      activeTab === 'chapters'
                        ? 'font-bold'
                        : 'bg-white/6 hover:bg-white/12 text-zinc-300'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>Chapters ({chapters.length})</span>
                  </button>
                )}
              </div>
            )}

            {/* Drawer Content */}
            {activeTab === 'chapters' ? (
              <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2 no-scrollbar">
                {chapters.map((ch, idx) => {
                  const isCurrent = idx === currentChapterIdx;
                  return (
                    <button
                      key={`${ch.title}-${ch.startSec}`}
                      type="button"
                      onClick={() => {
                        onJumpToChapter?.(ch.startSec);
                        onClose();
                      }}
                      style={
                        isCurrent
                          ? { backgroundColor: accent.softBg, borderColor: accent.border }
                          : undefined
                      }
                      className={`w-full p-3 rounded-xl border text-left transition-all flex items-center justify-between gap-3 cursor-pointer ${
                        isCurrent
                          ? 'text-white'
                          : 'bg-white/[0.04] hover:bg-white/[0.09] border-white/10 text-zinc-200'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-xs font-mono font-bold shrink-0"
                          style={
                            isCurrent
                              ? { backgroundColor: accent.hex, color: accent.contrastText }
                              : { backgroundColor: 'rgba(255,255,255,0.08)', color: '#a1a1aa' }
                          }
                        >
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs sm:text-[13px] font-semibold truncate">
                            {ch.title}
                          </div>
                          <div className="text-[11px] font-mono text-zinc-400 tabular-nums mt-0.5">
                            {formatPlayerTime(ch.startSec)}
                            {ch.endSec ? ` – ${formatPlayerTime(ch.endSec)}` : ''}
                          </div>
                        </div>
                      </div>
                      {isCurrent && (
                        <Check className="w-4 h-4 shrink-0" style={{ color: accent.hex }} />
                      )}
                    </button>
                  );
                })}
              </div>
            ) : activeTab === 'sources' ? (
              <div className="flex-1 flex flex-col min-h-0">
                {rawSources.length > 1 && (
                  <div className="px-3 sm:px-4 py-2.5 border-b border-white/8 space-y-2 bg-black/20 shrink-0">
                    <div className="flex items-center gap-1.5">
                      <div className="relative flex-1">
                        <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={sourceSearch}
                          onChange={e => setSourceSearch(e.target.value)}
                          placeholder="Filter codec, addon, language..."
                          aria-label="Filter stream sources"
                          className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-white/[0.06] border border-white/10 text-[11px] text-white placeholder:text-zinc-500 outline-none focus:border-white/25"
                        />
                      </div>
                      {onSelectStream && (
                        <button
                          type="button"
                          onClick={() => {
                            const best = rankAndSelectAutoplayStream(rawSources, autoplayFilters);
                            if (best) {
                              onSelectStream(best);
                              onClose();
                            }
                          }}
                          title="Auto-pick best stream using your Autoplay Rules"
                          style={{
                            backgroundColor: accent.softBg,
                            color: accent.hex,
                            borderColor: accent.border
                          }}
                          className="h-8 px-2.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap cursor-pointer shrink-0 hover:opacity-90"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>Best</span>
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                      {(['all', '4k', '1080p', '720p'] as QualityFilter[]).map(q => {
                        const active = sourceQuality === q;
                        return (
                          <button
                            key={q}
                            type="button"
                            onClick={() => setSourceQuality(q)}
                            style={
                              active
                                ? { backgroundColor: accent.hex, color: accent.contrastText }
                                : undefined
                            }
                            className={`px-2 h-6 rounded-md text-[10px] font-mono uppercase font-semibold whitespace-nowrap cursor-pointer shrink-0 ${
                              active ? '' : 'bg-white/[0.06] text-zinc-300 hover:bg-white/12'
                            }`}
                          >
                            {q}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => setSourceType(prev => (prev === 'direct' ? 'all' : 'direct'))}
                        style={
                          sourceType === 'direct'
                            ? { backgroundColor: accent.hex, color: accent.contrastText }
                            : undefined
                        }
                        className={`px-2 h-6 rounded-md text-[10px] font-semibold whitespace-nowrap cursor-pointer shrink-0 ${
                          sourceType === 'direct'
                            ? ''
                            : 'bg-white/[0.06] text-zinc-300 hover:bg-white/12'
                        }`}
                      >
                        Direct
                      </button>
                      <button
                        type="button"
                        onClick={() => setSourceCachedOnly(prev => !prev)}
                        style={
                          sourceCachedOnly
                            ? { backgroundColor: accent.hex, color: accent.contrastText }
                            : undefined
                        }
                        className={`px-2 h-6 rounded-md text-[10px] font-semibold whitespace-nowrap cursor-pointer shrink-0 ${
                          sourceCachedOnly
                            ? ''
                            : 'bg-white/[0.06] text-zinc-300 hover:bg-white/12'
                        }`}
                      >
                        Cached
                      </button>
                      <select
                        value={sourceSort}
                        onChange={e => setSourceSort(e.target.value as SortOption)}
                        aria-label="Sort sources"
                        className="ml-auto h-6 px-1.5 rounded-md bg-black/60 border border-white/12 text-[10px] text-zinc-200 outline-none cursor-pointer shrink-0"
                      >
                        <option value="recommended">Smart</option>
                        <option value="direct_first">Direct 1st</option>
                        <option value="quality_desc">Quality</option>
                        <option value="seeders_desc">Seeders</option>
                      </select>
                    </div>
                  </div>
                )}

                <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2 no-scrollbar">
                  {filteredSources.length === 0 ? (
                    <div className="py-10 text-center space-y-2">
                      <p className="text-xs text-zinc-400">No sources match these filters.</p>
                      <button
                        type="button"
                        onClick={() => {
                          setSourceSearch('');
                          setSourceQuality('all');
                          setSourceType('all');
                          setSourceCachedOnly(false);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white cursor-pointer"
                      >
                        Reset Filters
                      </button>
                    </div>
                  ) : (
                    filteredSources.map((s, idx) => {
                      const isActive =
                        s.id === activeStream.id ||
                        (s.url && s.url === activeStream.url && s.name === activeStream.name);
                      const cls = classifyStream(s);
                      const subtitle = [
                        s.quality || s.resolution,
                        cls.cacheLabel,
                        cls.shortTransportTag,
                        s.videoCodec,
                        s.audioCodec,
                        s.size,
                        typeof s.seeders === 'number' && s.seeders > 0 ? `${s.seeders}S` : '',
                        s.addonName
                      ]
                        .filter(Boolean)
                        .join(' · ');

                      return (
                        <button
                          key={s.id || `${s.name}-${idx}`}
                          type="button"
                          disabled={!onSelectStream}
                          onClick={() => {
                            if (onSelectStream) {
                              onSelectStream(s);
                              onClose();
                            }
                          }}
                          style={
                            isActive
                              ? { backgroundColor: accent.softBg, borderColor: accent.border }
                              : undefined
                          }
                          className={`w-full p-3 rounded-xl border text-left transition-all flex items-start justify-between gap-3 ${
                            isActive
                              ? 'text-white'
                              : 'bg-white/[0.04] hover:bg-white/[0.09] border-white/10 text-zinc-200'
                          } ${onSelectStream ? 'cursor-pointer' : 'cursor-default'}`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-xs sm:text-[13px] font-semibold line-clamp-1">
                              {s.serverName || s.name || `Source ${idx + 1}`}
                            </div>
                            {s.title && s.title !== s.name && (
                              <div className="text-[11px] text-zinc-400 line-clamp-2 mt-0.5 leading-snug">
                                {s.title}
                              </div>
                            )}
                            {subtitle && (
                              <div
                                className="text-[11px] font-mono mt-1.5"
                                style={{ color: isActive ? accent.hex : 'rgba(228,228,231,0.78)' }}
                              >
                                {subtitle}
                              </div>
                            )}
                          </div>

                          <div className="shrink-0 mt-0.5">
                            {isActive ? (
                              <span
                                className="w-7 h-7 rounded-full flex items-center justify-center"
                                style={{ backgroundColor: accent.hex, color: accent.contrastText }}
                              >
                                <Check className="w-3.5 h-3.5" />
                              </span>
                            ) : (
                              <span className="w-7 h-7 rounded-full bg-white/8 text-zinc-300 flex items-center justify-center">
                                <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col min-h-0">
                {validSeasons.length > 1 && onSelectSeason && (
                  <div className="px-4 py-2.5 border-b border-white/8 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
                    {validSeasons.map(s => {
                      const active = s.seasonNumber === selectedSeason;
                      return (
                        <button
                          key={s.seasonNumber}
                          type="button"
                          onClick={() => onSelectSeason(s.seasonNumber)}
                          style={
                            active
                              ? { backgroundColor: accent.hex, color: accent.contrastText }
                              : undefined
                          }
                          className={`px-3 min-h-[34px] rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                            active
                              ? 'font-bold'
                              : 'bg-white/6 text-zinc-300 hover:bg-white/12 hover:text-white'
                          }`}
                        >
                          {s.name && !/^season\s+\d+$/i.test(s.name)
                            ? s.name
                            : `Season ${s.seasonNumber}`}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2.5 no-scrollbar">
                  {isLoadingEpisodes ? (
                    Array.from({ length: 5 }).map((_, i) => (
                      <div
                        key={i}
                        className="flex gap-3 p-2.5 rounded-xl bg-white/[0.04] border border-white/[0.06] animate-pulse"
                      >
                        <div className="w-28 aspect-video rounded-lg bg-white/10 shrink-0" />
                        <div className="flex-1 space-y-2 py-1">
                          <div className="h-3.5 bg-white/10 rounded w-3/4" />
                          <div className="h-2.5 bg-white/5 rounded w-full" />
                        </div>
                      </div>
                    ))
                  ) : episodes.length === 0 ? (
                    <div className="py-12 text-center text-xs text-zinc-400">
                      No episodes available for Season {selectedSeason}.
                    </div>
                  ) : (
                    episodes.map(ep => {
                      const isCurrent =
                        ep.seasonNumber === currentSeason && ep.episodeNumber === currentEpisode;
                      return (
                        <button
                          key={ep.id || `${ep.seasonNumber}-${ep.episodeNumber}`}
                          type="button"
                          onClick={() => {
                            onSelectEpisode?.(ep.seasonNumber, ep.episodeNumber);
                            onClose();
                          }}
                          style={
                            isCurrent
                              ? { backgroundColor: accent.softBg, borderColor: accent.border }
                              : undefined
                          }
                          className={`w-full flex items-start gap-3 p-2.5 rounded-xl border text-left transition-all cursor-pointer group ${
                            isCurrent
                              ? ''
                              : 'bg-white/[0.04] hover:bg-white/[0.09] border-white/10'
                          }`}
                        >
                          <div className="relative w-28 aspect-video rounded-lg overflow-hidden bg-black shrink-0">
                            <MediaImage
                              src={ep.stillUrl}
                              alt={ep.title}
                              aspectRatio="backdrop"
                              mediaType="episode"
                              title={`E${ep.episodeNumber}`}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                            <div
                              className={`absolute inset-0 flex items-center justify-center transition-opacity ${
                                isCurrent
                                  ? 'bg-black/40 opacity-100'
                                  : 'bg-black/45 opacity-0 group-hover:opacity-100'
                              }`}
                            >
                              <div
                                className="w-7 h-7 rounded-full flex items-center justify-center shadow"
                                style={{ backgroundColor: accent.hex, color: accent.contrastText }}
                              >
                                <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                              </div>
                            </div>
                          </div>

                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                              <span
                                className={isCurrent ? 'font-bold' : 'text-zinc-400'}
                                style={isCurrent ? { color: accent.hex } : undefined}
                              >
                                E{String(ep.episodeNumber).padStart(2, '0')}
                                {isCurrent ? ' · Playing' : ''}
                              </span>
                              {ep.runtime && (
                                <span className="text-zinc-400 inline-flex items-center gap-1">
                                  <Clock className="w-2.5 h-2.5" />
                                  {ep.runtime}m
                                </span>
                              )}
                            </div>
                            <h3 className="text-xs sm:text-[13px] font-semibold text-white line-clamp-1 mt-0.5">
                              {ep.title || `Episode ${ep.episodeNumber}`}
                            </h3>
                            {ep.overview && (
                              <p className="text-[11px] text-zinc-400 line-clamp-2 mt-1 leading-snug">
                                {ep.overview}
                              </p>
                            )}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </aside>
        </div>
      )}
    </>
  );
});

StremioSideDrawer.displayName = 'StremioSideDrawer';
