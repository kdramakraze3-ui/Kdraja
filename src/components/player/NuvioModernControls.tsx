import React, { useRef, useState, useEffect, useCallback } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  SkipForward,
  Subtitles,
  AudioLines,
  ListVideo,
  Layers,
  Tv,
  Gauge,
  Scan,
  ExternalLink,
  Info,
  Sliders,
  ChevronRight,
  ChevronLeft,
  Lock,
  ArrowLeft,
  Cpu,
  PictureInPicture2,
  Crosshair
} from 'lucide-react';
import { AddonStreamItem } from '../../types/index.js';
import { StremioSeekBar } from './StremioSeekBar.js';
import {
  NuvioAccentTheme,
  NUVIO_ACCENT_THEMES,
  NuvioLayoutMetrics,
  SkipSegment,
  getNuvioLayoutMetrics
} from '../../utils/nuvioPlayerSettings.js';
import {
  PlayerChapter,
  StremioVideoScale,
  buildNuvioStreamBadges,
  formatPlayerTime,
  getCurrentChapterIndex,
  getVideoScaleLabel
} from '../../utils/stremioPlayerLogic.js';
import { ActiveStremioMenu } from './StremioMenus.js';

export type SidePanelInitialTab = 'sources' | 'episodes' | 'chapters';

export interface NuvioModernControlsProps {
  visible: boolean;
  isPlaying: boolean;
  isBuffering: boolean;
  mediaTitle: string;
  episodeCode?: string;
  episodeTitle?: string;
  stream: AddonStreamItem;
  currentTime: number;
  duration: number;
  bufferedEnd: number;
  playbackRate: number;
  skipStepSeconds: number;
  skipSegments?: SkipSegment[];
  chapters?: PlayerChapter[];
  showChapterTitle?: boolean;
  hideDetailsForSkip?: boolean;
  accent?: NuvioAccentTheme;
  activeMenu: ActiveStremioMenu;
  hasActiveSubtitles: boolean;
  hasNextEpisode: boolean;
  hasEpisodesTab: boolean;
  hasSourcesTab: boolean;
  videoScale: StremioVideoScale;
  canPiP: boolean;
  showStreamInfo: boolean;
  showOsdClock: boolean;
  osdClockText: string;
  resumedFromSec: number;
  onResetResume?: () => void;
  onClose?: () => void;
  onTogglePlay: () => void;
  onSkipBackward: () => void;
  onSkipForward: () => void;
  onNextEpisode?: () => void;
  onSeek: (targetSeconds: number) => void;
  onSeekStart?: () => void;
  onSeekEnd?: () => void;
  onToggleMenu: (menu: Exclude<ActiveStremioMenu, null>) => void;
  onLongPressSubtitles?: () => void;
  onOpenSidePanel: (tab: SidePanelInitialTab) => void;
  onCycleVideoScale: () => void;
  onOpenExternalPlayers: () => void;
  onToggleStreamInfo: () => void;
  onTogglePiP?: () => void;
  onLockScreen: () => void;
  onOpenEngineSwitcher: () => void;
  onOpenManualSubtitleSync?: () => void;
  onInteract?: () => void;
}

