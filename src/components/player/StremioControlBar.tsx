import React, { useState } from 'react';
import {
  Play,
  Pause,
  SkipForward,
  RotateCcw,
  RotateCw,
  Volume2,
  Volume1,
  VolumeX,
  Subtitles,
  AudioLines,
  Gauge,
  Activity,
  Maximize,
  Minimize,
  PictureInPicture2,
  MoreHorizontal,
  Layers,
  Scan,
  Lock,
  Crosshair
} from 'lucide-react';
import { StremioSeekBar } from './StremioSeekBar.js';
import { ActiveStremioMenu } from './StremioMenus.js';
import { StremioVideoScale, getVideoScaleLabel } from '../../utils/stremioPlayerLogic.js';
import {
  NuvioAccentTheme,
  NUVIO_ACCENT_THEMES,
  SkipSegment
} from '../../utils/nuvioPlayerSettings.js';

export interface StremioControlBarProps {
  visible: boolean;
  isPlaying: boolean;
  onTogglePlay: () => void;
  skipStepSeconds?: number;
  onSkipBackward?: () => void;
  onSkipForward?: () => void;
  hasNextEpisode: boolean;
  onNextEpisode?: () => void;
  volume: number;
  isMuted: boolean;
  onToggleMute: () => void;
  onVolumeChange: (volume: number) => void;
  currentTime: number;
  duration: number;
  bufferedEnd: number;
  playbackRate: number;
  loopA?: number | null;
  loopB?: number | null;
  skipSegments?: SkipSegment[];
  accent?: NuvioAccentTheme;
  onSeek: (targetSeconds: number) => void;
  onSeekStart?: () => void;
  onSeekEnd?: () => void;
  activeMenu: ActiveStremioMenu;
  onToggleMenu: (menu: Exclude<ActiveStremioMenu, null>) => void;
  hasActiveSubtitles: boolean;
  subtitlesCount: number;
  videoScale: StremioVideoScale;
  onCycleVideoScale: () => void;
  canPiP: boolean;
  onTogglePiP: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  hasDrawerContent: boolean;
  isDrawerOpen: boolean;
  onToggleDrawer: () => void;
  onLockScreen?: () => void;
  onOpenManualSubtitleSync?: () => void;
}

