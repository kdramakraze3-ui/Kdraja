import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Crosshair,
  Loader2,
  Minus,
  Play,
  Plus,
  RotateCcw,
  Search,
  Subtitles,
  X
} from 'lucide-react';
import {
  StremioSubtitleCue,
  computeManualSubtitleDelay,
  filterSubtitleCuesForSync,
  findClosestCueIndex,
  formatPlayerTime,
  formatSubtitleDelayOffset
} from '../../utils/stremioPlayerLogic.js';
import { NuvioAccentTheme, NUVIO_ACCENT_THEMES } from '../../utils/nuvioPlayerSettings.js';

export interface ManualSubtitleSyncModalProps {
  cues: StremioSubtitleCue[];
  trackLabel?: string;
  hasActiveTrack: boolean;
  isLoadingCues?: boolean;
  capturedTimeSec: number;
  currentDelaySec: number;
  onCaptureCurrentTime: () => void;
  onChangeCapturedTime: (nextSec: number) => void;
  onApplyDelay: (nextDelaySec: number, shouldResume: boolean) => void;
  onOpenSubtitlesMenu: () => void;
  onClose: () => void;
  accent?: NuvioAccentTheme;
}

function formatPreciseTimestamp(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00.0';
  const base = formatPlayerTime(seconds);
  const tenths = Math.floor((seconds % 1) * 10);
  return `${base}.${tenths}`;
}