export const NuvioModernControls: React.FC<NuvioModernControlsProps> = React.memo(({
  visible,
  isPlaying,
  isBuffering,
  mediaTitle,
  episodeCode,
  episodeTitle,
  stream,
  currentTime,
  duration,
  bufferedEnd,
  playbackRate,
  skipStepSeconds,
  skipSegments = [],
  chapters = [],
  showChapterTitle = true,
  hideDetailsForSkip = false,
  accent = NUVIO_ACCENT_THEMES.white,
  activeMenu,
  hasActiveSubtitles,
  hasNextEpisode,
  hasEpisodesTab,
  hasSourcesTab,
  videoScale,
  canPiP,
  showStreamInfo,
  showOsdClock,
  osdClockText,
  resumedFromSec,
  onResetResume,
  onClose,
  onTogglePlay,
  onSkipBackward,
  onSkipForward,
  onNextEpisode,
  onSeek,
  onSeekStart,
  onSeekEnd,
  onToggleMenu,
  onLongPressSubtitles,
  onOpenSidePanel,
  onCycleVideoScale,
  onOpenExternalPlayers,
  onToggleStreamInfo,
  onTogglePiP,
  onLockScreen,
  onOpenEngineSwitcher,
  onOpenManualSubtitleSync,
  onInteract
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [containerSize, setContainerSize] = useState<{ width: number; height: number }>(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 390,
    height: typeof window !== 'undefined' ? window.innerHeight : 640
  }));
  const [showRemainingTime, setShowRemainingTime] = useState(false);
  const [actionsScrolledEnd, setActionsScrolledEnd] = useState(false);
  const actionsStripRef = useRef<HTMLDivElement | null>(null);
  const subLongPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const subLongPressTriggeredRef = useRef(false);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setContainerSize({ width: rect.width, height: rect.height });
      }
    };
    update();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => update());
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  const isCompactHeight = containerSize.height > 0 && containerSize.height < 310;
  const isVeryCompactHeight = containerSize.height > 0 && containerSize.height < 235;
  const baseMetrics: NuvioLayoutMetrics = getNuvioLayoutMetrics(containerSize.width);
  const metrics: NuvioLayoutMetrics = isCompactHeight
    ? {
        ...baseMetrics,
        horizontalPaddingPx: Math.min(baseMetrics.horizontalPaddingPx, 14),
        verticalPaddingPx: isVeryCompactHeight ? 8 : 10,
        titleSizePx: isVeryCompactHeight ? 14 : 16,
        subtitleSizePx: 12,
        metaSizePx: 11,
        centerGapPx: Math.min(baseMetrics.centerGapPx, 36),
        centerLiftPx: 0,
        sideButtonSizePx: isVeryCompactHeight ? 36 : 40,
        sideIconSizePx: isVeryCompactHeight ? 20 : 22,
        playButtonSizePx: isVeryCompactHeight ? 46 : 52,
        playIconSizePx: isVeryCompactHeight ? 26 : 30
      }
    : baseMetrics;
  const badges = buildNuvioStreamBadges(stream);
  const releaseInfo = [stream.addonName, stream.serverName || stream.name, stream.size]
    .filter(Boolean)
    .join(' · ');
  const activeChapterIdx = getCurrentChapterIndex(chapters, currentTime);
  const activeChapterTitle =
    activeChapterIdx >= 0 ? chapters[activeChapterIdx]?.title : null;

  const handleToggleActionsOverflow = useCallback(() => {
    onInteract?.();
    const el = actionsStripRef.current;
    if (!el) return;
    if (actionsScrolledEnd) {
      el.scrollTo({ left: 0, behavior: 'smooth' });
      setActionsScrolledEnd(false);
    } else {
      el.scrollTo({ left: el.scrollWidth, behavior: 'smooth' });
      setActionsScrolledEnd(true);
    }
  }, [actionsScrolledEnd, onInteract]);

  const handleActionsScroll = useCallback(() => {
    const el = actionsStripRef.current;
    if (!el) return;
    const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 8;
    setActionsScrolledEnd(atEnd);
  }, []);

  const actionCircleStyle = (active: boolean): React.CSSProperties | undefined =>
    active
      ? {
          color: accent.hex,
          backgroundColor: accent.softBg
        }
      : undefined;

  const actionBtnClass = (active = false) =>
    `w-12 h-12 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
      active ? '' : 'text-white/90 hover:text-white hover:bg-white/12'
    }`;

  return (
    <div
      ref={rootRef}
      className={`absolute inset-0 z-30 pointer-events-none transition-opacity duration-200 flex flex-col justify-between ${
        visible ? 'opacity-100' : 'opacity-0'
      }`}
    >
      {/* Top Gradient Scrim */}
      <div
        className={`absolute top-0 inset-x-0 pointer-events-none ${
          isCompactHeight ? 'h-[88px]' : 'h-[160px]'
        }`}
        style={{
          background: 'linear-gradient(180deg, rgba(0,0,0,0.72) 0%, transparent 100%)'
        }}
      />

      {/* Bottom Gradient Scrim */}
      <div
        className={`absolute bottom-0 inset-x-0 pointer-events-none ${
          isCompactHeight ? 'h-[140px]' : 'h-[260px]'
        }`}
        style={{
          background: 'linear-gradient(0deg, rgba(0,0,0,0.84) 0%, rgba(0,0,0,0.38) 55%, transparent 100%)'
        }}
      />

      {/* Top Floating Toolbar (NuvioMobile PlayerToolbar: right-aligned 48dp transparent icon circles) */}
      <div
        style={{
          paddingLeft: `${metrics.horizontalPaddingPx}px`,
          paddingRight: `${metrics.horizontalPaddingPx}px`,
          paddingTop: isCompactHeight
            ? `${metrics.verticalPaddingPx}px`
            : `max(${metrics.verticalPaddingPx}px, env(safe-area-inset-top, 12px))`
        }}
        className="relative z-10 flex items-center justify-between gap-2 pointer-events-none"
      >
        {/* Left: optional resumed chip & OSD clock */}
        <div className="flex items-center gap-2 min-w-0">
          {resumedFromSec >= 10 && onResetResume && (
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                onInteract?.();
                onResetResume();
              }}
              onDoubleClick={e => e.stopPropagation()}
              className={`min-h-[30px] px-2.5 rounded-full bg-black/55 hover:bg-black/75 border border-white/15 text-[11px] font-mono text-white/90 flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                visible ? 'pointer-events-auto' : 'pointer-events-none'
              }`}
            >
              <span>Resumed</span>
              <span style={{ color: accent.hex }} className="font-semibold">
                Start Over
              </span>
            </button>
          )}
          {showOsdClock && (
            <span className="text-xs font-mono text-white/75 tabular-nums [text-shadow:0_1px_4px_rgba(0,0,0,0.9)]">
              {osdClockText}
            </span>
          )}
        </div>

        {/* Right Floating PlayerToolbar: Switch Engine, Lock, Close/Back */}
        <div
          onClick={e => e.stopPropagation()}
          onDoubleClick={e => e.stopPropagation()}
          className={`flex items-center gap-0.5 shrink-0 ${
            visible ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              onInteract?.();
              onOpenEngineSwitcher();
            }}
            aria-label="Switch decoder engine"
            title="Switch decoder engine & stream stats"
            className={`${isCompactHeight ? 'w-9 h-9' : 'w-12 h-12'} rounded-full flex items-center justify-center text-white/90 hover:text-white hover:bg-white/12 transition-colors cursor-pointer`}
          >
            <Cpu className={isCompactHeight ? 'w-5 h-5' : 'w-6 h-6'} />
          </button>

          <button
            type="button"
            onClick={() => {
              onInteract?.();
              onLockScreen();
            }}
            aria-label="Lock player controls"
            title="Lock screen controls"
            className={`${isCompactHeight ? 'w-9 h-9' : 'w-12 h-12'} rounded-full flex items-center justify-center text-white/90 hover:text-white hover:bg-white/12 transition-colors cursor-pointer`}
          >
            <Lock className={isCompactHeight ? 'w-5 h-5' : 'w-6 h-6'} />
          </button>

          {onClose && (
            <button
              type="button"
              data-testid="player-back-btn"
              onClick={e => {
                e.stopPropagation();
                onClose();
              }}
              aria-label="Go back"
              title="Back"
              className={`${isCompactHeight ? 'w-9 h-9' : 'w-12 h-12'} rounded-full flex items-center justify-center text-white/90 hover:text-white hover:bg-white/12 transition-colors cursor-pointer`}
            >
              <ArrowLeft className={isCompactHeight ? 'w-5 h-5' : 'w-6 h-6'} />
            </button>
          )}
        </div>
      </div>

      {/* Centered Unboxed Play/Pause + -10/+10 CenterControls */}
      <div className="relative z-10 flex items-center justify-center pointer-events-none">
        <div
          onClick={e => e.stopPropagation()}
          onDoubleClick={e => e.stopPropagation()}
          style={{
            paddingBottom: `${metrics.centerLiftPx}px`,
            gap: `${metrics.centerGapPx}px`
          }}
          className={`flex items-center justify-center ${
            visible ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
        >
        {/* Rewind -step */}
        <button
          type="button"
          onClick={() => {
            onInteract?.();
            onSkipBackward();
          }}
          aria-label={`Rewind ${skipStepSeconds} seconds`}
          title={`Rewind ${skipStepSeconds}s`}
          style={{
            width: `${metrics.sideButtonSizePx}px`,
            height: `${metrics.sideButtonSizePx}px`
          }}
          className="relative rounded-full flex flex-col items-center justify-center text-white/90 hover:text-white hover:bg-white/12 transition-transform active:scale-90 cursor-pointer"
        >
          <RotateCcw
            style={{
              width: `${metrics.sideIconSizePx}px`,
              height: `${metrics.sideIconSizePx}px`
            }}
          />
          <span className="text-[10px] font-bold leading-none tabular-nums -mt-0.5">
            {skipStepSeconds}
          </span>
        </button>

        {/* Unboxed Center Play / Pause / Buffering Spinner */}
        <button
          type="button"
          onClick={() => {
            onInteract?.();
            onTogglePlay();
          }}
          aria-label={isPlaying ? 'Pause' : 'Play'}
          style={{
            width: `${metrics.playButtonSizePx}px`,
            height: `${metrics.playButtonSizePx}px`
          }}
          className="rounded-full flex items-center justify-center text-white hover:bg-white/12 transition-transform active:scale-90 cursor-pointer"
        >
          {isBuffering ? (
            <span
              className="rounded-full border-[3px] border-white/25 animate-spin block"
              style={{
                width: `${metrics.playIconSizePx}px`,
                height: `${metrics.playIconSizePx}px`,
                borderTopColor: accent.hex
              }}
            />
          ) : isPlaying ? (
            <Pause
              className="fill-current drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]"
              style={{
                width: `${metrics.playIconSizePx}px`,
                height: `${metrics.playIconSizePx}px`
              }}
            />
          ) : (
            <Play
              className="fill-current ml-1 drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]"
              style={{
                width: `${metrics.playIconSizePx}px`,
                height: `${metrics.playIconSizePx}px`
              }}
            />
          )}
        </button>

        {/* Forward +step */}
        <button
          type="button"
          onClick={() => {
            onInteract?.();
            onSkipForward();
          }}
          aria-label={`Forward ${skipStepSeconds} seconds`}
          title={`Forward ${skipStepSeconds}s`}
          style={{
            width: `${metrics.sideButtonSizePx}px`,
            height: `${metrics.sideButtonSizePx}px`
          }}
          className="relative rounded-full flex flex-col items-center justify-center text-white/90 hover:text-white hover:bg-white/12 transition-transform active:scale-90 cursor-pointer"
        >
          <RotateCw
            style={{
              width: `${metrics.sideIconSizePx}px`,
              height: `${metrics.sideIconSizePx}px`
            }}
          />
          <span className="text-[10px] font-bold leading-none tabular-nums -mt-0.5">
            {skipStepSeconds}
          </span>
        </button>
        </div>
      </div>

      {/* Bottom Stack: TimelineDetails + ChapterTitle + Thumbless Timeline + PlayerControlActions */}
      <div
        style={{
          paddingLeft: `${metrics.horizontalPaddingPx}px`,
          paddingRight: `${metrics.horizontalPaddingPx}px`,
          paddingBottom: isCompactHeight
            ? `${metrics.verticalPaddingPx}px`
            : `max(${metrics.verticalPaddingPx}px, env(safe-area-inset-bottom, 14px))`
        }}
        className="relative z-10 flex flex-col gap-0.5 pointer-events-none"
      >
        {/* PlayerTimelineDetails (hidden when SkipIntroButton is visible so no collision) */}
        {!hideDetailsForSkip && !isVeryCompactHeight && (
          <div className="space-y-0.5 pointer-events-none">
            <h1
              className="font-bold text-white truncate [text-shadow:0_1px_6px_rgba(0,0,0,0.9)]"
              style={{ fontSize: `${metrics.titleSizePx}px`, lineHeight: 1.2 }}
            >
              {mediaTitle}
            </h1>

            {(episodeCode || episodeTitle) && (
              <p
                className="text-white/90 truncate font-medium [text-shadow:0_1px_4px_rgba(0,0,0,0.9)]"
                style={{ fontSize: `${metrics.subtitleSizePx}px` }}
              >
                {[episodeCode, episodeTitle].filter(Boolean).join(' • ')}
              </p>
            )}

            {!isCompactHeight && badges.length > 0 && (
              <div className="flex items-center flex-wrap gap-1 pt-0.5">
                {badges.map(b => (
                  <span
                    key={b.label}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase tracking-wide border ${
                      b.tone === 'accent'
                        ? 'bg-white/15 border-white/25 text-white'
                        : b.tone === 'gold'
                          ? 'bg-amber-400/20 border-amber-400/35 text-amber-200'
                          : b.tone === 'sky'
                            ? 'bg-sky-400/20 border-sky-400/35 text-sky-200'
                            : 'bg-black/45 border-white/15 text-white/80'
                    }`}
                  >
                    {b.label}
                  </span>
                ))}
              </div>
            )}

            {!isCompactHeight && releaseInfo && (
              <p
                className="text-white/68 truncate [text-shadow:0_1px_4px_rgba(0,0,0,0.9)]"
                style={{ fontSize: `${metrics.metaSizePx}px` }}
              >
                {releaseInfo}
              </p>
            )}
          </div>
        )}

        {/* Active Chapter Title */}
        {showChapterTitle && activeChapterTitle && !isVeryCompactHeight && (
          <div className="text-xs font-medium text-white/85 truncate pointer-events-none">
            {activeChapterTitle}
          </div>
        )}

        {/* Thumbless Modern Timeline */}
        <div className={visible ? 'pointer-events-auto' : 'pointer-events-none'}>
          <StremioSeekBar
            variant="modern"
            currentTime={currentTime}
            duration={duration}
            bufferedEnd={bufferedEnd}
            playbackRate={playbackRate}
            skipSegments={skipSegments}
            chapters={chapters}
            accent={accent}
            onSeek={onSeek}
            onSeekStart={onSeekStart}
            onSeekEnd={onSeekEnd}
          />
        </div>

        {/* PlayerControlActions Row: 5-action scrollable strip + chevron toggle + right runtime */}
        <div
          onClick={e => e.stopPropagation()}
          onDoubleClick={e => e.stopPropagation()}
          className={`flex items-center justify-between gap-2 ${
            visible ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
        >
          <div className="flex items-center min-w-0 flex-1 -ml-3">
            <div
              ref={actionsStripRef}
              onScroll={handleActionsScroll}
              className="flex items-center overflow-x-auto no-scrollbar max-w-[244px] sm:max-w-[360px] md:max-w-[560px]"
            >
              {hasNextEpisode && onNextEpisode && (
                <button
                  type="button"
                  onClick={() => {
                    onInteract?.();
                    onNextEpisode();
                  }}
                  aria-label="Next episode"
                  title="Next episode"
                  className="w-10 h-12 rounded-full flex items-center justify-center shrink-0 text-white/90 hover:text-white hover:bg-white/12 transition-colors cursor-pointer"
                >
                  <SkipForward className="w-5 h-5 fill-current" />
                </button>
              )}

              {/* Subtitles: tap opens modal, long press toggles off/last */}
              <button
                type="button"
                onPointerDown={() => {
                  subLongPressTriggeredRef.current = false;
                  if (onLongPressSubtitles) {
                    subLongPressTimerRef.current = setTimeout(() => {
                      subLongPressTriggeredRef.current = true;
                      onLongPressSubtitles();
                    }, 420);
                  }
                }}
                onPointerUp={() => {
                  if (subLongPressTimerRef.current) {
                    clearTimeout(subLongPressTimerRef.current);
                    subLongPressTimerRef.current = null;
                  }
                }}
                onPointerCancel={() => {
                  if (subLongPressTimerRef.current) {
                    clearTimeout(subLongPressTimerRef.current);
                    subLongPressTimerRef.current = null;
                  }
                }}
                onClick={() => {
                  if (subLongPressTriggeredRef.current) {
                    subLongPressTriggeredRef.current = false;
                    return;
                  }
                  onInteract?.();
                  onToggleMenu('subtitles');
                }}
                aria-label="Subtitles"
                title="Subtitles (Hold to toggle off/on)"
                style={actionCircleStyle(activeMenu === 'subtitles' || hasActiveSubtitles)}
                className={actionBtnClass(activeMenu === 'subtitles' || hasActiveSubtitles)}
              >
                <Subtitles className="w-5 h-5" />
              </button>

              {onOpenManualSubtitleSync && (
                <button
                  type="button"
                  data-testid="modern-subtitle-sync-btn"
                  onClick={() => {
                    onInteract?.();
                    onOpenManualSubtitleSync();
                  }}
                  aria-label="Manual subtitle sync"
                  title="Manual subtitle sync"
                  style={actionCircleStyle(activeMenu === 'subtitleSync')}
                  className={actionBtnClass(activeMenu === 'subtitleSync')}
                >
                  <Crosshair className="w-5 h-5" />
                </button>
              )}

              {/* Audio */}
              <button
                type="button"
                onClick={() => {
                  onInteract?.();
                  onToggleMenu('audio');
                }}
                aria-label="Audio tracks and DSP"
                title="Audio"
                style={actionCircleStyle(activeMenu === 'audio')}
                className={actionBtnClass(activeMenu === 'audio')}
              >
                <AudioLines className="w-5 h-5" />
              </button>

              {/* Chapters (if available) */}
              {chapters.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onInteract?.();
                    onOpenSidePanel('chapters');
                  }}
                  aria-label="Chapters"
                  title="Chapters"
                  className={actionBtnClass(false)}
                >
                  <ListVideo className="w-5 h-5" />
                </button>
              )}

              {/* Sources */}
              {hasSourcesTab && (
                <button
                  type="button"
                  onClick={() => {
                    onInteract?.();
                    onOpenSidePanel('sources');
                  }}
                  aria-label="Sources"
                  title="Sources"
                  className={actionBtnClass(false)}
                >
                  <Layers className="w-5 h-5" />
                </button>
              )}

              {/* Episodes */}
              {hasEpisodesTab && (
                <button
                  type="button"
                  onClick={() => {
                    onInteract?.();
                    onOpenSidePanel('episodes');
                  }}
                  aria-label="Episodes"
                  title="Episodes"
                  className={actionBtnClass(false)}
                >
                  <Tv className="w-5 h-5" />
                </button>
              )}

              {/* Speed */}
              <button
                type="button"
                onClick={() => {
                  onInteract?.();
                  onToggleMenu('speed');
                }}
                aria-label="Playback speed"
                title="Playback Speed"
                style={actionCircleStyle(activeMenu === 'speed' || Math.abs(playbackRate - 1) > 0.01)}
                className={`${actionBtnClass(activeMenu === 'speed' || Math.abs(playbackRate - 1) > 0.01)} relative`}
              >
                <Gauge className="w-5 h-5" />
                {Math.abs(playbackRate - 1) > 0.01 && (
                  <span className="absolute bottom-1 right-1 text-[9px] font-mono font-bold">
                    {playbackRate}x
                  </span>
                )}
              </button>

              {/* Resize Mode */}
              <button
                type="button"
                onClick={() => {
                  onInteract?.();
                  onCycleVideoScale();
                }}
                aria-label={`Aspect ratio: ${getVideoScaleLabel(videoScale)}`}
                title={`Aspect: ${getVideoScaleLabel(videoScale)}`}
                style={actionCircleStyle(videoScale !== 'contain')}
                className={actionBtnClass(videoScale !== 'contain')}
              >
                <Scan className="w-5 h-5" />
              </button>

              {/* Picture-in-Picture */}
              {canPiP && onTogglePiP && (
                <button
                  type="button"
                  onClick={() => {
                    onInteract?.();
                    onTogglePiP();
                  }}
                  aria-label="Picture in picture"
                  title="Picture-in-Picture"
                  className={actionBtnClass(false)}
                >
                  <PictureInPicture2 className="w-5 h-5" />
                </button>
              )}

              {/* External Player */}
              <button
                type="button"
                onClick={() => {
                  onInteract?.();
                  onOpenExternalPlayers();
                }}
                aria-label="Open in external player"
                title="External Players"
                className={actionBtnClass(false)}
              >
                <ExternalLink className="w-5 h-5" />
              </button>

              {/* Stream Info */}
              <button
                type="button"
                onClick={() => {
                  onInteract?.();
                  onToggleStreamInfo();
                }}
                aria-label="Stream info"
                title="Stream Info"
                style={actionCircleStyle(showStreamInfo)}
                className={actionBtnClass(showStreamInfo)}
              >
                <Info className="w-5 h-5" />
              </button>

              {/* Settings / Options */}
              <button
                type="button"
                onClick={() => {
                  onInteract?.();
                  onToggleMenu('options');
                }}
                aria-label="Player settings"
                title="Player Settings"
                style={actionCircleStyle(activeMenu === 'options')}
                className={actionBtnClass(activeMenu === 'options')}
              >
                <Sliders className="w-5 h-5" />
              </button>
            </div>

            {/* Trailing chevron to scroll reveal more actions on phone widths */}
            <button
              type="button"
              onClick={handleToggleActionsOverflow}
              aria-label={actionsScrolledEnd ? 'Show fewer actions' : 'Show more actions'}
              className="w-10 h-12 rounded-full flex items-center justify-center shrink-0 text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer md:hidden"
            >
              {actionsScrolledEnd ? (
                <ChevronLeft className="w-5 h-5" />
              ) : (
                <ChevronRight className="w-5 h-5" />
              )}
            </button>
          </div>

          {/* Right Runtime Counter (clickable MM:SS / MM:SS -> -MM:SS) */}
          <button
            type="button"
            onClick={() => {
              onInteract?.();
              setShowRemainingTime(prev => !prev);
            }}
            aria-label="Toggle remaining time"
            className="text-xs sm:text-[13px] font-medium text-white/90 hover:text-white tabular-nums whitespace-nowrap shrink-0 min-h-[40px] px-1 flex items-center cursor-pointer"
          >
            {showRemainingTime
              ? `${formatPlayerTime(currentTime, {
                  remaining: true,
                  duration,
                  playbackSpeed: playbackRate
                })} / ${duration > 0 ? formatPlayerTime(duration) : '--:--'}`
              : `${formatPlayerTime(currentTime)} / ${duration > 0 ? formatPlayerTime(duration) : '--:--'}`}
          </button>
        </div>
      </div>
    </div>
  );
});

NuvioModernControls.displayName = 'NuvioModernControls';
