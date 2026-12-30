import React, { useState, useEffect } from 'react';
import { Lock, Play, FastForward, X } from 'lucide-react';
import { NuvioAccentTheme, SkipSegment } from '../../utils/nuvioPlayerSettings.js';
import { formatPlayerTime } from '../../utils/stremioPlayerLogic.js';

export interface NuvioPauseOverlayProps {
  visible: boolean;
  mediaTitle: string;
  logoUrl?: string;
  episodeCode?: string;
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
  const remainingSec = duration > 0 ? Math.max(0, duration - currentTime) : 0;
  const metaParts = [
    'Paused',
    episodeCode,
    year ? String(year) : null,
    quality
  ].filter(Boolean);

  return (
    <div
      onClick={e => {
        e.stopPropagation();
        onResume();
      }}
      onDoubleClick={e => e.stopPropagation()}
      className={`absolute inset-0 z-[18] flex flex-col justify-center px-6 sm:px-12 lg:px-16 pt-16 pb-24 sm:py-16 transition-all duration-500 ${
        visible
          ? 'opacity-100 pointer-events-auto'
          : 'opacity-0 pointer-events-none'
      }`}
    >
      <div className="absolute inset-0 bg-gradient-to-r from-black/88 via-black/58 to-black/15 pointer-events-none" />
      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/45 pointer-events-none" />

      <div
        className={`relative max-w-xl space-y-2.5 sm:space-y-4 transition-transform duration-500 ${
          visible ? 'translate-y-0' : 'translate-y-3'
        }`}
      >
        <div className="flex items-center flex-wrap gap-2 text-xs font-medium text-zinc-300 tracking-wide">
          {metaParts.map((part, idx) => (
            <React.Fragment key={`${part}-${idx}`}>
              {idx > 0 && <span className="text-zinc-500" aria-hidden="true">·</span>}
              <span
                className={idx === 0 ? 'font-semibold' : 'text-zinc-300 tabular-nums'}
                style={idx === 0 ? { color: accent.hex } : undefined}
              >
                {part}
              </span>
            </React.Fragment>
          ))}
        </div>

        {logoUrl && !logoError ? (
          <img
            src={logoUrl}
            alt={mediaTitle}
            referrerPolicy="no-referrer"
            onError={() => setLogoError(true)}
            className="max-h-14 sm:max-h-24 max-w-[260px] sm:max-w-[320px] w-auto object-contain object-left drop-shadow-[0_8px_24px_rgba(0,0,0,0.85)]"
          />
        ) : (
          <h2 className="text-2xl sm:text-5xl font-bold font-display text-white tracking-tight leading-[1.08] [text-wrap:balance] drop-shadow-[0_4px_20px_rgba(0,0,0,0.8)]">
            {mediaTitle}
          </h2>
        )}

        {overview && (
          <p className="text-xs sm:text-[15px] text-zinc-200/90 leading-relaxed line-clamp-2 sm:line-clamp-3 max-w-[60ch] drop-shadow">
            {overview}
          </p>
        )}

        {duration > 0 && (
          <div className="space-y-1.5 pt-1 max-w-sm">
            <div className="w-full h-1 rounded-full bg-white/20 overflow-hidden">
              <div
                className="h-full rounded-full transition-[width] duration-300"
                style={{ width: `${progressPct}%`, backgroundColor: accent.hex }}
              />
            </div>
            <div className="flex items-center justify-between text-xs font-mono tabular-nums text-zinc-300">
              <span>{formatPlayerTime(currentTime)} elapsed</span>
              <span>{formatPlayerTime(remainingSec)} remaining</span>
            </div>
          </div>
        )}

        <div className="pt-2">
          <button
            type="button"
            onClick={e => {
              e.stopPropagation();
              onResume();
            }}
            style={{
              backgroundColor: accent.hex,
              color: accent.contrastText
            }}
            className="inline-flex items-center gap-2 px-5 min-h-[44px] rounded-xl text-sm font-bold shadow-xl transition-transform hover:scale-[1.02] active:scale-[0.98] cursor-pointer whitespace-nowrap"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Resume Playback</span>
          </button>
        </div>
      </div>
    </div>
  );
});

NuvioPauseOverlay.displayName = 'NuvioPauseOverlay';

export interface NuvioSkipSegmentButtonProps {
  segment: SkipSegment;
  autoSkipCountdown: number | null;
  accent: NuvioAccentTheme;
  onSkip: () => void;
  onCancelAutoSkip: () => void;
}

export const NuvioSkipSegmentButton: React.FC<NuvioSkipSegmentButtonProps> = React.memo(({
  segment,
  autoSkipCountdown,
  accent,
  onSkip,
  onCancelAutoSkip
}) => {
  const skipLabel = `Skip ${segment.label}`;

  return (
    <div
      onClick={e => e.stopPropagation()}
      onDoubleClick={e => e.stopPropagation()}
      className="absolute bottom-24 sm:bottom-28 right-4 sm:right-6 z-30 flex items-center gap-1.5"
    >
      {autoSkipCountdown !== null && (
        <button
          type="button"
          onClick={onCancelAutoSkip}
          aria-label="Cancel auto-skip"
          className="min-w-[40px] min-h-[42px] px-2.5 rounded-xl bg-black/75 hover:bg-black/90 backdrop-blur-xl border border-white/15 text-zinc-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      )}
      <button
        type="button"
        onClick={onSkip}
        style={{
          backgroundColor: 'rgba(12, 13, 19, 0.88)',
          borderColor: accent.border
        }}
        className="min-h-[42px] px-4 rounded-xl backdrop-blur-xl border text-white hover:bg-white/15 text-xs sm:text-sm font-semibold flex items-center gap-2 shadow-2xl transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer whitespace-nowrap"
      >
        <FastForward className="w-4 h-4" style={{ color: accent.hex }} />
        <span>
          {autoSkipCountdown !== null
            ? `${skipLabel} in ${autoSkipCountdown}s`
            : skipLabel}
        </span>
      </button>
    </div>
  );
});

NuvioSkipSegmentButton.displayName = 'NuvioSkipSegmentButton';

export interface NuvioScreenLockOverlayProps {
  visible: boolean;
  accent: NuvioAccentTheme;
  onUnlock: () => void;
}

export const NuvioScreenLockOverlay: React.FC<NuvioScreenLockOverlayProps> = React.memo(({
  visible,
  accent,
  onUnlock
}) => {
  return (
    <div
      onClick={e => e.stopPropagation()}
      onDoubleClick={e => e.stopPropagation()}
      className={`absolute top-5 right-5 z-40 transition-all duration-200 ${
        visible ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-2 pointer-events-none'
      }`}
    >
      <button
        type="button"
        onClick={onUnlock}
        aria-label="Unlock player controls"
        style={{
          borderColor: accent.border
        }}
        className="min-h-[44px] px-4 rounded-xl bg-black/80 hover:bg-black/95 backdrop-blur-xl border text-white text-xs font-semibold flex items-center gap-2 shadow-2xl cursor-pointer whitespace-nowrap"
      >
        <Lock className="w-4 h-4" style={{ color: accent.hex }} />
        <span>Unlock</span>
      </button>
    </div>
  );
});

NuvioScreenLockOverlay.displayName = 'NuvioScreenLockOverlay';