export const ManualSubtitleSyncModal: React.FC<ManualSubtitleSyncModalProps> = ({
  cues,
  trackLabel,
  hasActiveTrack,
  isLoadingCues = false,
  capturedTimeSec,
  currentDelaySec,
  onCaptureCurrentTime,
  onChangeCapturedTime,
  onApplyDelay,
  onOpenSubtitlesMenu,
  onClose,
  accent = NUVIO_ACCENT_THEMES.white
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCueIndex, setSelectedCueIndex] = useState<number | null>(null);
  const [windowRadius, setWindowRadius] = useState<number>(60);
  const listRef = useRef<HTMLDivElement | null>(null);
  const nearestBtnRef = useRef<HTMLButtonElement | null>(null);
  const hasAutoScrolledRef = useRef(false);

  // Position in the raw subtitle timeline corresponding to the captured video time
  const subtitleTimelineTime = useMemo(
    () => Math.max(0, capturedTimeSec - currentDelaySec),
    [capturedTimeSec, currentDelaySec]
  );

  const visibleEntries = useMemo(
    () => filterSubtitleCuesForSync(cues, searchQuery, subtitleTimelineTime, windowRadius, 120),
    [cues, searchQuery, subtitleTimelineTime, windowRadius]
  );

  const closestIndex = useMemo(
    () => findClosestCueIndex(cues, subtitleTimelineTime),
    [cues, subtitleTimelineTime]
  );

  // Scroll the cue nearest the captured moment into view once when cues load
  useEffect(() => {
    if (hasAutoScrolledRef.current || searchQuery.trim() || !nearestBtnRef.current) return;
    nearestBtnRef.current.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior });
    hasAutoScrolledRef.current = true;
  }, [visibleEntries, searchQuery]);

  const handleJumpToCurrent = () => {
    setSearchQuery('');
    hasAutoScrolledRef.current = false;
    requestAnimationFrame(() => {
      nearestBtnRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      hasAutoScrolledRef.current = true;
    });
  };

  const selectedCue =
    selectedCueIndex !== null && cues[selectedCueIndex] ? cues[selectedCueIndex] : null;

  const computedDelaySec = selectedCue
    ? computeManualSubtitleDelay(capturedTimeSec, selectedCue.start)
    : null;

  const firstVisibleIdx = visibleEntries[0]?.cueIndex ?? 0;
  const lastVisibleIdx = visibleEntries[visibleEntries.length - 1]?.cueIndex ?? -1;
  const canExpandEarlier = !searchQuery.trim() && firstVisibleIdx > 0;
  const canExpandLater = !searchQuery.trim() && lastVisibleIdx >= 0 && lastVisibleIdx < cues.length - 1;

  return (
    <div
      role="dialog"
      aria-label="Manual subtitle sync"
      data-testid="manual-subtitle-sync-modal"
      onClick={e => e.stopPropagation()}
      onDoubleClick={e => e.stopPropagation()}
      onKeyDown={e => e.stopPropagation()}
      className="w-[min(95vw,660px)] max-h-[82vh] rounded-2xl bg-[#111218]/98 border border-white/12 shadow-[0_24px_64px_rgba(0,0,0,0.9)] overflow-hidden text-white flex flex-col"
    >
      {/* Header */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-white/10 bg-black/25 flex items-center justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Crosshair className="w-4 h-4 shrink-0" style={{ color: accent.hex }} />
            <h2 className="text-sm sm:text-base font-semibold tracking-tight truncate">
              Manual Subtitle Sync
            </h2>
          </div>
          <p className="text-xs text-zinc-400 truncate mt-0.5">
            {hasActiveTrack
              ? `${trackLabel || 'Active subtitle'} · ${cues.length} lines`
              : 'Pick a subtitle track first, then tap the line you heard'}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close manual subtitle sync"
          className="w-9 h-9 rounded-full hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Captured Video Moment Bar */}
      <div className="px-4 sm:px-5 py-3 border-b border-white/10 bg-white/[0.03] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs text-zinc-400 whitespace-nowrap">Heard at</span>
          <span
            data-testid="manual-sync-captured-time"
            className="text-sm font-mono font-semibold tabular-nums"
            style={{ color: accent.hex }}
          >
            {formatPreciseTimestamp(capturedTimeSec)}
          </span>
          <span className="text-xs text-zinc-500 hidden sm:inline">·</span>
          <span className="text-xs text-zinc-400 font-mono tabular-nums hidden sm:inline">
            Offset {formatSubtitleDelayOffset(currentDelaySec)}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Shift captured time back 0.5 seconds"
            onClick={() => onChangeCapturedTime(Math.max(0, Math.round((capturedTimeSec - 0.5) * 100) / 100))}
            className="min-h-[34px] px-2 rounded-lg bg-white/8 hover:bg-white/15 text-xs font-mono tabular-nums text-zinc-200 flex items-center gap-0.5 transition-colors cursor-pointer"
          >
            <Minus className="w-3 h-3" />
            <span>0.5s</span>
          </button>
          <button
            type="button"
            aria-label="Shift captured time forward 0.5 seconds"
            onClick={() => onChangeCapturedTime(Math.round((capturedTimeSec + 0.5) * 100) / 100)}
            className="min-h-[34px] px-2 rounded-lg bg-white/8 hover:bg-white/15 text-xs font-mono tabular-nums text-zinc-200 flex items-center gap-0.5 transition-colors cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            <span>0.5s</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onCaptureCurrentTime();
              hasAutoScrolledRef.current = false;
            }}
            className="min-h-[34px] px-3 rounded-lg bg-white/10 hover:bg-white/18 text-xs font-medium text-white whitespace-nowrap transition-colors cursor-pointer"
          >
            Capture Now
          </button>
        </div>
      </div>

      {/* Main Content */}
      {!hasActiveTrack ? (
        <div className="flex-1 flex flex-col items-center justify-center px-6 py-12 text-center gap-3">
          <Subtitles className="w-8 h-8 text-zinc-500" />
          <div className="space-y-1 max-w-sm">
            <p className="text-sm font-medium text-white">No subtitle track loaded</p>
            <p className="text-xs text-zinc-400">
              Select an addon, embedded, or local subtitle track to load dialogue lines and sync manually.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenSubtitlesMenu}
            style={{ backgroundColor: accent.hex, color: accent.contrastText }}
            className="mt-1 min-h-[40px] px-4 rounded-xl text-xs font-semibold cursor-pointer transition-opacity hover:opacity-90"
          >
            Choose Subtitles
          </button>
        </div>
      ) : isLoadingCues ? (
        <div className="flex-1 flex flex-col items-center justify-center px-6 py-14 gap-2.5 text-zinc-300">
          <Loader2 className="w-6 h-6 animate-spin" style={{ color: accent.hex }} />
          <p className="text-sm">Loading subtitle lines...</p>
        </div>
      ) : cues.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center px-6 py-12 text-center gap-3">
          <Subtitles className="w-8 h-8 text-zinc-500" />
          <div className="space-y-1 max-w-sm">
            <p className="text-sm font-medium text-white">No lines loaded for this track</p>
            <p className="text-xs text-zinc-400">
              Try choosing another subtitle track or loading a local .srt or .vtt file.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenSubtitlesMenu}
            style={{ backgroundColor: accent.hex, color: accent.contrastText }}
            className="mt-1 min-h-[40px] px-4 rounded-xl text-xs font-semibold cursor-pointer transition-opacity hover:opacity-90"
          >
            Switch Subtitles
          </button>
        </div>
      ) : (
        <>
          {/* Search & Jump Toolbar */}
          <div className="px-4 sm:px-5 py-2.5 border-b border-white/8 flex items-center gap-2 shrink-0">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search the line you heard..."
                aria-label="Search subtitle lines"
                className="w-full min-h-[38px] pl-9 pr-8 rounded-xl bg-white/[0.06] border border-white/10 focus:border-white/30 focus:outline-none text-xs sm:text-sm text-white placeholder:text-zinc-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleJumpToCurrent}
              className="min-h-[38px] px-3 rounded-xl bg-white/8 hover:bg-white/15 text-xs font-medium text-zinc-200 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              Jump to Now
            </button>
          </div>

          {/* Cue Selection List */}
          <div
            ref={listRef}
            className="flex-1 min-h-[220px] max-h-[380px] overflow-y-auto divide-y divide-white/[0.06]"
          >
            {visibleEntries.length === 0 ? (
              <div className="px-6 py-12 text-center space-y-2">
                <p className="text-sm text-zinc-300">No subtitle lines match "{searchQuery}"</p>
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-xs font-medium text-white underline underline-offset-4 hover:text-zinc-200 cursor-pointer"
                >
                  Clear search
                </button>
              </div>
            ) : (
              <>
                {canExpandEarlier && (
                  <button
                    type="button"
                    onClick={() => setWindowRadius(prev => prev + 80)}
                    className="w-full py-2.5 text-xs font-medium text-zinc-400 hover:text-white hover:bg-white/[0.04] transition-colors cursor-pointer"
                  >
                    Load earlier lines ({firstVisibleIdx} before)
                  </button>
                )}

                {visibleEntries.map(({ cueIndex, cue }) => {
                  const isSelected = selectedCueIndex === cueIndex;
                  const isNearest = cueIndex === closestIndex;
                  const shift = computeManualSubtitleDelay(capturedTimeSec, cue.start);

                  return (
                    <button
                      key={`${cueIndex}-${cue.start}`}
                      ref={isNearest ? nearestBtnRef : undefined}
                      type="button"
                      data-testid="manual-sync-cue-row"
                      aria-pressed={isSelected}
                      onClick={() => setSelectedCueIndex(cueIndex)}
                      style={
                        isSelected
                          ? { backgroundColor: accent.softBg }
                          : undefined
                      }
                      className={`w-full px-4 sm:px-5 py-3 text-left flex items-start gap-3 transition-colors cursor-pointer ${
                        isSelected ? '' : 'hover:bg-white/[0.05]'
                      }`}
                    >
                      <span
                        className={`text-[11px] sm:text-xs font-mono tabular-nums pt-0.5 shrink-0 w-[58px] ${
                          isSelected
                            ? 'font-semibold'
                            : isNearest
                              ? 'text-white font-medium'
                              : 'text-zinc-400'
                        }`}
                        style={isSelected ? { color: accent.hex } : undefined}
                      >
                        {formatPlayerTime(cue.start)}
                      </span>

                      <span className="flex-1 min-w-0 text-xs sm:text-sm leading-snug text-zinc-100 whitespace-pre-line">
                        {cue.text}
                      </span>

                      <span className="shrink-0 flex items-center gap-1.5 pt-0.5">
                        <span
                          className={`text-[11px] font-mono tabular-nums whitespace-nowrap ${
                            isSelected ? 'font-semibold' : 'text-zinc-400'
                          }`}
                          style={isSelected ? { color: accent.hex } : undefined}
                        >
                          {formatSubtitleDelayOffset(shift)}
                        </span>
                        {isSelected && (
                          <Check className="w-3.5 h-3.5 shrink-0" style={{ color: accent.hex }} />
                        )}
                      </span>
                    </button>
                  );
                })}

                {canExpandLater && (
                  <button
                    type="button"
                    onClick={() => setWindowRadius(prev => prev + 80)}
                    className="w-full py-2.5 text-xs font-medium text-zinc-400 hover:text-white hover:bg-white/[0.04] transition-colors cursor-pointer"
                  >
                    Load later lines ({cues.length - 1 - lastVisibleIdx} more)
                  </button>
                )}
              </>
            )}
          </div>

          {/* Sticky Footer Action Bar */}
          <div className="px-4 sm:px-5 py-3 border-t border-white/10 bg-black/35 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              {selectedCue && computedDelaySec !== null ? (
                <div className="text-xs text-zinc-300 flex items-center gap-1.5 min-w-0">
                  <span className="text-zinc-400 font-mono tabular-nums">
                    {formatSubtitleDelayOffset(currentDelaySec)}
                  </span>
                  <span className="text-zinc-500">→</span>
                  <span
                    data-testid="manual-sync-preview-offset"
                    className="font-mono font-semibold tabular-nums"
                    style={{ color: accent.hex }}
                  >
                    {formatSubtitleDelayOffset(computedDelaySec)}
                  </span>
                </div>
              ) : (
                <span className="text-xs text-zinc-400">
                  Tap the subtitle line you heard
                </span>
              )}

              {Math.abs(currentDelaySec) >= 0.05 && (
                <button
                  type="button"
                  onClick={() => onApplyDelay(0, false)}
                  className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-white cursor-pointer ml-1"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                disabled={computedDelaySec === null}
                onClick={() => {
                  if (computedDelaySec !== null) onApplyDelay(computedDelaySec, false);
                }}
                className="min-h-[38px] px-3.5 rounded-xl bg-white/10 hover:bg-white/18 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                Apply
              </button>
              <button
                type="button"
                disabled={computedDelaySec === null}
                data-testid="manual-sync-apply-resume"
                onClick={() => {
                  if (computedDelaySec !== null) onApplyDelay(computedDelaySec, true);
                }}
                style={
                  computedDelaySec !== null
                    ? { backgroundColor: accent.hex, color: accent.contrastText }
                    : undefined
                }
                className="min-h-[38px] px-4 rounded-xl bg-white/15 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold inline-flex items-center gap-1.5 transition-opacity hover:opacity-90 cursor-pointer whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Apply & Resume</span>
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
