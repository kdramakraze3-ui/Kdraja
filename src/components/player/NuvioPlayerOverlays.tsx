import React, { useState, useEffect, useRef } from 'react';
import {
  Lock,
  Play,
  FastForward,
  X,
  ArrowLeft,
  ChevronRight,
  RotateCcw,
  Sun,
  Volume2,
  VolumeX,
  AlertCircle,
  ExternalLink,
  Smartphone,
  Shield,
  RefreshCw,
  Info
} from 'lucide-react';
import { EpisodeInfo } from '../../types/index.js';
import {
  NuvioAccentTheme,
  NUVIO_ACCENT_THEMES,
  SkipSegment
} from '../../utils/nuvioPlayerSettings.js';
import { formatPlayerTime } from '../../utils/stremioPlayerLogic.js';
import { MediaImage } from '../common/MediaImage.js';

// ============================================================================
// 1. Opening Overlay (NuvioMobile OpeningOverlay.kt)
// ============================================================================
export interface NuvioOpeningOverlayProps {
  visible: boolean;
  mediaTitle: string;
  logoUrl?: string;
  backdropUrl?: string;
  statusMessage?: string;
  torrentProgressPct?: number | null;
  accent: NuvioAccentTheme;
  onBack?: () => void;
}

export const NuvioOpeningOverlay: React.FC<NuvioOpeningOverlayProps> = React.memo(({
  visible,
  mediaTitle,
  logoUrl,
  backdropUrl,
  statusMessage = 'Loading stream...',
  torrentProgressPct = null,
  accent,
  onBack
}) => {
  const [logoError, setLogoError] = useState(false);

  useEffect(() => {
    setLogoError(false);
  }, [logoUrl]);

  if (!visible) return null;

  const clampedTorrentPct =
    typeof torrentProgressPct === 'number' && Number.isFinite(torrentProgressPct)
      ? Math.max(0, Math.min(100, torrentProgressPct))
      : null;

  return (
    <div
      onClick={e => e.stopPropagation()}
      onDoubleClick={e => e.stopPropagation()}
      className="absolute inset-0 z-[22] flex items-center justify-center overflow-hidden bg-black transition-opacity duration-500"
    >
      {/* Fullscreen backdrop artwork */}
      {backdropUrl && (
        <img
          src={backdropUrl}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover scale-105 opacity-70"
        />
      )}

      {/* 4-stop vertical scrim matching OpeningOverlay.kt */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(180deg, rgba(0,0,0,0.30) 0%, rgba(0,0,0,0.60) 40%, rgba(0,0,0,0.80) 75%, rgba(0,0,0,0.92) 100%)'
        }}
      />

      {/* Top-right 44px translucent Back button */}
      {onBack && (
        <button
          type="button"
          onClick={e => {
            e.stopPropagation();
            onBack();
          }}
          aria-label="Go back"
          className="absolute top-4 right-5 z-10 w-11 h-11 rounded-full bg-black/35 hover:bg-black/55 border border-white/15 text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
      )}

      {/* Center pulsed logo / title + crossfaded status */}
      <div className="relative z-10 flex flex-col items-center justify-center px-8 text-center max-w-md w-full">
        {logoUrl && !logoError ? (
          <div className="relative inline-flex items-center justify-center animate-pulse">
            <img
              src={logoUrl}
              alt={mediaTitle}
              referrerPolicy="no-referrer"
              onError={() => setLogoError(true)}
              className={`max-h-20 sm:max-h-28 max-w-[260px] sm:max-w-[320px] w-auto object-contain drop-shadow-[0_10px_28px_rgba(0,0,0,0.85)] ${
                clampedTorrentPct !== null ? 'opacity-30' : 'opacity-100'
              }`}
            />
            {clampedTorrentPct !== null && (
              <div
                className="absolute inset-0 overflow-hidden transition-[clip-path] duration-300"
                style={{
                  clipPath: `inset(0 ${Math.max(0, 100 - clampedTorrentPct)}% 0 0)`
                }}
              >
                <img
                  src={logoUrl}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  className="max-h-20 sm:max-h-28 max-w-[260px] sm:max-w-[320px] w-auto object-contain"
                />
              </div>
            )}
          </div>
        ) : (
          <h2 className="text-2xl sm:text-4xl font-bold font-display text-white tracking-tight [text-wrap:balance] animate-pulse drop-shadow-[0_6px_20px_rgba(0,0,0,0.85)]">
            {mediaTitle}
          </h2>
        )}

        <div className="mt-4 flex items-center gap-2 text-xs sm:text-sm font-medium text-white/85 tracking-wide">
          <span
            className="w-2 h-2 rounded-full animate-pulse shrink-0"
            style={{ backgroundColor: accent.hex }}
          />
          <span>{statusMessage}</span>
        </div>
      </div>
    </div>
  );
});

