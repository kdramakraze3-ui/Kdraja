import React, { useRef, useState, useCallback, useEffect } from 'react';
import { formatPlayerTime, PlayerChapter } from '../../utils/stremioPlayerLogic.js';
import { NuvioAccentTheme, NUVIO_ACCENT_THEMES, SkipSegment } from '../../utils/nuvioPlayerSettings.js';

export interface StremioSeekBarProps {
  currentTime: number;
  duration: number;
  bufferedEnd: number;
  playbackRate: number;
  loopA?: number | null;
  loopB?: number | null;
  skipSegments?: SkipSegment[];
  chapters?: PlayerChapter[];
  accent?: NuvioAccentTheme;
  disabled?: boolean;
  variant?: 'modern' | 'legacy';
  onSeek: (targetSeconds: number) => void;
  onSeekStart?: () => void;
  onSeekEnd?: () => void;
}

export const StremioSeekBar: React.FC<StremioSeekBarProps> = ({
  currentTime,
  duration,
  bufferedEnd,
  playbackRate,
  loopA = null,
  loopB = null,
  skipSegments = [],
  chapters = [],
  accent = NUVIO_ACCENT_THEMES.white,
  disabled = false,
  variant = 'modern',
  onSeek,
  onSeekStart,
  onSeekEnd
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const isDraggingRef = useRef(false);
  const [hoverState, setHoverState] = useState<{ ratio: number; time: number } | null>(null);
  const [dragTime, setDragTime] = useState<number | null>(null);
  const [showRemaining, setShowRemaining] = useState(false);

  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const displayedTime = dragTime !== null ? dragTime : currentTime;
  const progressRatio = safeDuration > 0 ? Math.max(0, Math.min(1, displayedTime / safeDuration)) : 0;
  const bufferedRatio = safeDuration > 0 ? Math.max(0, Math.min(1, bufferedEnd / safeDuration)) : 0;
  const isActiveDrag = dragTime !== null;

  const computeFromClientX = useCallback(
    (clientX: number) => {
      const el = trackRef.current;
      if (!el || safeDuration <= 0) return { ratio: 0, time: 0 };
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return { ratio: 0, time: 0 };
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      return { ratio, time: ratio * safeDuration };
    },
    [safeDuration]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || safeDuration <= 0) return;
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    isDraggingRef.current = true;
    onSeekStart?.();
    const { ratio, time } = computeFromClientX(e.clientX);
    setDragTime(time);
    setHoverState({ ratio, time });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || safeDuration <= 0) return;
    const { ratio, time } = computeFromClientX(e.clientX);
    setHoverState({ ratio, time });
    if (isDraggingRef.current || dragTime !== null) {
      setDragTime(time);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDraggingRef.current || dragTime !== null) {
      e.stopPropagation();
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {}
      isDraggingRef.current = false;
      const { time } = computeFromClientX(e.clientX);
      onSeek(time);
      setDragTime(null);
      onSeekEnd?.();
    }
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDraggingRef.current || dragTime !== null) {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {}
      isDraggingRef.current = false;
      setDragTime(null);
      onSeekEnd?.();
    }
  };

  useEffect(() => {
    if (disabled && (isDraggingRef.current || dragTime !== null)) {
      isDraggingRef.current = false;
      setDragTime(null);
      onSeekEnd?.();
    }
  }, [disabled, dragTime, onSeekEnd]);

  const loopStartPct =
    safeDuration > 0 && loopA !== null ? Math.max(0, Math.min(100, (loopA / safeDuration) * 100)) : null;
  const loopEndPct =
    safeDuration > 0 && loopB !== null ? Math.max(0, Math.min(100, (loopB / safeDuration) * 100)) : null;

  // Modern NuvioMobile thumbless timeline (PlayerTimeline.kt): 48dp hit target, 6dp->10dp bar bottom-aligned
  if (variant === 'modern') {
    const hoverChapter =
      hoverState && chapters.length > 0
        ? chapters.find(
            c =>
              hoverState.time >= c.startSec &&
              (c.endSec === undefined || hoverState.time <= c.endSec)
          )
        : undefined;
    const hoveredSeg =
      hoverState && skipSegments.length > 0
        ? skipSegments.find(s => hoverState.time >= s.startSec && hoverState.time <= s.endSec)
        : undefined;

    return (
      <div
        className="w-full select-none"
        onClick={e => e.stopPropagation()}
        onDoubleClick={e => e.stopPropagation()}
      >
        <div
          ref={trackRef}
          role="slider"
          tabIndex={0}
          aria-label="Playback timeline"
          aria-valuemin={0}
          aria-valuemax={Math.round(safeDuration)}
          aria-valuenow={Math.round(displayedTime)}
          aria-valuetext={formatPlayerTime(displayedTime)}
          onKeyDown={e => {
            if (disabled || safeDuration <= 0) return;
            if (e.key === 'ArrowRight') {
              e.preventDefault();
              onSeek(Math.min(safeDuration, displayedTime + 10));
            } else if (e.key === 'ArrowLeft') {
              e.preventDefault();
              onSeek(Math.max(0, displayedTime - 10));
            }
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onPointerLeave={() => {
            if (!isDraggingRef.current && dragTime === null) setHoverState(null);
          }}
          className={`relative w-full h-8 flex items-center group/seek touch-none focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70 rounded ${
            disabled || safeDuration <= 0 ? 'cursor-default opacity-60' : 'cursor-pointer'
          }`}
        >
          {hoverState && safeDuration > 0 && (
            <div
              className="absolute bottom-full mb-1.5 -translate-x-1/2 px-2.5 py-1 rounded-lg bg-[#0d0e14]/95 border border-white/15 text-[11px] font-mono text-white tabular-nums shadow-xl pointer-events-none whitespace-nowrap z-30 flex items-center gap-1.5"
              style={{
                left: `${Math.max(6, Math.min(94, hoverState.ratio * 100))}%`
              }}
            >
              <span>{formatPlayerTime(hoverState.time)}</span>
              {(hoverChapter || hoveredSeg) && (
                <>
                  <span className="text-zinc-500">·</span>
                  <span style={{ color: accent.hex }}>
                    {hoveredSeg?.label || hoverChapter?.title}
                  </span>
                </>
              )}
            </div>
          )}

          {/* Thumbless 6px -> 10px rounded track bar */}
          <div
            className={`relative w-full rounded-full bg-white/30 overflow-hidden transition-[height] duration-150 ${
              isActiveDrag ? 'h-2.5' : 'h-1.5 group-hover/seek:h-2.5'
            }`}
          >
            {/* Buffered fill */}
            <div
              className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-150"
              style={{
                width: `${bufferedRatio * 100}%`,
                backgroundColor: accent.hex,
                opacity: 0.35
              }}
            />

            {/* Skip segments markers */}
            {safeDuration > 0 &&
              skipSegments.map(seg => {
                const leftPct = Math.max(0, Math.min(100, (seg.startSec / safeDuration) * 100));
                const widthPct = Math.max(
                  0.6,
                  Math.min(100 - leftPct, ((seg.endSec - seg.startSec) / safeDuration) * 100)
                );
                return (
                  <div
                    key={`${seg.kind}-${seg.startSec}`}
                    className="absolute inset-y-0 pointer-events-none bg-sky-300/60"
                    style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                  />
                );
              })}

            {/* A-B Loop span */}
            {loopStartPct !== null && loopEndPct !== null && loopEndPct > loopStartPct && (
              <div
                className="absolute inset-y-0 bg-emerald-400/65 pointer-events-none"
                style={{ left: `${loopStartPct}%`, width: `${loopEndPct - loopStartPct}%` }}
              />
            )}

            {/* Accent gradient progress fill (no circular thumb!) */}
            <div
              className="absolute inset-y-0 left-0 rounded-full"
              style={{
                width: `${progressRatio * 100}%`,
                background: `linear-gradient(90deg, ${accent.hex}, #ffffff)`
              }}
            />

            {/* Chapter boundary ticks matching PlayerTimeline.kt */}
            {safeDuration > 0 &&
              chapters.map(ch => {
                if (ch.startSec <= 1) return null;
                const leftPct = Math.max(0, Math.min(100, (ch.startSec / safeDuration) * 100));
                return (
                  <div
                    key={`${ch.title}-${ch.startSec}`}
                    className="absolute inset-y-0 w-[2px] bg-black/60 pointer-events-none"
                    style={{ left: `${leftPct}%` }}
                  />
                );
              })}
          </div>
        </div>
      </div>
    );
  }

  // Legacy Nuvio seek bar
  return (
    <div
      className="w-full flex items-center gap-3 sm:gap-4 select-none"
      onClick={e => e.stopPropagation()}
      onDoubleClick={e => e.stopPropagation()}
    >
      <span className="text-xs sm:text-[13px] font-medium text-white tabular-nums shrink-0 min-w-[46px] text-left">
        {formatPlayerTime(displayedTime)}
      </span>

      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label="Playback timeline"
        aria-valuemin={0}
        aria-valuemax={Math.round(safeDuration)}
        aria-valuenow={Math.round(displayedTime)}
        aria-valuetext={formatPlayerTime(displayedTime)}
        onKeyDown={e => {
          if (disabled || safeDuration <= 0) return;
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            onSeek(Math.min(safeDuration, displayedTime + 10));
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            onSeek(Math.max(0, displayedTime - 10));
          }
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onPointerLeave={() => {
          if (!isDraggingRef.current && dragTime === null) setHoverState(null);
        }}
        className={`relative flex-1 h-9 flex items-center group/seek touch-none focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 rounded ${
          disabled || safeDuration <= 0 ? 'cursor-default opacity-60' : 'cursor-pointer'
        }`}
      >
        {hoverState && safeDuration > 0 && (() => {
          const hoveredSeg = skipSegments.find(
            s => hoverState.time >= s.startSec && hoverState.time <= s.endSec
          );
          return (
            <div
              className="absolute bottom-full mb-2 -translate-x-1/2 px-2.5 py-1 rounded-lg bg-[#0d0e14]/95 border border-white/15 text-[11px] font-mono text-white tabular-nums shadow-xl pointer-events-none whitespace-nowrap z-30 flex items-center gap-1.5"
              style={{
                left: `${Math.max(5, Math.min(95, hoverState.ratio * 100))}%`
              }}
            >
              <span>{formatPlayerTime(hoverState.time)}</span>
              {hoveredSeg && (
                <>
                  <span className="text-zinc-500">·</span>
                  <span style={{ color: accent.hex }}>{hoveredSeg.label}</span>
                </>
              )}
            </div>
          );
        })()}

        <div className="relative w-full h-1.5 group-hover/seek:h-2 transition-all duration-150 rounded-full bg-white/20 overflow-visible">
          <div
            className="absolute inset-y-0 left-0 rounded-full bg-white/30 transition-[width] duration-150"
            style={{ width: `${bufferedRatio * 100}%` }}
          />

          {safeDuration > 0 && skipSegments.map(seg => {
            const leftPct = Math.max(0, Math.min(100, (seg.startSec / safeDuration) * 100));
            const widthPct = Math.max(0.6, Math.min(100 - leftPct, ((seg.endSec - seg.startSec) / safeDuration) * 100));
            const color =
              seg.kind === 'intro'
                ? 'rgba(56, 189, 248, 0.72)'
                : seg.kind === 'recap'
                  ? 'rgba(251, 191, 36, 0.72)'
                  : 'rgba(167, 139, 250, 0.72)';
            return (
              <div
                key={`${seg.kind}-${seg.startSec}`}
                title={seg.label}
                className="absolute inset-y-0 rounded-full pointer-events-none"
                style={{ left: `${leftPct}%`, width: `${widthPct}%`, backgroundColor: color }}
              />
            );
          })}

          {hoverState && safeDuration > 0 && (
            <div
              className="absolute inset-y-0 left-0 rounded-full bg-white/25 pointer-events-none"
              style={{ width: `${hoverState.ratio * 100}%` }}
            />
          )}

          {loopStartPct !== null && loopEndPct !== null && loopEndPct > loopStartPct && (
            <div
              className="absolute inset-y-0 bg-emerald-400/60 rounded-full pointer-events-none"
              style={{ left: `${loopStartPct}%`, width: `${loopEndPct - loopStartPct}%` }}
            />
          )}

          <div
            className="absolute inset-y-0 left-0 rounded-full"
            style={{ width: `${progressRatio * 100}%`, backgroundColor: accent.hex }}
          />

          <div
            className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full bg-white border-2 transition-transform duration-150 ${
              dragTime !== null || hoverState ? 'scale-100' : 'scale-0 sm:group-hover/seek:scale-100'
            }`}
            style={{
              left: `${progressRatio * 100}%`,
              borderColor: accent.hex,
              boxShadow: `0 0 14px ${accent.glow}`
            }}
          />
        </div>
      </div>

      <button
        type="button"
        onClick={() => setShowRemaining(prev => !prev)}
        title={showRemaining ? 'Click to show total duration' : 'Click to show remaining time'}
        aria-label={showRemaining ? 'Show total duration' : 'Show remaining time'}
        className="text-xs sm:text-[13px] font-medium text-zinc-300 hover:text-white tabular-nums shrink-0 min-w-[54px] min-h-[36px] flex items-center justify-end cursor-pointer transition-colors"
      >
        {showRemaining && safeDuration > 0
          ? formatPlayerTime(displayedTime, {
              remaining: true,
              duration: safeDuration,
              playbackSpeed: playbackRate
            })
          : safeDuration > 0
            ? formatPlayerTime(safeDuration)
            : '--:--'}
      </button>
    </div>
  );
};
