import React, { useMemo, useState, useEffect } from 'react';
import {
  Check,
  Download,
  ExternalLink,
  Copy,
  Sliders,
  Volume2,
  Maximize2,
  Tv,
  CopyCheck,
  Minus,
  Plus,
  RefreshCw,
  Shield,
  Gauge,
  Subtitles,
  Activity,
  Smartphone,
  Clock,
  FastForward,
  Palette,
  Upload,
  Filter
} from 'lucide-react';
import {
  StremioAudioTrack,
  StremioSubtitleTrack,
  StremioVideoScale,
  STREMIO_SPEED_RATES,
  STREMIO_SUBTITLE_DELAY_STEP_SEC,
  getVideoScaleLabel,
  groupSubtitlesByLanguage,
  snapDelaySeconds
} from '../../utils/stremioPlayerLogic.js';
import {
  NuvioAccentTheme,
  NUVIO_ACCENT_LIST,
  NUVIO_ACCENT_THEMES,
  NuvioPlayerPreferences,
  SubtitleBackgroundStyle,
  SubtitleTextColor
} from '../../utils/nuvioPlayerSettings.js';
import {
  AutoplayAudioLangPref,
  AutoplayHdrPref,
  AutoplayResolutionPref,
  NuvioAutoplayFilters
} from '../../utils/nuvioAutoplayFilter.js';
import { TorrentStatusResponse } from '../../types/index.js';

export type ActiveStremioMenu =
  | null
  | 'subtitles'
  | 'audio'
  | 'speed'
  | 'options'
  | 'statistics';

interface SubtitlesMenuProps {
  subtitles: StremioSubtitleTrack[];
  activeSubtitleId: string;
  onSelectSubtitle: (id: string) => void;
  subtitleDelaySec: number;
  onChangeSubtitleDelay: (nextDelay: number) => void;
  subtitleSizePercent: number;
  onChangeSubtitleSize: (nextSize: number) => void;
  subtitleVerticalOffsetPercent: number;
  onChangeSubtitleVerticalOffset: (nextOffset: number) => void;
  subtitleColor?: SubtitleTextColor;
  onChangeSubtitleColor?: (color: SubtitleTextColor) => void;
  subtitleBg?: SubtitleBackgroundStyle;
  onChangeSubtitleBg?: (bg: SubtitleBackgroundStyle) => void;
  subtitleBold?: boolean;
  onChangeSubtitleBold?: (bold: boolean) => void;
  accent?: NuvioAccentTheme;
  onDownloadActiveSubtitle?: () => void;
  canDownloadSubtitle: boolean;
  onUploadSubtitleFile?: (file: File) => void;
  onRefreshSubtitles?: () => void;
  isRefreshingSubtitles?: boolean;
}