NuvioOpeningOverlay.displayName = 'NuvioOpeningOverlay';

// ============================================================================
// 2. Pause Metadata Overlay (NuvioMobile PauseMetadataOverlay.kt)
// ============================================================================
export interface NuvioPauseOverlayProps {
  visible: boolean;
  mediaTitle: string;
  logoUrl?: string;
  episodeCode?: string;
  episodeTitle?: string;
  year?: number;
  quality?: string;
  overview?: string;
  currentTime: number;
  duration: number;
  accent: NuvioAccentTheme;
  onResume: () => void;
}

export const NuvioPauseOverlay: React.FC<NuvioPauseOverlayProps> = React.memo(({
  visible,
  mediaTitle,
  logoUrl,
  episodeCode,
  episodeTitle,
  year,
  quality,
  overview,
  currentTime,
  duration,
  accent,
  onResume
}) => {
  const [logoError, setLogoError] = useState(false);

  useEffect(() => {
    setLogoError(false);
  }, [logoUrl]);

  const progressPct =
    duration > 0 ? Math.max(0, Math.min(100, (currentTime / duration) * 100)) : 0;

  return (
    <div
      onClick={e => {
        e.stopPropagation();
        onResume();
      }}
      onDoubleClick={e => e.stopPropagation()}
      className={`absolute inset-0 z-[18] flex flex-col justify-end px-6 sm:px-10 lg:px-14 pb-24 sm:pb-28 pt-16 transition-all duration-500 cursor-pointer ${
        visible
          ? 'opacity-100 pointer-events-auto'
          : 'opacity-0 pointer-events-none'
      }`}
    >
      {/* Left-to-right gradient scrim matching PauseMetadataOverlay.kt */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.52) 48%, rgba(0,0,0,0.12) 100%)'
        }}
      />
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/25 pointer-events-none" />

      <div
        className={`relative max-w-xl space-y-2 transition-transform duration-500 ${
          visible ? 'translate-y-0' : 'translate-y-3'
        }`}
      >
        <p className="text-xs font-medium tracking-wide text-white/60">
          You're Watching
        </p>

        {logoUrl && !logoError ? (
          <img
            src={logoUrl}
            alt={mediaTitle}
            referrerPolicy="no-referrer"
            onError={() => setLogoError(true)}
            className="max-h-14 sm:max-h-20 max-w-[240px] sm:max-w-[300px] w-auto object-contain object-left drop-shadow-[0_8px_24px_rgba(0,0,0,0.85)]"
          />
        ) : (
          <h2 className="text-2xl sm:text-4xl font-bold font-display text-white tracking-tight leading-[1.08] [text-wrap:balance]">
            {mediaTitle}
          </h2>
        )}

        {(episodeCode || episodeTitle || year || quality) && (
          <div className="flex items-center flex-wrap gap-2 text-xs sm:text-sm">
            {episodeCode && (
              <span className="font-semibold text-white/85 tabular-nums">{episodeCode}</span>
            )}
            {episodeTitle && (
              <>
                {episodeCode && <span className="text-white/40">•</span>}
                <span className="font-semibold text-white">{episodeTitle}</span>
              </>
            )}
            {year && (
              <>
                <span className="text-white/40">•</span>
                <span className="text-white/75 tabular-nums">{year}</span>
              </>
            )}
            {quality && (
              <>
                <span className="text-white/40">•</span>
                <span style={{ color: accent.hex }} className="font-mono font-semibold text-xs">
                  {quality}
                </span>
              </>
            )}
          </div>
        )}

        {overview && (
          <p className="text-xs sm:text-[14px] text-white/70 leading-relaxed line-clamp-3 max-w-[58ch]">
            {overview}
          </p>
        )}

        {duration > 0 && (
          <div className="pt-2 max-w-xs space-y-1">
            <div className="w-full h-1 rounded-full bg-white/25 overflow-hidden">
              <div
                className="h-full rounded-full"
                style={{ width: `${progressPct}%`, backgroundColor: accent.hex }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-white/60">
              <span>{formatPlayerTime(currentTime)}</span>
              <span>Tap anywhere to resume</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
});

NuvioPauseOverlay.displayName = 'NuvioPauseOverlay';

// ============================================================================
// 3. Locked Player Overlay (NuvioMobile LockedPlayerOverlay.kt)
// ============================================================================
export interface NuvioScreenLockOverlayProps {
  visible: boolean;
  currentTime?: number;
  duration?: number;
  accent: NuvioAccentTheme;
  onUnlock: () => void;
}

export const NuvioScreenLockOverlay: React.FC<NuvioScreenLockOverlayProps> = React.memo(({
  visible,
  currentTime = 0,
  duration = 0,
  accent,
  onUnlock
}) => {
  const ratio = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;

  return (
    <div
      className={`absolute inset-0 z-40 pointer-events-none transition-opacity duration-200 flex flex-col justify-between ${
        visible ? 'opacity-100' : 'opacity-0'
      }`}
    >
      {/* Top spacer */}
      <div />

      {/* Center 78px lock circle + "Tap to unlock" */}
      <div className="flex flex-col items-center justify-center gap-2.5">
        <button
          type="button"
          onClick={e => {
            e.stopPropagation();
            onUnlock();
          }}
          onDoubleClick={e => e.stopPropagation()}
          aria-label="Tap to unlock player controls"
          className={`w-[78px] h-[78px] rounded-full bg-black/55 hover:bg-black/75 border border-white/20 text-white flex items-center justify-center shadow-2xl transition-transform active:scale-95 ${
            visible ? 'pointer-events-auto cursor-pointer' : 'pointer-events-none'
          }`}
        >
          <Lock className="w-[34px] h-[34px]" style={{ color: accent.hex }} />
        </button>
        <span className="text-xs font-medium text-white/85 drop-shadow">
          Tap to unlock
        </span>
      </div>

      {/* Bottom 220px dark scrim + read-only thumbless timeline */}
      <div
        className="w-full h-[220px] flex flex-col justify-end px-5 pb-4"
        style={{
          background: 'linear-gradient(180deg, transparent 0%, rgba(0,0,0,0.72) 100%)'
        }}
      >
        {duration > 0 && (
          <div className="space-y-1.5">
            <div className="w-full h-1.5 rounded-full bg-white/30 overflow-hidden">
              <div
                className="h-full rounded-full transition-[width] duration-200"
                style={{
                  width: `${ratio * 100}%`,
                  backgroundColor: accent.hex
                }}
              />
            </div>
            <div className="flex items-center justify-end text-xs font-medium text-white/80 tabular-nums">
              {formatPlayerTime(currentTime)} / {formatPlayerTime(duration)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
});

NuvioScreenLockOverlay.displayName = 'NuvioScreenLockOverlay';

// ============================================================================
// 4. Touch Gesture Overlay (NuvioMobile PlayerGestureOverlay.kt)
// ============================================================================
export interface NuvioGestureOverlayProps {
  useLegacyLayout: boolean;
  activeGesture: 'brightness' | 'volume' | 'seek' | 'speed' | null;
  brightnessPercent: number;
  volumePercent: number;
  isMuted: boolean;
  seekPreviewTime: number | null;
  seekDeltaSec: number;
  accent: NuvioAccentTheme;
}

export const NuvioGestureOverlay: React.FC<NuvioGestureOverlayProps> = React.memo(({
  useLegacyLayout,
  activeGesture,
  brightnessPercent,
  volumePercent,
  isMuted,
  seekPreviewTime,
  seekDeltaSec,
  accent
}) => {
  if (!activeGesture) return null;

  if (!useLegacyLayout) {
    // Modern NuvioMobile phone gestures: minimal side vertical bars + top-center seek / 2x speed
    return (
      <div className="absolute inset-0 z-[28] pointer-events-none select-none">
        {activeGesture === 'brightness' && (
          <div className="absolute left-5 sm:left-8 top-1/2 -translate-y-1/2 flex flex-col items-center gap-2">
            <span className="text-xs font-bold text-white tabular-nums [text-shadow:0_2px_6px_rgba(0,0,0,0.9)]">
              {Math.round(brightnessPercent)}%
            </span>
            <div className="w-1.5 h-[104px] rounded-full bg-white/30 overflow-hidden flex flex-col justify-end shadow-lg">
              <div
                className="w-full rounded-full transition-[height] duration-75"
                style={{
                  height: `${Math.max(0, Math.min(100, brightnessPercent))}%`,
                  backgroundColor: accent.hex
                }}
              />
            </div>
            <Sun className="w-4 h-4 text-white/90 drop-shadow" />
          </div>
        )}

        {activeGesture === 'volume' && (
          <div className="absolute right-5 sm:right-8 top-1/2 -translate-y-1/2 flex flex-col items-center gap-2">
            <span className="text-xs font-bold text-white tabular-nums [text-shadow:0_2px_6px_rgba(0,0,0,0.9)]">
              {isMuted ? 0 : Math.round(volumePercent)}%
            </span>
            <div className="w-1.5 h-[104px] rounded-full bg-white/30 overflow-hidden flex flex-col justify-end shadow-lg">
              <div
                className="w-full rounded-full transition-[height] duration-75"
                style={{
                  height: `${isMuted ? 0 : Math.max(0, Math.min(100, volumePercent))}%`,
                  backgroundColor: accent.hex
                }}
              />
            </div>
            {isMuted || volumePercent === 0 ? (
              <VolumeX className="w-4 h-4 text-white/90 drop-shadow" />
            ) : (
              <Volume2 className="w-4 h-4 text-white/90 drop-shadow" />
            )}
          </div>
        )}

        {activeGesture === 'seek' && seekPreviewTime !== null && (
          <div className="absolute top-10 inset-x-0 flex justify-center">
            <div className="text-sm sm:text-base font-bold text-white tabular-nums [text-shadow:0_2px_10px_rgba(0,0,0,0.95)] flex items-center gap-2">
              <span>{formatPlayerTime(seekPreviewTime)}</span>
              <span style={{ color: accent.hex }}>
                ({seekDeltaSec >= 0 ? `+${Math.round(seekDeltaSec)}s` : `${Math.round(seekDeltaSec)}s`})
              </span>
            </div>
          </div>
        )}

        {activeGesture === 'speed' && (
          <div className="absolute top-10 inset-x-0 flex justify-center">
            <div className="text-sm sm:text-base font-bold text-white [text-shadow:0_2px_10px_rgba(0,0,0,0.95)] flex items-center gap-1.5">
              <span>2x</span>
              <FastForward className="w-4 h-4 fill-current" style={{ color: accent.hex }} />
            </div>
          </div>
        )}
      </div>
    );
  }

  // Legacy pill gesture indicators
  return (
    <div className="absolute inset-0 z-[28] flex items-center justify-center pointer-events-none select-none">
      {activeGesture === 'brightness' && (
        <div className="px-4 py-2.5 rounded-2xl bg-black/75 backdrop-blur-md border border-white/15 flex items-center gap-2.5 text-white shadow-2xl">
          <Sun className="w-4 h-4" style={{ color: accent.hex }} />
          <span className="text-xs font-mono font-bold tabular-nums">
            {Math.round(brightnessPercent)}%
          </span>
        </div>
      )}
      {activeGesture === 'volume' && (
        <div className="px-4 py-2.5 rounded-2xl bg-black/75 backdrop-blur-md border border-white/15 flex items-center gap-2.5 text-white shadow-2xl">
          {isMuted || volumePercent === 0 ? (
            <VolumeX className="w-4 h-4 text-zinc-400" />
          ) : (
            <Volume2 className="w-4 h-4" style={{ color: accent.hex }} />
          )}
          <span className="text-xs font-mono font-bold tabular-nums">
            {isMuted ? '0%' : `${Math.round(volumePercent)}%`}
          </span>
        </div>
      )}
      {activeGesture === 'seek' && seekPreviewTime !== null && (
        <div className="px-4 py-2.5 rounded-2xl bg-black/75 backdrop-blur-md border border-white/15 flex items-center gap-2 text-white shadow-2xl">
          <span className="text-xs font-mono font-bold tabular-nums">
            {formatPlayerTime(seekPreviewTime)}
          </span>
          <span className="text-xs font-mono" style={{ color: accent.hex }}>
            {seekDeltaSec >= 0 ? `+${Math.round(seekDeltaSec)}s` : `${Math.round(seekDeltaSec)}s`}
          </span>
        </div>
      )}
      {activeGesture === 'speed' && (
        <div className="px-4 py-2 rounded-2xl bg-black/75 backdrop-blur-md border border-white/15 flex items-center gap-1.5 text-white shadow-2xl">
          <span className="text-xs font-mono font-bold">2x</span>
          <FastForward className="w-4 h-4 fill-current" style={{ color: accent.hex }} />
        </div>
      )}
    </div>
  );
});

NuvioGestureOverlay.displayName = 'NuvioGestureOverlay';

// ============================================================================
// 5. Skip Intro Button (NuvioMobile skip/SkipIntroButton.kt)
// ============================================================================
export interface NuvioSkipSegmentButtonProps {
  segment: SkipSegment;
  currentTime: number;
  controlsVisible: boolean;
  autoSkipCountdown: number | null;
  accent: NuvioAccentTheme;
  onSkip: () => void;
  onCancelAutoSkip: () => void;
  onDismiss?: () => void;
}

export const NuvioSkipSegmentButton: React.FC<NuvioSkipSegmentButtonProps> = React.memo(({
  segment,
  currentTime,
  controlsVisible,
  autoSkipCountdown,
  accent,
  onSkip,
  onCancelAutoSkip,
  onDismiss
}) => {
  const skipLabel = `Skip ${segment.label}`;
  const swipeStartXRef = useRef<number | null>(null);
  const [dragOffsetX, setDragOffsetX] = useState(0);

  const segDuration = Math.max(0.1, segment.endSec - segment.startSec);
  const segProgress = Math.max(0, Math.min(1, (currentTime - segment.startSec) / segDuration));

  return (
    <div
      onClick={e => e.stopPropagation()}
      onDoubleClick={e => e.stopPropagation()}
      onPointerDown={e => {
        swipeStartXRef.current = e.clientX;
      }}
      onPointerMove={e => {
        if (swipeStartXRef.current !== null) {
          setDragOffsetX(e.clientX - swipeStartXRef.current);
        }
      }}
      onPointerUp={e => {
        if (swipeStartXRef.current !== null) {
          const delta = e.clientX - swipeStartXRef.current;
          swipeStartXRef.current = null;
          setDragOffsetX(0);
          if (Math.abs(delta) > 60) {
            onDismiss?.();
          }
        }
      }}
      onPointerCancel={() => {
        swipeStartXRef.current = null;
        setDragOffsetX(0);
      }}
      style={{
        transform: dragOffsetX !== 0 ? `translateX(${dragOffsetX}px)` : undefined
      }}
      className={`absolute left-5 z-30 flex items-center gap-1.5 transition-all duration-200 ${
        controlsVisible ? 'bottom-32 sm:bottom-36' : 'bottom-6 sm:bottom-8'
      }`}
    >
      <button
        type="button"
        onClick={onSkip}
        style={
          controlsVisible
            ? {
                backgroundColor: 'rgba(30, 30, 30, 0.88)',
                color: '#ffffff',
                borderColor: 'rgba(255,255,255,0.16)'
              }
            : {
                backgroundColor: accent.hex,
                color: accent.contrastText,
                borderColor: 'transparent'
              }
        }
        className="relative overflow-hidden min-h-[42px] px-4 rounded-2xl border backdrop-blur-md text-xs sm:text-sm font-semibold flex items-center gap-2 shadow-2xl transition-transform active:scale-95 cursor-pointer whitespace-nowrap"
      >
        <FastForward className="w-4 h-4 shrink-0" />
        <span>
          {autoSkipCountdown !== null
            ? `${skipLabel} in ${autoSkipCountdown}s`
            : skipLabel}
        </span>

        {/* 3px progress track along bottom of SkipIntroButton */}
        <span className="absolute bottom-0 inset-x-0 h-[3px] bg-black/25">
          <span
            className="block h-full transition-[width] duration-150"
            style={{
              width: `${segProgress * 100}%`,
              backgroundColor: controlsVisible ? accent.hex : accent.contrastText
            }}
          />
        </span>
      </button>

      {autoSkipCountdown !== null && (
        <button
          type="button"
          onClick={onCancelAutoSkip}
          aria-label="Cancel auto-skip"
          className="w-10 h-[42px] rounded-2xl bg-[#1e1e1e]/88 hover:bg-black border border-white/15 text-zinc-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
});

NuvioSkipSegmentButton.displayName = 'NuvioSkipSegmentButton';

// ============================================================================
// 6. Undo Skip Button (NuvioMobile)
// ============================================================================
export interface NuvioUndoSkipButtonProps {
  controlsVisible: boolean;
  accent: NuvioAccentTheme;
  onUndo: () => void;
}

export const NuvioUndoSkipButton: React.FC<NuvioUndoSkipButtonProps> = React.memo(({
  controlsVisible,
  accent,
  onUndo
}) => {
  return (
    <div
      onClick={e => e.stopPropagation()}
      onDoubleClick={e => e.stopPropagation()}
      className={`absolute left-5 z-30 transition-all duration-200 ${
        controlsVisible ? 'bottom-32 sm:bottom-36' : 'bottom-6 sm:bottom-8'
      }`}
    >
      <button
        type="button"
        onClick={onUndo}
        style={{
          backgroundColor: 'rgba(30, 30, 30, 0.88)',
          borderColor: 'rgba(255,255,255,0.16)'
        }}
        className="min-h-[42px] px-4 rounded-2xl backdrop-blur-md border text-white hover:bg-black/90 text-xs sm:text-sm font-semibold flex items-center gap-2 shadow-2xl transition-transform active:scale-95 cursor-pointer whitespace-nowrap"
      >
        <RotateCcw className="w-3.5 h-3.5" style={{ color: accent.hex }} />
        <span>Undo skip</span>
      </button>
    </div>
  );
});

NuvioUndoSkipButton.displayName = 'NuvioUndoSkipButton';

// ============================================================================
// 7. Next Episode Card (NuvioMobile skip/NextEpisodeCard.kt)
// ============================================================================
export interface NuvioNextEpisodeCardProps {
  nextEpisode: EpisodeInfo;
  countdownSeconds: number | null;
  controlsVisible: boolean;
  accent: NuvioAccentTheme;
  onPlayNext: () => void;
  onDismiss: () => void;
}

export const NuvioNextEpisodeCard: React.FC<NuvioNextEpisodeCardProps> = React.memo(({
  nextEpisode,
  countdownSeconds,
  controlsVisible,
  accent,
  onPlayNext,
  onDismiss
}) => {
  const swipeStartXRef = useRef<number | null>(null);
  const [dragOffsetX, setDragOffsetX] = useState(0);

  return (
    <div
      onClick={e => e.stopPropagation()}
      onDoubleClick={e => e.stopPropagation()}
      onPointerDown={e => {
        swipeStartXRef.current = e.clientX;
      }}
      onPointerMove={e => {
        if (swipeStartXRef.current !== null) {
          const delta = e.clientX - swipeStartXRef.current;
          if (delta > 0) setDragOffsetX(delta);
        }
      }}
      onPointerUp={e => {
        if (swipeStartXRef.current !== null) {
          const delta = e.clientX - swipeStartXRef.current;
          swipeStartXRef.current = null;
          setDragOffsetX(0);
          if (delta > 60) {
            onDismiss();
          }
        }
      }}
      onPointerCancel={() => {
        swipeStartXRef.current = null;
        setDragOffsetX(0);
      }}
      style={{
        transform: dragOffsetX > 0 ? `translateX(${dragOffsetX}px)` : undefined
      }}
      className={`absolute right-5 z-30 w-[min(90vw,330px)] rounded-2xl bg-[#141418]/92 backdrop-blur-xl border border-white/15 p-3 shadow-2xl transition-all duration-200 ${
        controlsVisible ? 'bottom-32 sm:bottom-36' : 'bottom-6 sm:bottom-8'
      }`}
    >
      <div className="flex items-center gap-3">
        <div className="w-[78px] h-[44px] rounded-lg overflow-hidden bg-black shrink-0 border border-white/10">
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
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-white/60 tabular-nums">
              {countdownSeconds !== null && countdownSeconds > 0
                ? `Next Episode · ${countdownSeconds}s`
                : 'Next Episode'}
            </span>
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss next episode card"
              className="p-0.5 rounded-md text-white/50 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-xs font-semibold text-white truncate mt-0.5">
            S{nextEpisode.seasonNumber}E{nextEpisode.episodeNumber} ·{' '}
            {nextEpisode.title || `Episode ${nextEpisode.episodeNumber}`}
          </p>
        </div>

        <button
          type="button"
          onClick={onPlayNext}
          style={{ borderColor: accent.border }}
          className="min-h-[34px] px-3 rounded-xl border bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center gap-1 shrink-0 transition-colors cursor-pointer"
        >
          <Play className="w-3 h-3 fill-current" style={{ color: accent.hex }} />
          <span>Play</span>
          <ChevronRight className="w-3 h-3 opacity-70" />
        </button>
      </div>
    </div>
  );
});

NuvioNextEpisodeCard.displayName = 'NuvioNextEpisodeCard';

// ============================================================================
// 8. Parental Guide Overlay (NuvioMobile ParentalGuideOverlay.kt)
// ============================================================================
export interface NuvioParentalGuideOverlayProps {
  visible: boolean;
  items: string[];
  accent: NuvioAccentTheme;
}

export const NuvioParentalGuideOverlay: React.FC<NuvioParentalGuideOverlayProps> = React.memo(({
  visible,
  items,
  accent
}) => {
  if (!visible || items.length === 0) return null;

  return (
    <div className="absolute top-6 left-5 z-[24] flex items-stretch gap-2.5 pointer-events-none select-none animate-smooth-in">
      <div
        className="w-[3px] rounded-full shrink-0"
        style={{ backgroundColor: accent.hex }}
      />
      <div className="space-y-0.5 py-0.5">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-white/60">
          Parental Advisory
        </p>
        {items.slice(0, 4).map((line, i) => (
          <p
            key={`${line}-${i}`}
            className="text-xs font-medium text-white [text-shadow:0_1px_4px_rgba(0,0,0,0.9)]"
          >
            {line}
          </p>
        ))}
      </div>
    </div>
  );
});

NuvioParentalGuideOverlay.displayName = 'NuvioParentalGuideOverlay';

// ============================================================================
// 9. Stream Info Overlay (NuvioMobile StreamInfoOverlay.kt)
// ============================================================================
export interface NuvioStreamInfoOverlayProps {
  visible: boolean;
  onClose: () => void;
  sourceName?: string;
  addonName?: string;
  filename?: string;
  engineLabel: string;
  resolution?: string;
  videoCodec?: string;
  audioCodec?: string;
  audioTrackLabel?: string;
  subtitleLabel?: string;
  subtitleSource?: string;
  bufferedAheadSec: number;
  accent: NuvioAccentTheme;
}

export const NuvioStreamInfoOverlay: React.FC<NuvioStreamInfoOverlayProps> = React.memo(({
  visible,
  onClose,
  sourceName,
  addonName,
  filename,
  engineLabel,
  resolution,
  videoCodec,
  audioCodec,
  audioTrackLabel,
  subtitleLabel,
  subtitleSource,
  bufferedAheadSec,
  accent
}) => {
  if (!visible) return null;

  return (
    <div
      onClick={e => e.stopPropagation()}
      onDoubleClick={e => e.stopPropagation()}
      className="absolute bottom-32 left-5 z-35 w-[min(90vw,360px)] rounded-2xl bg-black/82 backdrop-blur-xl border border-white/15 p-4 text-white shadow-2xl space-y-2.5 animate-smooth-in"
    >
      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/10">
        <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-white/75 flex items-center gap-1.5">
          <Info className="w-3.5 h-3.5" style={{ color: accent.hex }} />
          <span>Stream Info</span>
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close stream info"
          className="p-1 rounded-lg text-white/60 hover:text-white hover:bg-white/10 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="space-y-2 text-xs">
        <div>
          <span className="text-[10px] font-mono uppercase tracking-wider text-white/50 block">
            SOURCE
          </span>
          <p className="font-semibold text-white truncate">
            {sourceName || 'Stream'}{addonName ? ` · ${addonName}` : ''}
          </p>
          {filename && (
            <p className="text-[11px] font-mono text-white/65 truncate">{filename}</p>
          )}
          <p className="text-[11px] font-mono truncate" style={{ color: accent.hex }}>
            {engineLabel} · Buffer {Math.max(0, bufferedAheadSec).toFixed(1)}s
          </p>
        </div>

        <div>
          <span className="text-[10px] font-mono uppercase tracking-wider text-white/50 block">
            VIDEO
          </span>
          <p className="font-mono text-white/90 truncate">
            {[resolution || 'Auto', videoCodec || 'Auto'].join(' · ')}
          </p>
        </div>

        <div>
          <span className="text-[10px] font-mono uppercase tracking-wider text-white/50 block">
            AUDIO
          </span>
          <p className="font-mono text-white/90 truncate">
            {[audioTrackLabel || 'Default', audioCodec].filter(Boolean).join(' · ')}
          </p>
        </div>

        <div>
          <span className="text-[10px] font-mono uppercase tracking-wider text-white/50 block">
            SUBTITLE
          </span>
          <p className="font-mono text-white/90 truncate">
            {subtitleLabel
              ? `${subtitleLabel}${subtitleSource ? ` (${subtitleSource})` : ''}`
              : 'Off'}
          </p>
        </div>
      </div>
    </div>
  );
});

NuvioStreamInfoOverlay.displayName = 'NuvioStreamInfoOverlay';

// ============================================================================
// 10. Error Modal (NuvioMobile ErrorModal.kt + Pineapple Real Recovery Actions)
// ============================================================================
export interface NuvioErrorModalProps {
  message: string;
  accent?: NuvioAccentTheme;
  canGoBack: boolean;
  onGoBack?: () => void;
  onDismiss: () => void;
  hasNextSource: boolean;
  onTryNextSource?: () => void;
  canTransmux: boolean;
  transmuxLabel: string;
  onTriggerTransmux?: () => void;
  canUseProxy: boolean;
  onUseProxy?: () => void;
  canUseExoPlayer: boolean;
  onOpenInExoPlayer?: () => void;
  externalStreamUrl?: string;
  onOpenInVlc?: () => void;
  pixeldrainFileId?: string;
  directTabUrl?: string;
  diagnosticText?: string;
}

export const NuvioErrorModal: React.FC<NuvioErrorModalProps> = ({
  message,
  accent = NUVIO_ACCENT_THEMES.white,
  canGoBack,
  onGoBack,
  onDismiss,
  hasNextSource,
  onTryNextSource,
  canTransmux,
  transmuxLabel,
  onTriggerTransmux,
  canUseProxy,
  onUseProxy,
  canUseExoPlayer,
  onOpenInExoPlayer,
  externalStreamUrl,
  onOpenInVlc,
  pixeldrainFileId,
  directTabUrl,
  diagnosticText
}) => {
  const [showDetails, setShowDetails] = useState(false);

  return (
    <div
      onClick={e => e.stopPropagation()}
      onDoubleClick={e => e.stopPropagation()}
      className="absolute inset-0 z-45 bg-black/90 backdrop-blur-sm flex items-center justify-center p-6"
    >
      <div className="w-full max-w-md flex flex-col items-center text-center space-y-4">
        <div className="w-12 h-12 rounded-full bg-white/10 border border-white/15 flex items-center justify-center">
          <AlertCircle className="w-6 h-6" style={{ color: accent.hex }} />
        </div>

        <h2 className="text-lg sm:text-xl font-bold text-white">Playback Error</h2>

        <p className="text-xs sm:text-sm text-white/80 leading-relaxed line-clamp-4">
          {message}
        </p>

        {/* Primary NuvioMobile Go Back CTA */}
        <div className="pt-1 flex flex-wrap items-center justify-center gap-2.5">
          {canGoBack && onGoBack ? (
            <button
              type="button"
              onClick={onGoBack}
              style={{ backgroundColor: accent.hex, color: accent.contrastText }}
              className="min-w-[180px] min-h-[44px] px-6 rounded-xl text-sm font-bold shadow-xl transition-transform hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
            >
              Go Back
            </button>
          ) : null}

          <button
            type="button"
            onClick={onDismiss}
            className="min-h-[44px] px-4 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold cursor-pointer"
          >
            Dismiss
          </button>
        </div>

        {/* Recovery Actions */}
        <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
          {hasNextSource && onTryNextSource && (
            <button
              type="button"
              onClick={onTryNextSource}
              className="px-3 min-h-[36px] rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white font-bold text-xs cursor-pointer"
            >
              Try Next Source
            </button>
          )}

          {canTransmux && onTriggerTransmux && (
            <button
              type="button"
              onClick={onTriggerTransmux}
              className="px-3 min-h-[36px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{transmuxLabel}</span>
            </button>
          )}

          {canUseProxy && onUseProxy && (
            <button
              type="button"
              onClick={onUseProxy}
              className="px-3 min-h-[36px] rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5" />
              <span>Try Secure Proxy</span>
            </button>
          )}

          {canUseExoPlayer && onOpenInExoPlayer && (
            <button
              type="button"
              onClick={onOpenInExoPlayer}
              className="px-3 min-h-[36px] rounded-xl bg-white/15 hover:bg-white/25 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>ExoPlayer</span>
            </button>
          )}

          {externalStreamUrl && onOpenInVlc && (
            <button
              type="button"
              onClick={onOpenInVlc}
              className="px-3 min-h-[36px] rounded-xl bg-orange-500 hover:bg-orange-400 text-black font-bold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open in VLC</span>
            </button>
          )}

          {pixeldrainFileId && (
            <a
              href={`https://pixeldrain.com/u/${pixeldrainFileId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 min-h-[36px] rounded-xl bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-500/40 text-cyan-200 font-semibold text-xs flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open on Pixeldrain</span>
            </a>
          )}

          {directTabUrl && !pixeldrainFileId && (
            <a
              href={directTabUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 min-h-[36px] rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-xs flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open Direct Tab</span>
            </a>
          )}

          {diagnosticText && (
            <button
              type="button"
              onClick={() => setShowDetails(prev => !prev)}
              className="px-3 min-h-[36px] rounded-xl bg-white/8 hover:bg-white/15 text-white/75 text-xs font-medium cursor-pointer"
            >
              {showDetails ? 'Hide details' : 'Show details'}
            </button>
          )}
        </div>

        {showDetails && diagnosticText && (
          <p className="w-full text-[11px] font-mono text-white/75 bg-white/5 border border-white/10 rounded-xl px-3 py-2 break-words">
            {diagnosticText}
          </p>
        )}
      </div>
    </div>
  );
};