export const StremioControlBar: React.FC<StremioControlBarProps> = React.memo(({
  visible,
  isPlaying,
  onTogglePlay,
  skipStepSeconds = 10,
  onSkipBackward,
  onSkipForward,
  hasNextEpisode,
  onNextEpisode,
  volume,
  isMuted,
  onToggleMute,
  onVolumeChange,
  currentTime,
  duration,
  bufferedEnd,
  playbackRate,
  loopA,
  loopB,
  skipSegments = [],
  accent = NUVIO_ACCENT_THEMES.white,
  onSeek,
  onSeekStart,
  onSeekEnd,
  activeMenu,
  onToggleMenu,
  hasActiveSubtitles,
  subtitlesCount,
  videoScale,
  onCycleVideoScale,
  canPiP,
  onTogglePiP,
  isFullscreen,
  onToggleFullscreen,
  hasDrawerContent,
  isDrawerOpen,
  onToggleDrawer,
  onLockScreen,
  onOpenManualSubtitleSync
}) => {
  const [showVolumeSlider, setShowVolumeSlider] = useState(false);

  const VolumeIcon = isMuted || volume === 0 ? VolumeX : volume < 50 ? Volume1 : Volume2;

  const iconBtnClass = (active = false) =>
    `min-w-[40px] min-h-[40px] sm:min-w-[42px] sm:min-h-[42px] px-2 rounded-xl flex items-center justify-center transition-colors cursor-pointer shrink-0 border ${
      active
        ? ''
        : 'border-transparent text-zinc-200 hover:text-white hover:bg-white/10'
    }`;

  const activeStyle = (active: boolean): React.CSSProperties | undefined =>
    active
      ? {
          backgroundColor: accent.softBg,
          color: accent.hex,
          borderColor: accent.border
        }
      : undefined;

  return (
    <div
      onClick={e => e.stopPropagation()}
      onDoubleClick={e => e.stopPropagation()}
      className={`absolute bottom-0 inset-x-0 z-30 px-3 sm:px-6 pt-12 pb-3 sm:pb-4 bg-gradient-to-t from-black/95 via-black/72 to-transparent transition-all duration-200 ${
        visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2 pointer-events-none'
      }`}
      style={{ paddingBottom: 'max(14px, env(safe-area-inset-bottom, 14px))' }}
    >
      <div className="max-w-7xl mx-auto flex flex-col gap-2">
        <StremioSeekBar
          variant="legacy"
          currentTime={currentTime}
          duration={duration}
          bufferedEnd={bufferedEnd}
          playbackRate={playbackRate}
          loopA={loopA}
          loopB={loopB}
          skipSegments={skipSegments}
          accent={accent}
          onSeek={onSeek}
          onSeekStart={onSeekStart}
          onSeekEnd={onSeekEnd}
        />

        <div className="flex items-center justify-between gap-2">
          {/* Left Group: Play/Pause, -10s/+10s, Next Episode, Volume */}
          <div className="flex items-center gap-0.5 sm:gap-1.5 min-w-0">
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
              className="min-w-[44px] min-h-[42px] rounded-xl text-white hover:bg-white/12 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              {isPlaying ? (
                <Pause className="w-5 h-5 fill-current" />
              ) : (
                <Play className="w-5 h-5 fill-current ml-0.5" />
              )}
            </button>

            {onSkipBackward && (
              <button
                type="button"
                onClick={onSkipBackward}
                aria-label={`Rewind ${skipStepSeconds} seconds`}
                title={`Rewind ${skipStepSeconds}s (←)`}
                className={`hidden sm:flex ${iconBtnClass(false)} gap-0.5`}
              >
                <RotateCcw className="w-4 h-4" />
                <span className="text-[10px] font-mono tabular-nums">{skipStepSeconds}</span>
              </button>
            )}

            {onSkipForward && (
              <button
                type="button"
                onClick={onSkipForward}
                aria-label={`Forward ${skipStepSeconds} seconds`}
                title={`Forward ${skipStepSeconds}s (→)`}
                className={`hidden sm:flex ${iconBtnClass(false)} gap-0.5`}
              >
                <RotateCw className="w-4 h-4" />
                <span className="text-[10px] font-mono tabular-nums">{skipStepSeconds}</span>
              </button>
            )}

            {hasNextEpisode && onNextEpisode && (
              <button
                type="button"
                onClick={onNextEpisode}
                aria-label="Next episode"
                title="Next episode"
                className={iconBtnClass(false)}
              >
                <SkipForward className="w-4 h-4 fill-current" />
              </button>
            )}

            <div
              className="flex items-center gap-1.5"
              onMouseEnter={() => setShowVolumeSlider(true)}
              onMouseLeave={() => setShowVolumeSlider(false)}
            >
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={isMuted ? 'Unmute' : 'Mute'}
                title={isMuted ? 'Unmute (M)' : 'Mute (M)'}
                className={iconBtnClass(false)}
              >
                <VolumeIcon className="w-5 h-5" />
              </button>

              <div
                className={`hidden sm:flex items-center overflow-hidden transition-all duration-200 ${
                  showVolumeSlider ? 'w-24 opacity-100 pr-2' : 'w-16 opacity-80 pr-1'
                }`}
              >
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={isMuted ? 0 : volume}
                  aria-label="Volume"
                  onChange={e => onVolumeChange(Number(e.target.value))}
                  style={{ accentColor: accent.hex }}
                  className="w-full h-1 cursor-pointer"
                />
              </div>
            </div>
          </div>

          {/* Right Group: Stats, Speed, Subtitles, Audio, Scale, Sources, Lock, PiP, Settings, Fullscreen */}
          <div className="flex items-center gap-0.5 sm:gap-1">
            <button
              type="button"
              onClick={() => onToggleMenu('statistics')}
              aria-label="Stream info and quality"
              title="Stream info & quality"
              style={activeStyle(activeMenu === 'statistics')}
              className={`hidden md:flex ${iconBtnClass(activeMenu === 'statistics')}`}
            >
              <Activity className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => onToggleMenu('speed')}
              aria-label="Playback speed"
              title="Playback speed (R)"
              style={activeStyle(activeMenu === 'speed')}
              className={`${iconBtnClass(activeMenu === 'speed')} gap-1`}
            >
              <Gauge className="w-4 h-4" />
              {Math.abs(playbackRate - 1) > 0.01 && (
                <span className="text-[11px] font-mono tabular-nums font-bold">
                  {playbackRate}x
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => onToggleMenu('subtitles')}
              aria-label="Subtitles"
              title="Subtitles (S)"
              style={activeStyle(activeMenu === 'subtitles' || hasActiveSubtitles)}
              className={`${iconBtnClass(activeMenu === 'subtitles' || hasActiveSubtitles)} gap-1`}
            >
              <Subtitles className="w-4 h-4" />
              <span className="hidden md:inline text-[11px] font-medium whitespace-nowrap">
                {hasActiveSubtitles ? 'CC' : subtitlesCount > 0 ? 'Subs' : 'CC'}
              </span>
            </button>

            {onOpenManualSubtitleSync && (
              <button
                type="button"
                data-testid="controlbar-subtitle-sync-btn"
                onClick={onOpenManualSubtitleSync}
                aria-label="Manual subtitle sync"
                title="Manual subtitle sync"
                style={activeStyle(activeMenu === 'subtitleSync')}
                className={`${iconBtnClass(activeMenu === 'subtitleSync')} gap-1`}
              >
                <Crosshair className="w-4 h-4" />
                <span className="hidden lg:inline text-[11px] font-medium whitespace-nowrap">Sync</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onToggleMenu('audio')}
              aria-label="Audio tracks"
              title="Audio tracks (A)"
              style={activeStyle(activeMenu === 'audio')}
              className={iconBtnClass(activeMenu === 'audio')}
            >
              <AudioLines className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onCycleVideoScale}
              aria-label={`Video scale: ${getVideoScaleLabel(videoScale)}`}
              title={`Video scale: ${getVideoScaleLabel(videoScale)} (V)`}
              style={activeStyle(videoScale !== 'contain')}
              className={`hidden md:flex ${iconBtnClass(videoScale !== 'contain')}`}
            >
              <Scan className="w-4 h-4" />
            </button>

            {hasDrawerContent && (
              <button
                type="button"
                onClick={onToggleDrawer}
                aria-label="Sources and episodes"
                title="Sources & episodes (D)"
                style={activeStyle(isDrawerOpen)}
                className={`${iconBtnClass(isDrawerOpen)} gap-1.5`}
              >
                <Layers className="w-4 h-4" />
                <span className="hidden lg:inline text-xs font-medium whitespace-nowrap">Sources</span>
              </button>
            )}

            {onLockScreen && (
              <button
                type="button"
                onClick={onLockScreen}
                aria-label="Lock player controls"
                title="Lock controls"
                className={`hidden sm:flex ${iconBtnClass(false)}`}
              >
                <Lock className="w-4 h-4" />
              </button>
            )}

            {canPiP && (
              <button
                type="button"
                onClick={onTogglePiP}
                aria-label="Picture in picture"
                title="Picture-in-Picture"
                className={`hidden sm:flex ${iconBtnClass(false)}`}
              >
                <PictureInPicture2 className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={() => onToggleMenu('options')}
              aria-label="Player settings and external players"
              title="Settings & external players"
              style={activeStyle(activeMenu === 'options')}
              className={iconBtnClass(activeMenu === 'options')}
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onToggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              title={isFullscreen ? 'Exit fullscreen (F)' : 'Enter fullscreen (F)'}
              style={activeStyle(isFullscreen)}
              className={iconBtnClass(isFullscreen)}
            >
              {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});

StremioControlBar.displayName = 'StremioControlBar';