export const StremioSubtitlesMenu: React.FC<SubtitlesMenuProps> = ({
  subtitles,
  activeSubtitleId,
  onSelectSubtitle,
  subtitleDelaySec,
  onChangeSubtitleDelay,
  subtitleSizePercent,
  onChangeSubtitleSize,
  subtitleVerticalOffsetPercent,
  onChangeSubtitleVerticalOffset,
  subtitleColor = 'white',
  onChangeSubtitleColor,
  subtitleBg = 'soft',
  onChangeSubtitleBg,
  subtitleBold = false,
  onChangeSubtitleBold,
  accent = NUVIO_ACCENT_THEMES.white,
  onDownloadActiveSubtitle,
  canDownloadSubtitle,
  onUploadSubtitleFile,
  onRefreshSubtitles,
  isRefreshingSubtitles = false
}) => {
  const groups = useMemo(() => groupSubtitlesByLanguage(subtitles), [subtitles]);
  const activeTrack = useMemo(
    () => subtitles.find(s => s.id === activeSubtitleId) || null,
    [subtitles, activeSubtitleId]
  );

  const [selectedLang, setSelectedLang] = useState<string>(() => {
    if (activeTrack) return activeTrack.lang;
    return groups[0]?.lang || 'off';
  });

  useEffect(() => {
    if (activeSubtitleId === 'off') {
      setSelectedLang('off');
    } else if (activeTrack) {
      setSelectedLang(activeTrack.lang);
    }
  }, [activeSubtitleId, activeTrack]);

  const currentGroup = useMemo(() => {
    if (selectedLang === 'off') return null;
    return groups.find(g => g.lang === selectedLang) || groups[0] || null;
  }, [groups, selectedLang]);

  return (
    <div
      role="dialog"
      aria-label="Subtitles menu"
      onClick={e => e.stopPropagation()}
      onDoubleClick={e => e.stopPropagation()}
      className="w-[min(94vw,700px)] rounded-2xl bg-[#0d0e14]/96 backdrop-blur-2xl border border-white/12 shadow-[0_24px_64px_rgba(0,0,0,0.88)] overflow-hidden text-white"
    >
      <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-white/10 max-h-[70vh]">
        {/* Languages Column */}
        <div className="flex flex-col min-h-[150px] max-h-[220px] sm:max-h-[380px]">
          <div className="px-4 py-3 border-b border-white/8 text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
            Languages
          </div>
          <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5 no-scrollbar">
            <button
              type="button"
              onClick={() => {
                setSelectedLang('off');
                onSelectSubtitle('off');
              }}
              style={
                activeSubtitleId === 'off'
                  ? { backgroundColor: accent.softBg, color: accent.hex }
                  : undefined
              }
              className={`w-full min-h-[40px] px-3 py-2 rounded-lg text-left text-xs font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                activeSubtitleId === 'off'
                  ? 'font-semibold'
                  : 'text-zinc-200 hover:bg-white/8'
              }`}
            >
              <span>Off</span>
              {activeSubtitleId === 'off' && (
                <Check className="w-3.5 h-3.5 shrink-0" style={{ color: accent.hex }} />
              )}
            </button>

            {groups.map(group => {
              const isSelectedLang = selectedLang === group.lang && activeSubtitleId !== 'off';
              const isActiveInLang = activeTrack?.lang === group.lang;
              const lit = isSelectedLang || isActiveInLang;
              return (
                <button
                  key={group.lang}
                  type="button"
                  onClick={() => {
                    setSelectedLang(group.lang);
                    if (group.tracks.length > 0 && activeTrack?.lang !== group.lang) {
                      onSelectSubtitle(group.tracks[0].id);
                    }
                  }}
                  style={
                    lit
                      ? { backgroundColor: accent.softBg, color: accent.hex }
                      : undefined
                  }
                  className={`w-full min-h-[40px] px-3 py-2 rounded-lg text-left text-xs font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    lit ? 'font-semibold' : 'text-zinc-200 hover:bg-white/8'
                  }`}
                >
                  <span className="truncate">{group.langLabel}</span>
                  <span className="text-[10px] font-mono text-zinc-400 tabular-nums shrink-0">
                    {group.tracks.length}
                  </span>
                </button>
              );
            })}

            {groups.length === 0 && (
              <div className="px-3 py-6 text-xs text-zinc-500 text-center">
                No subtitle tracks found for this stream.
              </div>
            )}
          </div>
        </div>

        {/* Variants Column */}
        <div className="flex flex-col min-h-[140px] max-h-[210px] sm:max-h-[380px]">
          <div className="px-4 py-3 border-b border-white/8 text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
            Tracks
          </div>
          <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5 no-scrollbar">
            {currentGroup ? (
              currentGroup.tracks.map((track, idx) => {
                const isSelected = track.id === activeSubtitleId;
                return (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => onSelectSubtitle(track.id)}
                    style={
                      isSelected
                        ? { backgroundColor: accent.hex, color: accent.contrastText }
                        : undefined
                    }
                    className={`w-full min-h-[42px] px-3 py-2 rounded-lg text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                      isSelected ? 'font-semibold' : 'text-zinc-200 hover:bg-white/8'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs truncate">
                        {track.label || `${currentGroup.langLabel} #${idx + 1}`}
                      </div>
                      <div
                        className={`text-[10px] font-mono uppercase tracking-wider mt-0.5 ${
                          isSelected ? 'opacity-75' : 'text-zinc-400'
                        }`}
                      >
                        {track.source || track.origin}
                      </div>
                    </div>
                    {isSelected && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                );
              })
            ) : (
              <div className="px-3 py-8 text-xs text-zinc-500 text-center">
                {activeSubtitleId === 'off'
                  ? 'Subtitles are disabled. Choose a language to browse tracks.'
                  : 'Select a language.'}
              </div>
            )}
          </div>
        </div>

        {/* Appearance & Sync Column */}
        <div className="flex flex-col p-3.5 gap-3 justify-between bg-black/25 overflow-y-auto max-h-[380px] no-scrollbar">
          <div className="space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-400 flex items-center gap-1.5">
              <Subtitles className="w-3.5 h-3.5" style={{ color: accent.hex }} />
              <span>Style & Sync</span>
            </div>

            {/* Delay Stepper */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-zinc-300">
                <span>Sync Delay</span>
                <span className="font-mono tabular-nums" style={{ color: accent.hex }}>
                  {subtitleDelaySec > 0 ? `+${subtitleDelaySec.toFixed(2)}s` : `${subtitleDelaySec.toFixed(2)}s`}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Decrease subtitle delay"
                  onClick={() =>
                    onChangeSubtitleDelay(snapDelaySeconds(subtitleDelaySec, -STREMIO_SUBTITLE_DELAY_STEP_SEC))
                  }
                  className="flex-1 min-h-[36px] rounded-lg bg-white/8 hover:bg-white/15 flex items-center justify-center text-white transition-colors cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onChangeSubtitleDelay(0)}
                  className="px-2.5 min-h-[36px] rounded-lg bg-white/5 hover:bg-white/12 text-[11px] font-mono text-zinc-300 cursor-pointer"
                >
                  Reset
                </button>
                <button
                  type="button"
                  aria-label="Increase subtitle delay"
                  onClick={() =>
                    onChangeSubtitleDelay(snapDelaySeconds(subtitleDelaySec, STREMIO_SUBTITLE_DELAY_STEP_SEC))
                  }
                  className="flex-1 min-h-[36px] rounded-lg bg-white/8 hover:bg-white/15 flex items-center justify-center text-white transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Size Stepper */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-zinc-300">
                <span>Text Size</span>
                <span className="font-mono tabular-nums" style={{ color: accent.hex }}>{subtitleSizePercent}%</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Decrease subtitle size"
                  onClick={() => onChangeSubtitleSize(Math.max(75, subtitleSizePercent - 25))}
                  className="flex-1 min-h-[36px] rounded-lg bg-white/8 hover:bg-white/15 flex items-center justify-center text-white transition-colors cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onChangeSubtitleSize(100)}
                  className="px-2.5 min-h-[36px] rounded-lg bg-white/5 hover:bg-white/12 text-[11px] font-mono text-zinc-300 cursor-pointer"
                >
                  100%
                </button>
                <button
                  type="button"
                  aria-label="Increase subtitle size"
                  onClick={() => onChangeSubtitleSize(Math.min(200, subtitleSizePercent + 25))}
                  className="flex-1 min-h-[36px] rounded-lg bg-white/8 hover:bg-white/15 flex items-center justify-center text-white transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Vertical Offset Stepper */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-zinc-300">
                <span>Vertical Offset</span>
                <span className="font-mono tabular-nums" style={{ color: accent.hex }}>{subtitleVerticalOffsetPercent}%</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Lower subtitle position"
                  onClick={() =>
                    onChangeSubtitleVerticalOffset(Math.max(0, subtitleVerticalOffsetPercent - 5))
                  }
                  className="flex-1 min-h-[36px] rounded-lg bg-white/8 hover:bg-white/15 flex items-center justify-center text-white transition-colors cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onChangeSubtitleVerticalOffset(5)}
                  className="px-2.5 min-h-[36px] rounded-lg bg-white/5 hover:bg-white/12 text-[11px] font-mono text-zinc-300 cursor-pointer"
                >
                  Default
                </button>
                <button
                  type="button"
                  aria-label="Raise subtitle position"
                  onClick={() =>
                    onChangeSubtitleVerticalOffset(Math.min(35, subtitleVerticalOffsetPercent + 5))
                  }
                  className="flex-1 min-h-[36px] rounded-lg bg-white/8 hover:bg-white/15 flex items-center justify-center text-white transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Nuvio Subtitle Color & Background */}
            {onChangeSubtitleColor && (
              <div className="space-y-1">
                <span className="text-[11px] text-zinc-300 block">Text Color</span>
                <div className="grid grid-cols-3 gap-1">
                  {(['white', 'yellow', 'cyan'] as SubtitleTextColor[]).map(c => {
                    const active = subtitleColor === c;
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => onChangeSubtitleColor(c)}
                        style={
                          active
                            ? { backgroundColor: accent.hex, color: accent.contrastText }
                            : undefined
                        }
                        className={`min-h-[32px] rounded-lg text-[11px] font-semibold capitalize cursor-pointer transition-colors ${
                          active ? '' : 'bg-white/8 hover:bg-white/14 text-zinc-300'
                        }`}
                      >
                        {c}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {onChangeSubtitleBg && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-zinc-300">
                  <span>Background</span>
                  {onChangeSubtitleBold && (
                    <button
                      type="button"
                      onClick={() => onChangeSubtitleBold(!subtitleBold)}
                      style={
                        subtitleBold
                          ? { color: accent.hex }
                          : undefined
                      }
                      className={`text-[11px] font-semibold cursor-pointer ${
                        subtitleBold ? '' : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      Bold {subtitleBold ? 'On' : 'Off'}
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(['soft', 'box', 'none'] as SubtitleBackgroundStyle[]).map(bg => {
                    const active = subtitleBg === bg;
                    return (
                      <button
                        key={bg}
                        type="button"
                        onClick={() => onChangeSubtitleBg(bg)}
                        style={
                          active
                            ? { backgroundColor: accent.hex, color: accent.contrastText }
                            : undefined
                        }
                        className={`min-h-[32px] rounded-lg text-[11px] font-semibold capitalize cursor-pointer transition-colors ${
                          active ? '' : 'bg-white/8 hover:bg-white/14 text-zinc-300'
                        }`}
                      >
                        {bg}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-1.5 pt-1">
            {(onUploadSubtitleFile || onRefreshSubtitles) && (
              <div className="flex items-center gap-1.5">
                {onUploadSubtitleFile && (
                  <label className="flex-1 min-h-[36px] px-2.5 rounded-lg bg-white/10 hover:bg-white/18 text-[11px] font-semibold text-white flex items-center justify-center gap-1.5 transition-colors cursor-pointer">
                    <Upload className="w-3.5 h-3.5" style={{ color: accent.hex }} />
                    <span>Load .srt/.vtt/.ass</span>
                    <input
                      type="file"
                      accept=".srt,.vtt,.ass,.ssa,text/vtt,application/x-subrip"
                      className="hidden"
                      onChange={e => {
                        const f = e.target.files?.[0];
                        if (f) onUploadSubtitleFile(f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                )}
                {onRefreshSubtitles && (
                  <button
                    type="button"
                    disabled={isRefreshingSubtitles}
                    onClick={onRefreshSubtitles}
                    title="Re-search addon subtitles"
                    aria-label="Reload addon subtitles"
                    className="min-w-[36px] min-h-[36px] px-2 rounded-lg bg-white/10 hover:bg-white/18 disabled:opacity-50 text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${isRefreshingSubtitles ? 'animate-spin' : ''}`}
                      style={{ color: accent.hex }}
                    />
                  </button>
                )}
              </div>
            )}

            {canDownloadSubtitle && onDownloadActiveSubtitle && (
              <button
                type="button"
                onClick={onDownloadActiveSubtitle}
                className="w-full min-h-[36px] px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/18 text-xs font-semibold text-white flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" style={{ color: accent.hex }} />
                <span>Download VTT</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

interface AudioMenuProps {
  tracks: StremioAudioTrack[];
  selectedTrackId: string;
  onSelectTrack: (track: StremioAudioTrack) => void;
  audioDelaySec: number;
  onChangeAudioDelay: (nextDelay: number) => void;
  isTransmuxing: boolean;
  onOpenVlcHub: () => void;
  accent?: NuvioAccentTheme;
}

export const StremioAudioMenu: React.FC<AudioMenuProps> = ({
  tracks,
  selectedTrackId,
  onSelectTrack,
  audioDelaySec,
  onChangeAudioDelay,
  isTransmuxing,
  onOpenVlcHub,
  accent = NUVIO_ACCENT_THEMES.white
}) => {
  const minDelay = isTransmuxing ? -5 : 0;
  const maxDelay = 5;

  return (
    <div
      role="dialog"
      aria-label="Audio menu"
      onClick={e => e.stopPropagation()}
      onDoubleClick={e => e.stopPropagation()}
      className="w-[min(92vw,340px)] rounded-2xl bg-[#0d0e14]/96 backdrop-blur-2xl border border-white/12 shadow-[0_24px_64px_rgba(0,0,0,0.88)] overflow-hidden text-white"
    >
      <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-[0.12em] text-zinc-400 flex items-center gap-1.5">
          <Volume2 className="w-3.5 h-3.5" style={{ color: accent.hex }} />
          <span>Audio Tracks</span>
        </span>
        <span className="text-[11px] font-mono text-zinc-500 tabular-nums">{tracks.length}</span>
      </div>

      <div className="max-h-56 overflow-y-auto p-1.5 space-y-1 no-scrollbar">
        {tracks.map(track => {
          const isSelected = track.id === selectedTrackId;
          return (
            <button
              key={track.id}
              type="button"
              onClick={() => onSelectTrack(track)}
              style={
                isSelected
                  ? { backgroundColor: accent.hex, color: accent.contrastText }
                  : undefined
              }
              className={`w-full min-h-[42px] px-3 py-2 rounded-lg text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                isSelected ? 'font-semibold' : 'text-zinc-200 hover:bg-white/8'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs truncate">{track.label}</div>
                <div
                  className={`text-[10px] font-mono uppercase tracking-wider ${
                    isSelected ? 'opacity-75' : 'text-zinc-400'
                  }`}
                >
                  {track.lang === 'und'
                    ? track.id === 'default-audio-0'
                      ? 'Default'
                      : 'Unlabeled'
                    : track.lang.toUpperCase()}
                  {track.codec ? ` · ${track.codec}` : ''}
                </div>
              </div>
              {isSelected && <Check className="w-3.5 h-3.5 shrink-0" />}
            </button>
          );
        })}
      </div>

      <div className="p-3.5 border-t border-white/10 bg-black/25 space-y-3">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-zinc-300">
            <span>Audio Delay</span>
            <span className="font-mono tabular-nums" style={{ color: accent.hex }}>
              {audioDelaySec > 0 ? `+${audioDelaySec.toFixed(2)}s` : `${audioDelaySec.toFixed(2)}s`}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Decrease audio delay"
              onClick={() =>
                onChangeAudioDelay(snapDelaySeconds(audioDelaySec, -0.1, minDelay, maxDelay))
              }
              className="flex-1 min-h-[38px] rounded-lg bg-white/8 hover:bg-white/15 flex items-center justify-center cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onChangeAudioDelay(0)}
              className="px-2.5 min-h-[38px] rounded-lg bg-white/5 hover:bg-white/12 text-[11px] font-mono text-zinc-300 cursor-pointer"
            >
              0.00s
            </button>
            <button
              type="button"
              aria-label="Increase audio delay"
              onClick={() =>
                onChangeAudioDelay(snapDelaySeconds(audioDelaySec, 0.1, minDelay, maxDelay))
              }
              className="flex-1 min-h-[38px] rounded-lg bg-white/8 hover:bg-white/15 flex items-center justify-center cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenVlcHub}
          style={{
            backgroundColor: accent.softBg,
            color: accent.hex,
            borderColor: accent.border
          }}
          className="w-full min-h-[40px] px-3 py-2 rounded-lg border text-xs font-semibold flex items-center justify-center gap-2 transition-opacity hover:opacity-90 cursor-pointer"
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>200% Preamp & 10-Band EQ</span>
        </button>
      </div>
    </div>
  );
};

interface SpeedMenuProps {
  playbackRate: number;
  onChangePlaybackRate: (rate: number) => void;
  accent?: NuvioAccentTheme;
}

export const StremioSpeedMenu: React.FC<SpeedMenuProps> = ({
  playbackRate,
  onChangePlaybackRate,
  accent = NUVIO_ACCENT_THEMES.white
}) => {
  return (
    <div
      role="dialog"
      aria-label="Playback speed menu"
      onClick={e => e.stopPropagation()}
      onDoubleClick={e => e.stopPropagation()}
      className="w-[min(92vw,310px)] rounded-2xl bg-[#0d0e14]/96 backdrop-blur-2xl border border-white/12 shadow-[0_24px_64px_rgba(0,0,0,0.88)] p-4 text-white space-y-3.5"
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-[0.12em] text-zinc-400 flex items-center gap-1.5">
          <Gauge className="w-3.5 h-3.5" style={{ color: accent.hex }} />
          <span>Playback Speed</span>
        </span>
        <span className="text-sm font-mono font-bold tabular-nums" style={{ color: accent.hex }}>
          {playbackRate.toFixed(2).replace(/\.00$/, '.0')}x
        </span>
      </div>

      <input
        type="range"
        min={0.1}
        max={4}
        step={0.05}
        value={playbackRate}
        aria-label="Custom playback speed"
        onChange={e => onChangePlaybackRate(Number(e.target.value))}
        style={{ accentColor: accent.hex }}
        className="w-full cursor-pointer"
      />

      <div className="grid grid-cols-4 gap-1.5">
        {STREMIO_SPEED_RATES.map(rate => {
          const active = Math.abs(playbackRate - rate) < 0.01;
          return (
            <button
              key={rate}
              type="button"
              onClick={() => onChangePlaybackRate(rate)}
              style={
                active
                  ? { backgroundColor: accent.hex, color: accent.contrastText }
                  : undefined
              }
              className={`min-h-[38px] rounded-lg text-xs font-mono font-semibold tabular-nums transition-colors cursor-pointer ${
                active ? 'font-bold' : 'bg-white/8 hover:bg-white/15 text-zinc-200'
              }`}
            >
              {rate}x
            </button>
          );
        })}
      </div>
    </div>
  );
};

interface OptionsMenuProps {
  streamUrl?: string;
  externalStreamUrl?: string;
  isMagnet: boolean;
  copiedLink: boolean;
  copiedInfo: boolean;
  onCopyLink: () => void;
  onCopyPlaybackInfo: () => void;
  onOpenInVlc: () => void;
  onOpenExternalModal: () => void;
  onOpenVlcModal: () => void;
  onOpenStatistics?: () => void;
  canPiP?: boolean;
  onTogglePiP?: () => void;
  videoScale: StremioVideoScale;
  onCycleVideoScale: () => void;
  canDownloadSubtitle: boolean;
  onDownloadSubtitle: () => void;
  canUseExoPlayer?: boolean;
  onOpenInExoPlayer?: () => void;
  nuvioPrefs?: NuvioPlayerPreferences;
  onUpdateNuvioPrefs?: (patch: Partial<NuvioPlayerPreferences>) => void;
  autoplayFilters?: NuvioAutoplayFilters;
  onUpdateAutoplayFilters?: (patch: Partial<NuvioAutoplayFilters>) => void;
  accent?: NuvioAccentTheme;
}

export const StremioOptionsMenu: React.FC<OptionsMenuProps> = ({
  streamUrl,
  externalStreamUrl,
  isMagnet,
  copiedLink,
  copiedInfo,
  onCopyLink,
  onCopyPlaybackInfo,
  onOpenInVlc,
  onOpenExternalModal,
  onOpenVlcModal,
  onOpenStatistics,
  canPiP,
  onTogglePiP,
  videoScale,
  onCycleVideoScale,
  canDownloadSubtitle,
  onDownloadSubtitle,
  canUseExoPlayer = false,
  onOpenInExoPlayer,
  nuvioPrefs,
  onUpdateNuvioPrefs,
  autoplayFilters,
  onUpdateAutoplayFilters,
  accent = NUVIO_ACCENT_THEMES.white
}) => {
  return (
    <div
      role="dialog"
      aria-label="Player settings and external players"
      onClick={e => e.stopPropagation()}
      onDoubleClick={e => e.stopPropagation()}
      className="w-[min(92vw,328px)] rounded-2xl bg-[#0d0e14]/96 backdrop-blur-2xl border border-white/12 shadow-[0_24px_64px_rgba(0,0,0,0.88)] p-2.5 text-white space-y-1 max-h-[70vh] overflow-y-auto no-scrollbar"
    >
      {/* Nuvio Stream X Accent Theme & Experience */}
      {nuvioPrefs && onUpdateNuvioPrefs && (
        <div className="p-2.5 rounded-xl bg-white/[0.04] space-y-2.5 mb-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-zinc-400 flex items-center gap-1.5">
              <Palette className="w-3.5 h-3.5" style={{ color: accent.hex }} />
              <span>Accent Color</span>
            </span>
            <span className="text-[11px] text-zinc-300">{accent.label}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            {NUVIO_ACCENT_LIST.map(theme => {
              const selected = nuvioPrefs.accentTheme === theme.id;
              return (
                <button
                  key={theme.id}
                  type="button"
                  aria-label={`Set accent color to ${theme.label}`}
                  title={theme.label}
                  onClick={() => onUpdateNuvioPrefs({ accentTheme: theme.id })}
                  className={`w-8 h-8 rounded-full flex items-center justify-center transition-transform cursor-pointer ${
                    selected ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-[#0d0e14]' : 'hover:scale-105 opacity-80 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: theme.hex }}
                >
                  {selected && <Check className="w-3.5 h-3.5" style={{ color: theme.contrastText }} />}
                </button>
              );
            })}
          </div>

          <div className="pt-2 border-t border-white/8 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onUpdateNuvioPrefs({ showOsdClock: !nuvioPrefs.showOsdClock })}
              style={
                nuvioPrefs.showOsdClock
                  ? { backgroundColor: accent.softBg, color: accent.hex, borderColor: accent.border }
                  : undefined
              }
              className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                nuvioPrefs.showOsdClock ? '' : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/10'
              }`}
            >
              <Clock className="w-3 h-3" />
              <span>OSD Clock</span>
            </button>
            <button
              type="button"
              onClick={() => onUpdateNuvioPrefs({ showPauseOverlay: !nuvioPrefs.showPauseOverlay })}
              style={
                nuvioPrefs.showPauseOverlay
                  ? { backgroundColor: accent.softBg, color: accent.hex, borderColor: accent.border }
                  : undefined
              }
              className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                nuvioPrefs.showPauseOverlay ? '' : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/10'
              }`}
            >
              <span>Pause Info</span>
            </button>
          </div>

          <div className="space-y-1.5 pt-1 border-t border-white/8">
            <div className="text-[10px] font-semibold uppercase tracking-[0.1em] text-zinc-400 flex items-center gap-1.5">
              <FastForward className="w-3 h-3" style={{ color: accent.hex }} />
              <span>Auto-Skip Segments</span>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  { key: 'autoSkipIntro', label: 'Intro' },
                  { key: 'autoSkipRecap', label: 'Recap' },
                  { key: 'autoSkipCredits', label: 'Credits' }
                ] as const
              ).map(item => {
                const enabled = nuvioPrefs[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onUpdateNuvioPrefs({ [item.key]: !enabled })}
                    style={
                      enabled
                        ? { backgroundColor: accent.hex, color: accent.contrastText }
                        : undefined
                    }
                    className={`min-h-[32px] rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                      enabled ? '' : 'bg-white/8 text-zinc-300 hover:bg-white/14'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/8">
            <span className="text-[11px] text-zinc-400">Seek Step</span>
            <div className="flex items-center gap-1">
              {([5, 10, 15, 30] as const).map(step => {
                const active = nuvioPrefs.skipStepSeconds === step;
                return (
                  <button
                    key={step}
                    type="button"
                    onClick={() => onUpdateNuvioPrefs({ skipStepSeconds: step })}
                    style={
                      active
                        ? { backgroundColor: accent.hex, color: accent.contrastText }
                        : undefined
                    }
                    className={`px-2 min-h-[28px] rounded-md text-[11px] font-mono tabular-nums font-semibold cursor-pointer transition-colors ${
                      active ? '' : 'bg-white/8 text-zinc-300 hover:bg-white/14'
                    }`}
                  >
                    {step}s
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Autoplay Filtering Rules (functional stream selection & episode progression) */}
      {autoplayFilters && onUpdateAutoplayFilters && (
        <div className="p-2.5 rounded-xl bg-white/[0.04] space-y-2 mb-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-zinc-400 flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5" style={{ color: accent.hex }} />
              <span>Autoplay Rules</span>
            </span>
            <button
              type="button"
              onClick={() =>
                onUpdateAutoplayFilters({
                  autoplayNextEpisode: !autoplayFilters.autoplayNextEpisode
                })
              }
              style={
                autoplayFilters.autoplayNextEpisode
                  ? { backgroundColor: accent.softBg, color: accent.hex, borderColor: accent.border }
                  : undefined
              }
              className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold cursor-pointer transition-colors ${
                autoplayFilters.autoplayNextEpisode
                  ? ''
                  : 'border-white/10 bg-white/[0.04] text-zinc-400 hover:text-white'
              }`}
            >
              Auto-Next {autoplayFilters.autoplayNextEpisode ? 'On' : 'Off'}
            </button>
          </div>

          <div className="space-y-1">
            <span className="text-[10px] text-zinc-400 block">Preferred Quality</span>
            <div className="grid grid-cols-4 gap-1">
              {(['any', '4k', '1080p', '720p'] as AutoplayResolutionPref[]).map(res => {
                const active = autoplayFilters.preferredResolution === res;
                return (
                  <button
                    key={res}
                    type="button"
                    onClick={() => onUpdateAutoplayFilters({ preferredResolution: res })}
                    style={
                      active
                        ? { backgroundColor: accent.hex, color: accent.contrastText }
                        : undefined
                    }
                    className={`min-h-[28px] rounded-md text-[10px] font-mono uppercase font-semibold cursor-pointer transition-colors ${
                      active ? '' : 'bg-white/8 text-zinc-300 hover:bg-white/14'
                    }`}
                  >
                    {res}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <label className="space-y-0.5 block">
              <span className="text-[10px] text-zinc-400 block">Audio Language</span>
              <select
                value={autoplayFilters.preferredAudioLang}
                onChange={e =>
                  onUpdateAutoplayFilters({
                    preferredAudioLang: e.target.value as AutoplayAudioLangPref
                  })
                }
                className="w-full h-8 px-2 rounded-md bg-black/50 border border-white/12 text-[11px] text-white outline-none cursor-pointer"
              >
                <option value="any">Any</option>
                <option value="en">English</option>
                <option value="ja">Japanese</option>
                <option value="ko">Korean</option>
                <option value="hi">Hindi</option>
                <option value="es">Spanish</option>
                <option value="fr">French</option>
                <option value="de">German</option>
              </select>
            </label>

            <label className="space-y-0.5 block">
              <span className="text-[10px] text-zinc-400 block">HDR / DV</span>
              <select
                value={autoplayFilters.hdrPreference}
                onChange={e =>
                  onUpdateAutoplayFilters({
                    hdrPreference: e.target.value as AutoplayHdrPref
                  })
                }
                className="w-full h-8 px-2 rounded-md bg-black/50 border border-white/12 text-[11px] text-white outline-none cursor-pointer"
              >
                <option value="any">Any</option>
                <option value="prefer">Prefer HDR</option>
                <option value="avoid">Avoid HDR</option>
              </select>
            </label>
          </div>

          <div className="flex items-center justify-between gap-1.5">
            <label className="flex items-center gap-1.5 text-[10px] text-zinc-400">
              <span>Max GB</span>
              <input
                type="number"
                min={0.5}
                max={200}
                step={0.5}
                placeholder="No limit"
                value={autoplayFilters.maxSizeGb ?? ''}
                onChange={e => {
                  const val = e.target.value.trim();
                  const num = val ? Number(val) : NaN;
                  onUpdateAutoplayFilters({
                    maxSizeGb: Number.isFinite(num) && num > 0 ? num : null
                  });
                }}
                className="w-16 h-7 px-1.5 rounded-md bg-black/50 border border-white/12 text-[11px] font-mono text-white outline-none"
              />
            </label>

            <button
              type="button"
              onClick={() => onUpdateAutoplayFilters({ cachedOnly: !autoplayFilters.cachedOnly })}
              style={
                autoplayFilters.cachedOnly
                  ? { backgroundColor: accent.hex, color: accent.contrastText }
                  : undefined
              }
              className={`px-2 min-h-[28px] rounded-md text-[10px] font-semibold cursor-pointer ${
                autoplayFilters.cachedOnly ? '' : 'bg-white/8 text-zinc-300 hover:bg-white/14'
              }`}
            >
              Cached
            </button>
            <button
              type="button"
              onClick={() => onUpdateAutoplayFilters({ directOnly: !autoplayFilters.directOnly })}
              style={
                autoplayFilters.directOnly
                  ? { backgroundColor: accent.hex, color: accent.contrastText }
                  : undefined
              }
              className={`px-2 min-h-[28px] rounded-md text-[10px] font-semibold cursor-pointer ${
                autoplayFilters.directOnly ? '' : 'bg-white/8 text-zinc-300 hover:bg-white/14'
              }`}
            >
              Direct
            </button>
          </div>
        </div>
      )}

      {canUseExoPlayer && onOpenInExoPlayer && (
        <button
          type="button"
          onClick={onOpenInExoPlayer}
          style={{
            backgroundColor: accent.softBg,
            color: accent.hex,
            borderColor: accent.border
          }}
          className="w-full min-h-[40px] px-3 py-2 rounded-xl text-left text-xs font-bold flex items-center gap-2.5 transition-opacity hover:opacity-90 cursor-pointer border"
        >
          <Smartphone className="w-4 h-4 shrink-0" />
          <span>Play in ExoPlayer (Native)</span>
        </button>
      )}

      {externalStreamUrl && (
        <button
          type="button"
          onClick={onOpenInVlc}
          className="w-full min-h-[40px] px-3 py-2 rounded-xl hover:bg-white/10 text-left text-xs font-semibold flex items-center gap-2.5 transition-colors cursor-pointer"
          style={{ color: accent.hex }}
        >
          <ExternalLink className="w-4 h-4 shrink-0" />
          <span>Open in VLC Player</span>
        </button>
      )}

      <button
        type="button"
        onClick={onOpenExternalModal}
        className="w-full min-h-[40px] px-3 py-2 rounded-xl hover:bg-white/10 text-left text-xs font-medium flex items-center gap-2.5 transition-colors cursor-pointer text-zinc-200"
      >
        <Tv className="w-4 h-4 text-zinc-400 shrink-0" />
        <span>External Players (Infuse, Outplayer, Lenna...)</span>
      </button>

      <button
        type="button"
        onClick={onOpenVlcModal}
        className="w-full min-h-[40px] px-3 py-2 rounded-xl hover:bg-white/10 text-left text-xs font-medium flex items-center gap-2.5 transition-colors cursor-pointer text-zinc-200"
      >
        <Sliders className="w-4 h-4 text-zinc-400 shrink-0" />
        <span>Codec Hub, EQ & Video FX</span>
      </button>

      {onOpenStatistics && (
        <button
          type="button"
          onClick={onOpenStatistics}
          className="w-full min-h-[40px] px-3 py-2 rounded-xl hover:bg-white/10 text-left text-xs font-medium flex items-center gap-2.5 transition-colors cursor-pointer text-zinc-200"
        >
          <Activity className="w-4 h-4 text-zinc-400 shrink-0" />
          <span>Stream Info & Quality</span>
        </button>
      )}

      {canPiP && onTogglePiP && (
        <button
          type="button"
          onClick={onTogglePiP}
          className="w-full min-h-[40px] px-3 py-2 rounded-xl hover:bg-white/10 text-left text-xs font-medium flex items-center gap-2.5 transition-colors cursor-pointer text-zinc-200 sm:hidden"
        >
          <Maximize2 className="w-4 h-4 text-zinc-400 shrink-0" />
          <span>Picture-in-Picture</span>
        </button>
      )}

      <button
        type="button"
        onClick={onCycleVideoScale}
        className="w-full min-h-[40px] px-3 py-2 rounded-xl hover:bg-white/10 text-left text-xs font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer text-zinc-200"
      >
        <span className="flex items-center gap-2.5">
          <Maximize2 className="w-4 h-4 text-zinc-400 shrink-0" />
          <span>Aspect Ratio</span>
        </span>
        <span className="text-[11px] font-mono" style={{ color: accent.hex }}>{getVideoScaleLabel(videoScale)}</span>
      </button>

      <div className="my-1 border-t border-white/8" />

      <button
        type="button"
        onClick={onCopyLink}
        className="w-full min-h-[40px] px-3 py-2 rounded-xl hover:bg-white/10 text-left text-xs font-medium flex items-center gap-2.5 transition-colors cursor-pointer text-zinc-200"
      >
        {copiedLink ? <CopyCheck className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-zinc-400" />}
        <span>{copiedLink ? 'Link Copied' : isMagnet ? 'Copy Magnet Link' : 'Copy Stream Link'}</span>
      </button>

      {streamUrl && !isMagnet && (
        <a
          href={streamUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full min-h-[40px] px-3 py-2 rounded-xl hover:bg-white/10 text-left text-xs font-medium flex items-center gap-2.5 transition-colors cursor-pointer text-zinc-200"
        >
          <ExternalLink className="w-4 h-4 text-zinc-400 shrink-0" />
          <span>Open in New Tab</span>
        </a>
      )}

      {canDownloadSubtitle && (
        <button
          type="button"
          onClick={onDownloadSubtitle}
          className="w-full min-h-[40px] px-3 py-2 rounded-xl hover:bg-white/10 text-left text-xs font-medium flex items-center gap-2.5 transition-colors cursor-pointer text-zinc-200"
        >
          <Download className="w-4 h-4 text-zinc-400 shrink-0" />
          <span>Download Subtitles (.vtt)</span>
        </button>
      )}

      <button
        type="button"
        onClick={onCopyPlaybackInfo}
        className="w-full min-h-[40px] px-3 py-2 rounded-xl hover:bg-white/10 text-left text-xs font-medium flex items-center gap-2.5 transition-colors cursor-pointer text-zinc-200"
      >
        {copiedInfo ? (
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
        ) : (
          <Activity className="w-4 h-4 text-zinc-400 shrink-0" />
        )}
        <span>{copiedInfo ? 'Diagnostics Copied' : 'Copy Playback Info'}</span>
      </button>
    </div>
  );
};

export interface HlsLevelOption {
  index: number;
  label: string;
  bitrate?: number;
}

interface StatisticsMenuProps {
  activeEngineLabel: string;
  resolvedEngine?: 'EXOPLAYER' | 'LIBMPV';
  resolvedRule?: string;
  manualEngineOverride?: 'EXOPLAYER' | 'LIBMPV' | null;
  onChangeEngineOverride?: (override: 'EXOPLAYER' | 'LIBMPV' | null) => void;
  failoverUsed?: boolean;
  resolution?: string;
  videoCodec?: string;
  audioCodec?: string;
  bufferedAheadSeconds: number;
  usingProxy: boolean;
  usingTransmux: boolean;
  onToggleProxy: () => void;
  onTriggerTransmux: () => void;
  canTransmux: boolean;
  hlsLevels: HlsLevelOption[];
  activeHlsLevel: number;
  onSelectHlsLevel: (levelIndex: number) => void;
  torrentStatus: TorrentStatusResponse | null;
  accent?: NuvioAccentTheme;
}

export const StremioStatisticsMenu: React.FC<StatisticsMenuProps> = ({
  activeEngineLabel,
  resolvedEngine,
  resolvedRule,
  manualEngineOverride = null,
  onChangeEngineOverride,
  failoverUsed = false,
  resolution,
  videoCodec,
  audioCodec,
  bufferedAheadSeconds,
  usingProxy,
  usingTransmux,
  onToggleProxy,
  onTriggerTransmux,
  canTransmux,
  hlsLevels,
  activeHlsLevel,
  onSelectHlsLevel,
  torrentStatus,
  accent = NUVIO_ACCENT_THEMES.white
}) => {
  return (
    <div
      role="dialog"
      aria-label="Stream statistics and quality"
      onClick={e => e.stopPropagation()}
      onDoubleClick={e => e.stopPropagation()}
      className="w-[min(92vw,340px)] rounded-2xl bg-[#0d0e14]/96 backdrop-blur-2xl border border-white/12 shadow-[0_24px_64px_rgba(0,0,0,0.88)] p-4 text-white space-y-3.5"
    >
      <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
        <span className="text-xs font-semibold uppercase tracking-[0.12em] text-zinc-400 flex items-center gap-1.5">
          <Activity className="w-3.5 h-3.5" style={{ color: accent.hex }} />
          <span>Stream Info & Quality</span>
        </span>
      </div>

      <dl className="grid grid-cols-2 gap-y-2 gap-x-3 text-xs">
        <dt className="text-zinc-400">Engine</dt>
        <dd className="text-right font-mono text-zinc-100 truncate">{activeEngineLabel}</dd>

        {resolution && (
          <>
            <dt className="text-zinc-400">Resolution</dt>
            <dd className="text-right font-mono" style={{ color: accent.hex }}>{resolution}</dd>
          </>
        )}

        {(videoCodec || audioCodec) && (
          <>
            <dt className="text-zinc-400">Codecs</dt>
            <dd className="text-right font-mono text-zinc-200 truncate">
              {[videoCodec, audioCodec].filter(Boolean).join(' · ')}
            </dd>
          </>
        )}

        <dt className="text-zinc-400">Buffer Ahead</dt>
        <dd className="text-right font-mono tabular-nums text-zinc-200">
          {Math.max(0, bufferedAheadSeconds).toFixed(1)}s
        </dd>

        {resolvedEngine && (
          <>
            <dt className="text-zinc-400">Decoder Route</dt>
            <dd className="text-right font-mono text-zinc-200 truncate">
              {resolvedEngine === 'EXOPLAYER' ? 'ExoPlayer' : 'libmpv / FFmpeg'}
              {failoverUsed ? ' (Failover)' : manualEngineOverride ? ' (Manual)' : resolvedRule ? ` · ${resolvedRule.replace(/_/g, ' ')}` : ''}
            </dd>
          </>
        )}
      </dl>

      {onChangeEngineOverride && (
        <div className="space-y-1.5 pt-2 border-t border-white/10">
          <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-zinc-400">
            Decoder Engine Mode
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: null, label: 'Auto' },
                { id: 'EXOPLAYER', label: 'ExoPlayer' },
                { id: 'LIBMPV', label: 'libmpv' }
              ] as const
            ).map(opt => {
              const selected = manualEngineOverride === opt.id;
              return (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => onChangeEngineOverride(opt.id)}
                  style={
                    selected
                      ? { backgroundColor: accent.hex, color: accent.contrastText }
                      : undefined
                  }
                  className={`min-h-[32px] rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                    selected ? 'font-bold' : 'bg-white/8 hover:bg-white/15 text-zinc-200'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {hlsLevels.length > 0 && (
        <div className="space-y-1.5 pt-2 border-t border-white/10">
          <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-zinc-400">
            Adaptive Quality
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => onSelectHlsLevel(-1)}
              style={
                activeHlsLevel === -1
                  ? { backgroundColor: accent.hex, color: accent.contrastText }
                  : undefined
              }
              className={`px-2.5 min-h-[34px] rounded-lg text-xs font-mono transition-colors cursor-pointer ${
                activeHlsLevel === -1 ? 'font-bold' : 'bg-white/8 hover:bg-white/15 text-zinc-200'
              }`}
            >
              Auto
            </button>
            {hlsLevels.map(lvl => (
              <button
                key={lvl.index}
                type="button"
                onClick={() => onSelectHlsLevel(lvl.index)}
                style={
                  activeHlsLevel === lvl.index
                    ? { backgroundColor: accent.hex, color: accent.contrastText }
                    : undefined
                }
                className={`px-2.5 min-h-[34px] rounded-lg text-xs font-mono transition-colors cursor-pointer ${
                  activeHlsLevel === lvl.index
                    ? 'font-bold'
                    : 'bg-white/8 hover:bg-white/15 text-zinc-200'
                }`}
              >
                {lvl.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {torrentStatus && (
        <div className="pt-2 border-t border-white/10 space-y-1 text-xs">
          <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-sky-300">
            P2P Swarm
          </div>
          <div className="flex justify-between text-zinc-300 font-mono tabular-nums">
            <span>Peers: {torrentStatus.peers}</span>
            <span>
              {typeof torrentStatus.downloadSpeed === 'number'
                ? `${(torrentStatus.downloadSpeed / (1024 * 1024)).toFixed(2)} MB/s`
                : 'Streaming'}
            </span>
          </div>
        </div>
      )}

      <div className="pt-2 border-t border-white/10 flex items-center gap-2">
        <button
          type="button"
          onClick={onToggleProxy}
          className={`flex-1 min-h-[38px] px-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            usingProxy
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
              : 'bg-white/8 hover:bg-white/15 text-zinc-200'
          }`}
        >
          <Shield className="w-3.5 h-3.5" />
          <span>{usingProxy ? 'Proxy On' : 'Use Proxy'}</span>
        </button>

        {canTransmux && (
          <button
            type="button"
            onClick={onTriggerTransmux}
            style={
              usingTransmux
                ? { backgroundColor: accent.softBg, color: accent.hex, borderColor: accent.border }
                : undefined
            }
            className={`flex-1 min-h-[38px] px-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer border ${
              usingTransmux ? '' : 'border-transparent bg-white/8 hover:bg-white/15 text-zinc-200'
            }`}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{usingTransmux ? 'Transmux On' : 'Transmux'}</span>
          </button>
        )}
      </div>
    </div>
  );
};
