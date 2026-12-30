import React from 'react';
import {
  Play,
  X,
  Tv,
  Copy,
  Check,
  Clock,
  ChevronRight,
  Layers
} from 'lucide-react';
import { EpisodeInfo } from '../../types/index.js';
import { ExternalPlayerTarget, launchExternalPlayer } from '../../utils/externalPlayers.js';
import { MediaImage } from '../common/MediaImage.js';
import { NuvioAccentTheme, NUVIO_ACCENT_THEMES } from '../../utils/nuvioPlayerSettings.js';

interface SeasonSummary {
  seasonNumber: number;
  name?: string;
  episodeCount?: number;
}

interface PlayerEpisodesDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  seriesTitle: string;
  seasons: SeasonSummary[];
  selectedSeason: number;
  onSelectSeason: (seasonNumber: number) => void;
  episodes: EpisodeInfo[];
  isLoadingEpisodes: boolean;
  currentSeason: number;
  currentEpisode: number;
  onSelectEpisode: (seasonNumber: number, episodeNumber: number) => void;
}

export const PlayerEpisodesDrawer: React.FC<PlayerEpisodesDrawerProps> = ({
  isOpen,
  onClose,
  seriesTitle,
  seasons,
  selectedSeason,
  onSelectSeason,
  episodes,
  isLoadingEpisodes,
  currentSeason,
  currentEpisode,
  onSelectEpisode
}) => {
  if (!isOpen) return null;

  const validSeasons = seasons.filter(s => s.seasonNumber > 0);

  return (
    <div
      className="absolute inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm"
      onClick={onClose}
      onDoubleClick={e => e.stopPropagation()}
    >
      <aside
        aria-label="Episodes Drawer"
        className="w-full max-w-md h-full bg-[#0d0f0b]/98 border-l border-amber-200/[0.1] flex flex-col shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <p className="text-[10px] font-mono uppercase tracking-[0.14em] text-amber-400 font-semibold">
              Episodes
            </p>
            <h2 className="text-sm font-bold font-display text-white truncate">
              {seriesTitle}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close episodes drawer"
            className="p-2 rounded-xl bg-white/5 hover:bg-white/12 text-stone-300 hover:text-white border border-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Season Selector Tabs */}
        {validSeasons.length > 1 && (
          <div className="px-5 py-3 border-b border-white/[0.07] flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
            {validSeasons.map(s => {
              const active = s.seasonNumber === selectedSeason;
              return (
                <button
                  key={s.seasonNumber}
                  type="button"
                  onClick={() => onSelectSeason(s.seasonNumber)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-amber-400 text-zinc-950 font-bold'
                      : 'bg-white/5 text-stone-300 hover:bg-white/10 hover:text-white'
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

        {/* Episode List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5 no-scrollbar">
          {isLoadingEpisodes ? (
            Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="flex gap-3 p-2.5 rounded-xl bg-white/[0.03] border border-white/[0.06] animate-pulse"
              >
                <div className="w-28 aspect-video rounded-lg bg-white/10 shrink-0" />
                <div className="flex-1 space-y-2 py-1">
                  <div className="h-3.5 bg-white/10 rounded w-3/4" />
                  <div className="h-2.5 bg-white/5 rounded w-full" />
                </div>
              </div>
            ))
          ) : episodes.length === 0 ? (
            <div className="py-12 text-center text-xs text-stone-400">
              No episode information available for Season {selectedSeason}.
            </div>
          ) : (
            episodes.map(ep => {
              const isCurrent =
                ep.seasonNumber === currentSeason && ep.episodeNumber === currentEpisode;
              return (
                <button
                  key={ep.id || `${ep.seasonNumber}-${ep.episodeNumber}`}
                  type="button"
                  onClick={() => onSelectEpisode(ep.seasonNumber, ep.episodeNumber)}
                  className={`w-full flex items-start gap-3 p-2.5 rounded-xl border text-left transition-all cursor-pointer group ${
                    isCurrent
                      ? 'bg-amber-400/12 border-amber-400/50 shadow-lg'
                      : 'bg-[#151812] hover:bg-[#1e2219] border-white/[0.07] hover:border-amber-400/35'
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
                      <div className="w-7 h-7 rounded-full bg-amber-400 text-zinc-950 flex items-center justify-center shadow">
                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                      </div>
                    </div>
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                      <span className={isCurrent ? 'text-amber-400 font-bold' : 'text-stone-400'}>
                        E{String(ep.episodeNumber).padStart(2, '0')}
                        {isCurrent ? ' · Playing' : ''}
                      </span>
                      {ep.runtime && (
                        <span className="text-stone-500">{ep.runtime}m</span>
                      )}
                    </div>
                    <h3 className="text-xs sm:text-[13px] font-semibold text-white group-hover:text-amber-200 transition-colors line-clamp-1 mt-0.5">
                      {ep.title || `Episode ${ep.episodeNumber}`}
                    </h3>
                    {ep.overview && (
                      <p className="text-[11px] text-stone-400 line-clamp-2 mt-1 leading-snug">
                        {ep.overview}
                      </p>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
};

interface PlayerUpNextOverlayProps {
  nextEpisode: EpisodeInfo;
  countdownSeconds: number | null;
  accent?: NuvioAccentTheme;
  onPlayNext: () => void;
  onDismiss: () => void;
}

export const PlayerUpNextOverlay: React.FC<PlayerUpNextOverlayProps> = ({
  nextEpisode,
  countdownSeconds,
  accent = NUVIO_ACCENT_THEMES.white,
  onPlayNext,
  onDismiss
}) => {
  return (
    <div
      style={{ borderColor: accent.border }}
      className="absolute bottom-24 right-4 sm:right-8 z-30 w-[300px] sm:w-[340px] rounded-2xl bg-[#0d0e14]/95 backdrop-blur-xl border p-3 shadow-2xl shadow-black/80"
      onClick={e => e.stopPropagation()}
      onDoubleClick={e => e.stopPropagation()}
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <span
          className="text-[10px] font-mono uppercase tracking-[0.14em] font-bold tabular-nums"
          style={{ color: accent.hex }}
        >
          {countdownSeconds !== null && countdownSeconds > 0
            ? `Up Next in ${countdownSeconds}s`
            : 'Up Next'}
        </span>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss up next"
          className="p-1 rounded-lg text-stone-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex items-center gap-3">
        <div className="w-24 aspect-video rounded-lg overflow-hidden bg-black shrink-0 border border-white/10">
          <MediaImage
            src={nextEpisode.stillUrl}
            alt={nextEpisode.title}
            aspectRatio="backdrop"
            mediaType="episode"
            title={`S${nextEpisode.seasonNumber}E${nextEpisode.episodeNumber}`}
            className="w-full h-full object-cover"
          />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-mono text-stone-400 tabular-nums">
            S{String(nextEpisode.seasonNumber).padStart(2, '0')}E
            {String(nextEpisode.episodeNumber).padStart(2, '0')}
          </p>
          <h4 className="text-xs font-bold text-white line-clamp-1 mt-0.5">
            {nextEpisode.title || `Episode ${nextEpisode.episodeNumber}`}
          </h4>
          {nextEpisode.runtime && (
            <span className="inline-flex items-center gap-1 text-[10px] text-stone-400 mt-1 font-mono tabular-nums">
              <Clock className="w-2.5 h-2.5" />
              {nextEpisode.runtime}m
            </span>
          )}
        </div>
      </div>

      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          onClick={onPlayNext}
          style={{ backgroundColor: accent.hex, color: accent.contrastText }}
          className="flex-1 py-2 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-opacity hover:opacity-90 cursor-pointer whitespace-nowrap"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          <span>Play Next Episode</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

interface PlayerExternalModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  targets: ExternalPlayerTarget[];
  streamUrl?: string;
  copiedLink: boolean;
  onCopyLink: () => void;
}

export const PlayerExternalModal: React.FC<PlayerExternalModalProps> = ({
  isOpen,
  onClose,
  title,
  targets,
  streamUrl,
  copiedLink,
  onCopyLink
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="bg-[#11140e] border border-amber-200/[0.15] rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3 bg-black/30">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-amber-400 shrink-0">
              <Tv className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold font-display text-white truncate">
                External Players
              </h2>
              <p className="text-[11px] text-stone-400 truncate">{title}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close external players modal"
            className="p-1.5 rounded-xl hover:bg-white/10 text-stone-400 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-3">
          <p className="text-xs text-stone-400 leading-relaxed">
            Launch this stream in a native desktop or mobile media player for lossless surround audio passthrough (TrueHD / DTS) and hardware 10-bit HEVC decoding.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {targets.length > 0 ? (
              targets.map(player => (
                <button
                  key={player.id}
                  type="button"
                  onClick={() => {
                    launchExternalPlayer(player, onCopyLink);
                    onClose();
                  }}
                  className="flex flex-col items-start p-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 hover:border-amber-400/45 text-left transition-all cursor-pointer group"
                >
                  <div className="flex items-center justify-between w-full gap-2">
                    <span className="font-semibold text-xs text-white group-hover:text-amber-300 flex items-center gap-1.5">
                      <Tv className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>{player.name}</span>
                    </span>
                    <span className="text-[10px] font-mono text-stone-400 shrink-0">
                      {player.badge}
                    </span>
                  </div>
                  <span className="text-[11px] text-stone-400 mt-1 line-clamp-1">
                    {player.description}
                  </span>
                </button>
              ))
            ) : (
              <div className="col-span-2 p-4 rounded-xl bg-white/5 text-center text-xs text-stone-400 flex items-center justify-center gap-2">
                <Layers className="w-4 h-4 text-amber-400" />
                <span>No direct stream URL resolved yet for external handoff.</span>
              </div>
            )}
          </div>

          {streamUrl && (
            <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono text-stone-500 truncate flex-1">
                {streamUrl}
              </span>
              <button
                type="button"
                onClick={onCopyLink}
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
              >
                {copiedLink ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedLink ? 'Copied' : 'Copy URL'}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
