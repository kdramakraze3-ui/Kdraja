import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import Hls from 'hls.js';
import * as dashjs from 'dashjs';
import type mpegts from 'mpegts.js';
import {
  Play,
  Volume2,
  Volume1,
  VolumeX,
  RefreshCw,
  ExternalLink,
  Copy,
  Check,
  AlertCircle,
  Smartphone,
  Film,
  Tv,
  ArrowLeft,
  Layers,
  FastForward,
  RotateCcw,
  RotateCw,
  X
} from 'lucide-react';
import { AddonStreamItem, EpisodeInfo, TorrentStatusResponse } from '../../types/index.js';
import { api } from '../../services/api.js';
import { apiFetch, getLocalServerBaseUrl, resolveApiUrl } from '../../services/embeddedLocalServer.js';
import {
  buildExternalPlayerConfigs,
  launchExternalPlayer,
  openStreamInVlc,
  unwrapExternalStreamUrl
} from '../../utils/externalPlayers.js';
import {
  classifyStreamSource,
  buildProxyHeadersParam,
  buildTransmuxUrl,
  buildTransmuxHlsUrl,
  inspectStreamCodecHints,
  isDolbyAudioCodecString,
  isDolbyVisionCodecString,
  shouldPreTransmuxForCodecs,
  shouldPixeldrainStreamTransmux
} from '../../utils/streamUrlResolver.js';
import { probeBrowserDolbySupport } from '../../utils/mediaCapabilities.js';
import { createHlsChunkLoaderClass } from '../../utils/hlsChunkLoader.js';
import { resolvePixeldrainInfo } from '../../utils/pixeldrainClient.js';
import {
  enterImmersiveFullscreen,
  exitImmersiveFullscreen,
  registerAndroidBackHandler
} from '../../services/androidNative.js';
import { VlcCodecHubModal } from '../player/VlcCodecHubModal.js';
import {
  VlcAudioDspEngine,
  VlcVideoFilterState,
  DEFAULT_VLC_VIDEO_FILTERS,
  VLC_EQ_PRESETS,
  WasmTransmuxProgress,
  buildVlcVideoFilterCss,
  getVlcAspectStyle,
  captureVideoSnapshot,
  isMpegtsDirectCandidate,
  createMpegtsPlayer,
  vlcWasmEngine
} from '../../utils/vlcCodecEngine.js';
import {
  buildChaptersFromSegments,
  PlayerChapter,
  StremioAudioTrack,
  StremioSubtitleTrack,
  StremioVideoScale,
  buildAudioTracksFromSources,
  buildPlaybackInfoText,
  clampSeekTargetSeconds,
  clampVolume,
  computeKeyboardSeekStep,
  cycleVideoScale,
  findActiveSubtitleText,
  formatPlayerTime,
  getLanguageLabel,
  normalizeLangCode,
  resolveEffectivePlaybackMetrics,
  resolveResumePositionSeconds,
  shouldEmitProgressUpdate,
  shouldUpdatePlayerUiTick
} from '../../utils/stremioPlayerLogic.js';
import { parseWebVttCues } from '../../utils/subtitles.js';
import {
  ExoPlayerSessionHandle,
  isExoPlayerSupported,
  launchNativeExoPlayer
} from '../../services/exoPlayerNative.js';
import {
  DeviceCodecCapabilities,
  getCachedDeviceCodecCapabilities,
  initDeviceCodecCache,
  normalizeStreamVideoMimeType
} from '../../services/codecCapabilities.js';
import {
  HLS_MAX_NETWORK_RECOVERY_ATTEMPTS,
  HLS_NETWORK_RECOVERY_DELAY_MS,
  NuvioPlaybackEngineKind,
  PlaybackEngineDecision,
  PlaybackEngineId,
  PlaybackEngineManager,
  PlaybackFailoverState,
  SOURCE_FALLBACK_MAX_SOURCES,
  SOURCE_STARTUP_TIMEOUT_MS,
  buildNuvioHlsConfig,
  createAudioTrackController,
  createHlsBufferMonitor,
  createPlaybackWatchdog,
  decideWebViewFailoverTarget,
  describeNuvioEngineLabel,
  detectAnimeContent,
  detectHdrContent,
  formatPlaybackDiagnostic,
  getAlternativePlaybackEngine,
  getPlaybackEngineCandidates,
  isCodecPlaybackError,
  isExpectedPlayInterruption,
  isExpiredStreamUrl,
  isTerminalHlsHttpStatus,
  nextNuvioSourceFallbackCandidate,
  routeAdaptiveProxyRequest,
  setNuvioHlsAudioTrack,
  sourceFallbackKey
} from '../../utils/nuvioPlayback/index.js';
import { StremioControlBar } from '../player/StremioControlBar.js';
import {
  ActiveStremioMenu,
  HlsLevelOption,
  NuvioEngineModal,
  StremioAudioMenu,
  StremioOptionsMenu,
  StremioSpeedMenu,
  StremioStatisticsMenu,
  StremioSubtitlesMenu
} from '../player/StremioMenus.js';
import { ManualSubtitleSyncModal } from '../player/ManualSubtitleSyncModal.js';
import {
  NuvioModernControls,
  SidePanelInitialTab
} from '../player/NuvioModernControls.js';
import {
  StremioSeasonSummary,
  StremioSideDrawer
} from '../player/StremioSideDrawer.js';
import { PlayerExternalModal } from '../player/PlayerOverlays.js';
import {
  NuvioErrorModal,
  NuvioGestureOverlay,
  NuvioNextEpisodeCard,
  NuvioOpeningOverlay,
  NuvioParentalGuideOverlay,
  NuvioPauseOverlay,
  NuvioScreenLockOverlay,
  NuvioSkipSegmentButton,
  NuvioStreamInfoOverlay,
  NuvioUndoSkipButton
} from '../player/NuvioPlayerOverlays.js';
import {
  DEFAULT_NUVIO_PLAYER_PREFS,
  NightModeDrcLevel,
  NUVIO_ACCENT_THEMES,
  NuvioPlayerPreferences,
  SkipSegment,
  buildSubtitleTextShadowCss,
  fetchSkipSegments,
  findActiveSkipSegment,
  formatOsdClock,
  getSubtitleColorHex,
  getSubtitleFontCss,
  loadNuvioPlayerPreferences,
  saveNuvioPlayerPreferences,
  stripSdhText
} from '../../utils/nuvioPlayerSettings.js';
import {
  NuvioAutoplayFilters,
  convertSubtitleTextToVtt,
  findPreferredAudioTrackIndex,
  formatResumeTimestamp,
  loadNuvioAutoplayFilters,
  saveNuvioAutoplayFilters
} from '../../utils/nuvioAutoplayFilter.js';

interface StreamVideoPlayerProps {
  stream: AddonStreamItem;
  mediaTitle: string;
  episodeCode?: string;
  onProgressUpdate?: (positionSeconds: number, durationSeconds: number, percent: number) => void;
  onEnded?: () => void;
  onClose?: () => void;
  availableStreams?: AddonStreamItem[];
  onSelectStream?: (stream: AddonStreamItem) => void;
  onLaunchNuvio?: () => void;
  className?: string;
  mediaType?: 'movie' | 'tv';
  mediaDetails?: {
    year?: number;
    overview?: string;
    posterUrl?: string;
    backdropUrl?: string;
    logoUrl?: string;
    imdbId?: string;
    title?: string;
    genres?: Array<string | { name?: string }>;
    originalLanguage?: string;
    originCountry?: string[];
    runtime?: number;
  };
  seasons?: StremioSeasonSummary[];
  selectedSeason?: number;
  onSelectSeason?: (seasonNumber: number) => void;
  episodes?: EpisodeInfo[];
  isLoadingEpisodes?: boolean;
  currentSeason?: number;
  currentEpisode?: number;
  nextEpisode?: EpisodeInfo | null;
  onSelectEpisode?: (seasonNumber: number, episodeNumber: number) => void;
  initialPositionSeconds?: number;
  isTheaterMode?: boolean;
}

export const StreamVideoPlayer: React.FC<StreamVideoPlayerProps> = ({
  stream,
  mediaTitle,
  episodeCode,
  onProgressUpdate,
  onEnded,
  onClose,
  availableStreams = [],
  onSelectStream,
  onLaunchNuvio,
  className = '',
  mediaType,
  mediaDetails,
  seasons = [],
  selectedSeason,
  onSelectSeason,
  episodes = [],
  isLoadingEpisodes = false,
  currentSeason,
  currentEpisode,
  nextEpisode = null,
  onSelectEpisode,
  initialPositionSeconds = 0,
  isTheaterMode = false
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const dashPlayerRef = useRef<dashjs.MediaPlayerClass | null>(null);
  const mpegtsPlayerRef = useRef<mpegts.Player | null>(null);
  const vlcDspRef = useRef<VlcAudioDspEngine | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('stremio_player_volume');
      return saved !== null ? clampVolume(Number(saved)) : 100;
    } catch {
      return 100;
    }
  });
  const [autoplayMuted, setAutoplayMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const bufferingDelayRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isBufferingRef = useRef(false);
  isBufferingRef.current = isBuffering;
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [visiblePlayerError, setVisiblePlayerError] = useState<string | null>(null);
  const errorShowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Wait before showing error popup so transient buffering/retries recover silently,
  // and immediately clear/hide any error popup whenever video is actively playing.
  useEffect(() => {
    if (errorShowTimerRef.current) {
      clearTimeout(errorShowTimerRef.current);
      errorShowTimerRef.current = null;
    }
    if (isPlaying) {
      setPlayerError(null);
      setVisiblePlayerError(null);
      return;
    }
    if (!playerError) {
      setVisiblePlayerError(null);
      return;
    }
    errorShowTimerRef.current = setTimeout(() => {
      setVisiblePlayerError(prev => (prev === playerError ? prev : playerError));
      errorShowTimerRef.current = null;
    }, 6000);
    return () => {
      if (errorShowTimerRef.current) {
        clearTimeout(errorShowTimerRef.current);
        errorShowTimerRef.current = null;
      }
    };
  }, [playerError, isPlaying]);
  const [usingProxy, setUsingProxy] = useState(false);
  const [usingTransmux, setUsingTransmux] = useState(false);
  const [forceProgressive, setForceProgressive] = useState(false);
  const [forceContinuousTransmux, setForceContinuousTransmux] = useState(false);
  const [preferSegmentedHls, setPreferSegmentedHls] = useState(false);
  const [forceTranscodeVideo, setForceTranscodeVideo] = useState(false);
  const [probedAudioTracks, setProbedAudioTracks] = useState<
    Array<{ index: number; language: string; label: string; codec: string; channels?: number }>
  >([]);
  const [probedSubtitleTracks, setProbedSubtitleTracks] = useState<
    Array<{ id: string; index: number; language: string; label: string; codec: string; url: string }>
  >([]);
  const [dolbyTransmuxReason, setDolbyTransmuxReason] = useState<string | null>(null);
  const [transmuxStartOffset, setTransmuxStartOffset] = useState(0);
  const [probedDuration, setProbedDuration] = useState(0);
  const [usingMpegts, setUsingMpegts] = useState(false);
  const [pixeldrainMirrorIdx, setPixeldrainMirrorIdx] = useState(0);
  const [pixeldrainForceProxy, setPixeldrainForceProxy] = useState(false);
  const [pixeldrainResolved, setPixeldrainResolved] = useState<{
    fileId: string;
    filename?: string;
    mimeType?: string;
    isMkv?: boolean;
    needsTransmux?: boolean;
    isRateLimited?: boolean;
    isNotFound?: boolean;
    directUrl?: string;
    statusMessage?: string;
    resolvedFrom?: 'client' | 'server';
  } | null>(null);
  const [serverCanTransmux, setServerCanTransmux] = useState<boolean>(true);
  const [isServerlessBackend, setIsServerlessBackend] = useState<boolean>(() => {
    try {
      const cached = sessionStorage.getItem('pineapple_backend_serverless');
      if (cached === '1') return true;
      if (cached === '0') return false;
      return typeof window !== 'undefined' && window.location.hostname.includes('vercel.app');
    } catch {
      return false;
    }
  });
  const resumeAtRef = useRef<number>(0);
  const knownDurationRef = useRef<number>(0);
  const hlsTotalDurationRef = useRef<number>(0);
  const pendingSeekRef = useRef<{ targetSec: number; setAtMs: number } | null>(null);
  const expectedDurationSec = useMemo(() => {
    const mins = Number(mediaDetails?.runtime || 0);
    return Number.isFinite(mins) && mins > 0 && mins < 600 ? Math.round(mins * 60) : 0;
  }, [mediaDetails?.runtime]);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedInfo, setCopiedInfo] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [isSeekingTimeline, setIsSeekingTimeline] = useState(false);
  const isSeekingTimelineRef = useRef(false);
  isSeekingTimelineRef.current = isSeekingTimeline;
  const lastUiTickRef = useRef<{ time: number; buffered: number; duration: number }>({
    time: -1,
    buffered: 0,
    duration: 0
  });
  const lastProgressEmitRef = useRef<{ atMs: number; posSec: number; streamKey: string }>({
    atMs: 0,
    posSec: 0,
    streamKey: ''
  });
  const exoSessionRef = useRef<ExoPlayerSessionHandle | null>(null);
  const canUseExoPlayer = useMemo(() => isExoPlayerSupported(), []);
  const [videoScale, setVideoScale] = useState<StremioVideoScale>('contain');
  const controlsTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [torrentStatus, setTorrentStatus] = useState<TorrentStatusResponse | null>(null);
  const [torrentError, setTorrentError] = useState<string | null>(null);
  const [torrentRetryTick, setTorrentRetryTick] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isSpeedBoostHeld, setIsSpeedBoostHeld] = useState(false);
  const rateBeforeHoldRef = useRef<number>(1);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdTriggeredRef = useRef(false);
  const clickDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Stremio Popover Menus, Drawer, External Modal & OSD indicators
  const [activeMenu, setActiveMenu] = useState<ActiveStremioMenu>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<SidePanelInitialTab>('sources');
  const [showExternalModal, setShowExternalModal] = useState(false);
  const [showStreamInfo, setShowStreamInfo] = useState(false);
  const [showVolumeOsd, setShowVolumeOsd] = useState(false);
  const volumeOsdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [seekOsd, setSeekOsd] = useState<{ deltaSec: number; targetSec: number } | null>(null);
  const seekOsdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seekRepeatRef = useRef<{ count: number; lastAt: number; dir: number }>({
    count: 0,
    lastAt: 0,
    dir: 0
  });
  const [upNextDismissedKey, setUpNextDismissedKey] = useState<string>('');
  const [dismissedSkipKey, setDismissedSkipKey] = useState<string>('');

  // Nuvio Stream X Preferences, Theme, OSD Clock, Pause Overlay, Lock, Brightness & Gestures
  const [nuvioPrefs, setNuvioPrefs] = useState<NuvioPlayerPreferences>(() =>
    loadNuvioPlayerPreferences()
  );
  const nuvioAccent = NUVIO_ACCENT_THEMES[nuvioPrefs.accentTheme] || NUVIO_ACCENT_THEMES.white;
  const updateNuvioPrefs = useCallback((patch: Partial<NuvioPlayerPreferences>) => {
    setNuvioPrefs(prev => {
      const next = { ...prev, ...patch };
      saveNuvioPlayerPreferences(next);
      return next;
    });
  }, []);
  const [autoplayFilters, setAutoplayFilters] = useState<NuvioAutoplayFilters>(() =>
    loadNuvioAutoplayFilters()
  );
  const updateAutoplayFilters = useCallback((patch: Partial<NuvioAutoplayFilters>) => {
    setAutoplayFilters(prev => {
      const next = { ...prev, ...patch };
      saveNuvioAutoplayFilters(next);
      return next;
    });
  }, []);
  const [resumedFromSec, setResumedFromSec] = useState<number>(0);
  const appliedResumeKeyRef = useRef<string>('');
  const autoSelectedAudioKeyRef = useRef<string>('');
  const [isScreenLocked, setIsScreenLocked] = useState(false);
  const [isLockHudVisible, setIsLockHudVisible] = useState(false);
  const lockHudTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTouchAtRef = useRef<number>(0);
  const lastMousePosRef = useRef<{ x: number; y: number }>({ x: -1, y: -1 });
  const [logoFailed, setLogoFailed] = useState(false);
  const [osdClockText, setOsdClockText] = useState(() => formatOsdClock());
  const [showPauseIdleOverlay, setShowPauseIdleOverlay] = useState(false);
  const [hasPresentedFrame, setHasPresentedFrame] = useState(false);
  const [showParentalGuide, setShowParentalGuide] = useState(false);
  const [brightness, setBrightness] = useState<number>(() =>
    nuvioPrefs.rememberBrightness ? nuvioPrefs.brightnessLevel : 100
  );
  const [activeTouchGesture, setActiveTouchGesture] = useState<'brightness' | 'volume' | 'seek' | 'speed' | null>(null);
  const [gestureSeekPreviewSec, setGestureSeekPreviewSec] = useState<number | null>(null);
  const [gestureSeekDeltaSec, setGestureSeekDeltaSec] = useState<number>(0);
  const [skipSegments, setSkipSegments] = useState<SkipSegment[]>([]);
  const [cancelledAutoSkipKey, setCancelledAutoSkipKey] = useState<string>('');
  const [autoSkipCountdown, setAutoSkipCountdown] = useState<number | null>(null);
  const [undoSkipState, setUndoSkipState] = useState<{ fromSec: number; key: string } | null>(null);
  const [showDiagnosticDetails, setShowDiagnosticDetails] = useState(false);
  const audioTrackControllerRef = useRef(createAudioTrackController());
  const lastNonOffSubtitleIdRef = useRef<string>('');
  const lastTouchTapRef = useRef<{ at: number; side: 'left' | 'right' | 'center' }>({
    at: 0,
    side: 'center'
  });
  const touchGestureRef = useRef<{
    active: boolean;
    pointerId: number | null;
    pointerType: string;
    startX: number;
    startY: number;
    mode: 'pending' | 'brightness' | 'volume' | 'seek' | 'speed';
    startBrightness: number;
    startVolume: number;
    startTimeSec: number;
    previewTimeSec: number | null;
    zone: 'left' | 'right' | 'center';
    width: number;
    height: number;
    longPressTimer: ReturnType<typeof setTimeout> | null;
  }>({
    active: false,
    pointerId: null,
    pointerType: 'mouse',
    startX: 0,
    startY: 0,
    mode: 'pending',
    startBrightness: 100,
    startVolume: 100,
    startTimeSec: 0,
    previewTimeSec: null,
    zone: 'center',
    width: 1,
    height: 1,
    longPressTimer: null
  });

  useEffect(() => {
    setLogoFailed(false);
  }, [mediaDetails?.logoUrl]);

  useEffect(() => {
    if (!nuvioPrefs.showOsdClock) return;
    setOsdClockText(formatOsdClock());
    const id = setInterval(() => setOsdClockText(formatOsdClock()), 30_000);
    return () => clearInterval(id);
  }, [nuvioPrefs.showOsdClock]);

  useEffect(() => {
    const imdbId = stream.imdbId || mediaDetails?.imdbId;
    if (!imdbId) {
      setSkipSegments([]);
      return;
    }
    let mounted = true;
    fetchSkipSegments({
      imdbId,
      season: mediaType === 'tv' ? currentSeason : undefined,
      episode: mediaType === 'tv' ? currentEpisode : undefined
    }).then(segs => {
      if (mounted) setSkipSegments(segs);
    });
    return () => {
      mounted = false;
    };
  }, [stream.imdbId, mediaDetails?.imdbId, mediaType, currentSeason, currentEpisode]);

  // Subtitles & Audio State
  const [addonSubtitles, setAddonSubtitles] = useState<Array<{ id: string; label: string; lang: string; url: string; source?: string }>>([]);
  const [hlsSubtitles, setHlsSubtitles] = useState<Array<{ id: string; label: string; lang: string; url: string }>>([]);
  const [localSubtitles, setLocalSubtitles] = useState<Array<{ id: string; label: string; lang: string; url: string }>>([]);
  const [isRefreshingSubtitles, setIsRefreshingSubtitles] = useState<boolean>(false);
  const [activeSubtitleId, setActiveSubtitleId] = useState<string>('off');
  const [subtitleDelaySec, setSubtitleDelaySec] = useState<number>(0);
  const [subtitleSizePercent, setSubtitleSizePercent] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('stremio_sub_size'));
      return Number.isFinite(saved) && saved >= 75 && saved <= 200 ? saved : 100;
    } catch {
      return 100;
    }
  });
  const [subtitleVerticalOffsetPercent, setSubtitleVerticalOffsetPercent] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('stremio_sub_offset'));
      return Number.isFinite(saved) && saved >= 0 && saved <= 35 ? saved : 5;
    } catch {
      return 5;
    }
  });
  const [parsedSubtitleCues, setParsedSubtitleCues] = useState<Array<{ start: number; end: number; text: string }>>([]);
  const [isLoadingSubtitleCues, setIsLoadingSubtitleCues] = useState<boolean>(false);
  const [syncCapturedTimeSec, setSyncCapturedTimeSec] = useState<number>(0);
  const [currentSubtitleText, setCurrentSubtitleText] = useState<string | null>(null);
  const failedSubIdsRef = useRef<Set<string>>(new Set());
  const subFallbackCountRef = useRef<number>(0);
  const hlsSubManifestRef = useRef<{ trackId: string; isEmbedded?: boolean; segments: { url: string; start: number; end: number; fetched: boolean }[] } | null>(null);
  const hlsPtsOriginRef = useRef<number>(0);
  const allSubtitlesRef = useRef<StremioSubtitleTrack[]>([]);

  // Audio & HLS Quality State
  const [hlsAudioTracks, setHlsAudioTracks] = useState<Array<{ id?: number; name?: string; lang?: string; audioCodec?: string }>>([]);
  const [nativeAudioTracks, setNativeAudioTracks] = useState<Array<{ id?: string; label?: string; language?: string }>>([]);
  const [selectedAudioTrackId, setSelectedAudioTrackId] = useState<string>('');
  const [selectedTransmuxAudioIndex, setSelectedTransmuxAudioIndex] = useState<number>(0);
  const [audioDelaySec, setAudioDelaySec] = useState<number>(0);
  const [hlsLevels, setHlsLevels] = useState<HlsLevelOption[]>([]);
  const [activeHlsLevel, setActiveHlsLevel] = useState<number>(-1);

  // VLC Audio DSP, Video FX, A-B Loop & Client-Side WASM Engine State
  const [showVlcModal, setShowVlcModal] = useState(false);
  const [volumeBoost, setVolumeBoost] = useState<number>(() =>
    nuvioPrefs.keepAudioAmplification
      ? Math.round(100 + (nuvioPrefs.audioAmplificationDb / 6) * 100)
      : 100
  );
  const [eqPreset, setEqPreset] = useState<string>('flat');
  const [eqBands, setEqBands] = useState<number[]>(() => [...VLC_EQ_PRESETS.flat.gains]);
  const [nightModeDrc, setNightModeDrc] = useState<boolean>(
    nuvioPrefs.nightModeLevel !== 'off'
  );
  const [vlcVideoFilters, setVlcVideoFilters] = useState<VlcVideoFilterState>(DEFAULT_VLC_VIDEO_FILTERS);
  const [loopA, setLoopA] = useState<number | null>(null);
  const [loopB, setLoopB] = useState<number | null>(null);
  const [wasmBlobUrl, setWasmBlobUrl] = useState<string | null>(null);
  const [wasmProgress, setWasmProgress] = useState<WasmTransmuxProgress | null>(null);

  const handlePlaybackRateChange = useCallback((rate: number) => {
    const safe = Math.max(0.1, Math.min(4, Math.round(rate * 100) / 100));
    setPlaybackRate(safe);
    rateBeforeHoldRef.current = safe;
    if (videoRef.current) {
      videoRef.current.playbackRate = safe;
    }
  }, []);

  const handleVolumeChange = useCallback((nextVolume: number) => {
    const clamped = clampVolume(nextVolume);
    setVolume(clamped);
    try {
      localStorage.setItem('stremio_player_volume', String(clamped));
    } catch {}
    const video = videoRef.current;
    if (video) {
      video.volume = clamped / 100;
      if (clamped > 0 && video.muted) {
        video.muted = false;
        setIsMuted(false);
        setAutoplayMuted(false);
      } else if (clamped === 0) {
        video.muted = true;
        setIsMuted(true);
      }
    }
  }, []);

  const triggerVolumeOsd = useCallback(() => {
    setShowVolumeOsd(true);
    if (volumeOsdTimerRef.current) clearTimeout(volumeOsdTimerRef.current);
    volumeOsdTimerRef.current = setTimeout(() => setShowVolumeOsd(false), 1400);
  }, []);

  const triggerSeekOsd = useCallback((deltaSec: number, targetSec: number) => {
    setSeekOsd({ deltaSec, targetSec });
    if (seekOsdTimerRef.current) clearTimeout(seekOsdTimerRef.current);
    seekOsdTimerRef.current = setTimeout(() => setSeekOsd(null), 900);
  }, []);

  const handleTogglePiP = async () => {
    const video = videoRef.current;
    if (!video) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (document.pictureInPictureEnabled) {
        await video.requestPictureInPicture();
      }
    } catch {}
  };

  useEffect(() => {
    let mounted = true;
    const syncHealth = () => {
      apiFetch('/api/health')
        .then(r => (r.ok ? r.json() : null))
        .then(data => {
          if (!mounted || !data?.capabilities) return;
          const sv = Boolean(data.capabilities.serverless);
          setIsServerlessBackend(sv);
          if (typeof data.capabilities.transmux === 'boolean') {
            setServerCanTransmux(data.capabilities.transmux);
          }
          try {
            sessionStorage.setItem('pineapple_backend_serverless', sv ? '1' : '0');
          } catch {}
        })
        .catch(() => {});
    };

    syncHealth();
    window.addEventListener('pineapple-mobile-node-ready', syncHealth);
    return () => {
      mounted = false;
      window.removeEventListener('pineapple-mobile-node-ready', syncHealth);
    };
  }, []);

  // Sync VLC Web Audio DSP (200% boost, 10-band EQ, Night Mode DRC levels, and Web Audio DelayNode)
  useEffect(() => {
    const video = videoRef.current;
    const effectiveNight: NightModeDrcLevel | boolean =
      nuvioPrefs.nightModeLevel !== 'off' ? nuvioPrefs.nightModeLevel : nightModeDrc;
    const dspActive =
      volumeBoost > 100 ||
      Boolean(nightModeDrc) ||
      nuvioPrefs.nightModeLevel !== 'off' ||
      audioDelaySec > 0.01 ||
      eqBands.some(b => Math.abs(b) > 0.05);
    if (!video) return;
    if (dspActive && !vlcDspRef.current) {
      const dsp = new VlcAudioDspEngine();
      if (dsp.ensureAttached(video)) {
        vlcDspRef.current = dsp;
      }
    }
    if (vlcDspRef.current) {
      vlcDspRef.current.setVolumeBoostPercent(volumeBoost, video);
      eqBands.forEach((db, idx) => vlcDspRef.current?.setBandGain(idx, db, video));
      vlcDspRef.current.setNightCompressor(effectiveNight, video);
      vlcDspRef.current.setAudioDelaySeconds(Math.max(0, audioDelaySec), video);
    }
  }, [volumeBoost, eqBands, nightModeDrc, nuvioPrefs.nightModeLevel, audioDelaySec]);

  // Brief 5s Parental Advisory indicator when playback starts
  useEffect(() => {
    if (!hasPresentedFrame) {
      setShowParentalGuide(false);
      return;
    }
    setShowParentalGuide(true);
    const timer = setTimeout(() => setShowParentalGuide(false), 5000);
    return () => clearTimeout(timer);
  }, [hasPresentedFrame, stream.id]);

  useEffect(() => {
    return () => {
      vlcDspRef.current?.dispose();
      vlcDspRef.current = null;
      if (volumeOsdTimerRef.current) clearTimeout(volumeOsdTimerRef.current);
      if (seekOsdTimerRef.current) clearTimeout(seekOsdTimerRef.current);
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
      if (clickDebounceRef.current) clearTimeout(clickDebounceRef.current);
      if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
      if (lockHudTimerRef.current) clearTimeout(lockHudTimerRef.current);
    };
  }, []);

  const handleSelectEqPreset = (presetKey: string) => {
    const preset = VLC_EQ_PRESETS[presetKey];
    if (!preset) return;
    setEqPreset(presetKey);
    setEqBands([...preset.gains]);
    if (typeof preset.compressor === 'boolean') {
      setNightModeDrc(preset.compressor);
    }
  };

  const handleChangeEqBand = (index: number, db: number) => {
    setEqPreset('custom');
    setEqBands(prev => {
      const next = [...prev];
      next[index] = db;
      return next;
    });
  };

  const handleFrameStep = (deltaSeconds: number) => {
    const video = videoRef.current;
    if (!video) return;
    if (!video.paused) {
      video.pause();
      setIsPlaying(false);
    }
    const target = Math.max(0, Math.min(video.duration || Infinity, video.currentTime + deltaSeconds));
    video.currentTime = target;
    setCurrentTime(target);
  };

  const handleCaptureSnapshot = () => {
    const video = videoRef.current;
    if (!video) return;
    captureVideoSnapshot(video, `${mediaTitle || 'pineapple'}-snapshot.png`);
  };

  const startBuffering = (immediate = false) => {
    if (bufferingDelayRef.current) {
      clearTimeout(bufferingDelayRef.current);
      bufferingDelayRef.current = null;
    }
    if (immediate) {
      isBufferingRef.current = true;
      setIsBuffering(true);
    } else {
      bufferingDelayRef.current = setTimeout(() => {
        bufferingDelayRef.current = null;
        isBufferingRef.current = true;
        setIsBuffering(true);
      }, 220);
    }
  };

  const stopBuffering = () => {
    if (bufferingDelayRef.current) {
      clearTimeout(bufferingDelayRef.current);
      bufferingDelayRef.current = null;
    }
    if (isBufferingRef.current) {
      isBufferingRef.current = false;
      setIsBuffering(false);
    }
  };

  useEffect(() => {
    return () => {
      if (bufferingDelayRef.current) {
        clearTimeout(bufferingDelayRef.current);
      }
    };
  }, []);


  // Determine stream playback engine and URL for ANY URL or container
  const { engine, playableUrl, isDirectVideo, isEmbed, isMagnet, isMkv, isExternalDownload, isDash } = useMemo(() => {
    const rawInput = stream.directUrl || stream.embedUrl || stream.url || '';
    const classified = classifyStreamSource(rawInput, stream);
    const rawUrl = classified.normalizedUrl || rawInput;

    if (classified.isMagnet) {
      if (torrentStatus?.ready && torrentStatus.streamUrl) {
        return {
          engine: 'video' as const,
          playableUrl: torrentStatus.streamUrl,
          isDirectVideo: true,
          isEmbed: false,
          isMagnet: true,
          isMkv: torrentStatus.isMkv,
          isExternalDownload: false,
          isDash: false
        };
      }
      return {
        engine: 'magnet' as const,
        playableUrl: rawUrl,
        isDirectVideo: false,
        isEmbed: false,
        isMagnet: true,
        isMkv: false,
        isExternalDownload: false,
        isDash: false
      };
    }

    if (classified.isDownloadHost) {
      return {
        engine: 'external' as const,
        playableUrl: rawUrl,
        isDirectVideo: false,
        isEmbed: false,
        isMagnet: false,
        isMkv: false,
        isExternalDownload: true,
        isDash: false
      };
    }

    let eng: 'hls' | 'dash' | 'video' | 'iframe' | 'magnet' | 'mkv' | 'external' = 'video';
    if (classified.isPixeldrain || classified.isTransmuxContainer) eng = 'video';
    else if (classified.isDash) eng = 'dash';
    else if (classified.isHls) eng = 'hls';
    else if (classified.isEmbed) eng = 'iframe';
    else eng = 'video';

    return {
      engine: eng,
      playableUrl: rawUrl,
      isDirectVideo: eng !== 'iframe',
      isEmbed: eng === 'iframe',
      isMagnet: false,
      isMkv: classified.isTransmuxContainer,
      isExternalDownload: false,
      isDash: classified.isDash
    };
  }, [stream, torrentStatus]);

  // Browser/WebView Dolby capability, cached Android MediaCodec list & stream codec resolution
  const browserDolbySupport = useMemo(() => probeBrowserDolbySupport(), []);
  const [deviceCodecs, setDeviceCodecs] = useState<DeviceCodecCapabilities>(() =>
    getCachedDeviceCodecCapabilities()
  );
  const playbackManagerRef = useRef<PlaybackEngineManager>(new PlaybackEngineManager());
  const [manualEngineOverride, setManualEngineOverride] = useState<PlaybackEngineId | null>(null);
  const [engineDecision, setEngineDecision] = useState<PlaybackEngineDecision>(() =>
    playbackManagerRef.current.onNewSource({
      sourceKey: sourceFallbackKey(stream),
      mimeType: normalizeStreamVideoMimeType(stream, playableUrl),
      isHdr: detectHdrContent({ stream, playableUrl }),
      isAnime: detectAnimeContent({ mediaDetails, stream })
    })
  );
  const [engineFailoverState, setEngineFailoverState] = useState<PlaybackFailoverState>(() =>
    playbackManagerRef.current.getState()
  );
  const triggerCodecFailoverRef = useRef<(reasonMsg: string) => boolean>(() => false);

  useEffect(() => {
    let active = true;
    initDeviceCodecCache()
      .then(caps => {
        if (active) setDeviceCodecs(caps);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const streamCodecHints = useMemo(
    () => inspectStreamCodecHints(stream, playableUrl),
    [stream, playableUrl]
  );

  useEffect(() => {
    const nextSourceKey = sourceFallbackKey(stream);
    const currentState = playbackManagerRef.current.getState();
    const sameActiveSource = currentState.sourceKey === nextSourceKey;
    // Never reset engine selection or failover state once playback/failover has started on the same source
    if (sameActiveSource && (hasPresentedFrameRef.current || currentState.failoverUsed || currentState.manualOverride !== null)) {
      return;
    }
    const decision = playbackManagerRef.current.onNewSource({
      sourceKey: nextSourceKey,
      mimeType: normalizeStreamVideoMimeType(stream, playableUrl),
      isHdr: detectHdrContent({ stream, playableUrl }),
      isAnime: detectAnimeContent({
        mediaDetails,
        stream
      }),
      capabilities: deviceCodecs
    });
    setEngineDecision(decision);
    setEngineFailoverState(playbackManagerRef.current.getState());
  }, [stream, playableUrl, mediaDetails, deviceCodecs]);

  // Active URL to load (WASM blob > Nuvio-style direct Pixeldrain > server transmux > anti-CORS proxy > direct)
  const effectiveMediaUrl = useMemo(() => {
    if (wasmBlobUrl) return wasmBlobUrl;
    if (!playableUrl) return '';
    const classified = classifyStreamSource(playableUrl, stream);
    const headersParam = buildProxyHeadersParam(stream);

    // Pixeldrain — never pass raw pixeldrain.dev/com download URLs directly to <video>.
    // Resolve browser-first from user's own IP (no Referer): unblocked MP4/WebM play directly from
    // https://pixeldrain.com/api/file/<id>, while MKV/HEVC/Dolby surround/DoVi transmux via server FFmpeg.
    if (classified.isPixeldrain) {
      const pdId = classified.pixeldrainFileId;
      const serverProxyUrl = pdId ? `/api/proxy/pixeldrain/${pdId}` : playableUrl;
      const canonicalDirectUrl = pdId ? `https://pixeldrain.com/api/file/${pdId}` : '';
      const resolvedMatch = pixeldrainResolved && pdId && pixeldrainResolved.fileId === pdId ? pixeldrainResolved : null;
      const metaText = `${resolvedMatch?.filename || ''} ${resolvedMatch?.mimeType || ''} ${stream.title || ''} ${stream.name || ''} ${stream.filename || ''} ${(stream.behaviorHints as any)?.filename || ''} ${stream.audioCodec || ''} ${playableUrl}`.toLowerCase();
      const hasPdMp4Container = /\.(mp4|m4v|webm)(?:$|[?#&/])/i.test(resolvedMatch?.filename || playableUrl) || /^video\/(mp4|webm)$/i.test(resolvedMatch?.mimeType || '');
      const pdHints = inspectStreamCodecHints(
        {
          ...stream,
          filename: resolvedMatch?.filename || stream.filename
        },
        playableUrl
      );
      const pdCodecDecision = shouldPreTransmuxForCodecs(pdHints, browserDolbySupport, hasPdMp4Container);
      const pdNeedsTransmux = shouldPixeldrainStreamTransmux({
        usingTransmux,
        isMkvMeta: Boolean(resolvedMatch?.isMkv),
        needsTransmuxMeta: Boolean(resolvedMatch?.needsTransmux),
        isTransmuxContainer: classified.isTransmuxContainer,
        codecDecisionShouldTransmux: pdCodecDecision.shouldTransmux,
        filename: resolvedMatch?.filename,
        mimeType: resolvedMatch?.mimeType,
        metaText
      });
      const pdForceVideo = forceTranscodeVideo || pdCodecDecision.forceVideoTranscode;

      if (pdId && (!resolvedMatch || resolvedMatch.isNotFound)) {
        return '';
      }

      if (serverCanTransmux && pdNeedsTransmux) {
        const useSegmentedHls =
          isServerlessBackend ||
          (!forceContinuousTransmux && (pdForceVideo || preferSegmentedHls));
        return useSegmentedHls
          ? buildTransmuxHlsUrl(serverProxyUrl, {
              audioIndex: selectedTransmuxAudioIndex,
              forceVideo: pdForceVideo,
              headersParam
            })
          : buildTransmuxUrl(serverProxyUrl, {
              audioIndex: selectedTransmuxAudioIndex,
              startSeconds: transmuxStartOffset,
              forceVideo: pdForceVideo,
              headersParam
            });
      }

      if ((resolvedMatch?.directUrl || canonicalDirectUrl) && !pixeldrainForceProxy && !pdNeedsTransmux) {
        return resolvedMatch?.directUrl || canonicalDirectUrl;
      }

      return resolveApiUrl(serverProxyUrl);
    }

    const torrentNeedsTransmux =
      isMagnet && Boolean(torrentStatus?.ready);
    const mpegtsCandidate = Boolean(isMpegtsDirectCandidate(playableUrl));
    const isHlsStream = engine === 'hls' || classified.isHls;
    const isDashStream = engine === 'dash' || classified.isDash;
    const isDirectMp4OrWebm = /\.(?:mp4|m4v|webm)(?:$|[?#])/i.test(playableUrl);
    const codecDecision =
      !isHlsStream && !isDashStream
        ? shouldPreTransmuxForCodecs(streamCodecHints, browserDolbySupport, isDirectMp4OrWebm)
        : { shouldTransmux: false, forceVideoTranscode: false };
    const effectiveForceVideo = forceTranscodeVideo || codecDecision.forceVideoTranscode;

    const enginePrefersLibmpvTransmux =
      engineFailoverState.activeEngine === 'LIBMPV' &&
      !isHlsStream &&
      !isDashStream &&
      (engineDecision.rule === 'libmpv_only_container' ||
        engineDecision.rule === 'no_hw_or_sw_extension' ||
        engineFailoverState.failoverUsed ||
        manualEngineOverride === 'LIBMPV');

    if (
      serverCanTransmux &&
      !mpegtsCandidate &&
      (usingTransmux ||
        isMkv ||
        torrentNeedsTransmux ||
        codecDecision.shouldTransmux ||
        enginePrefersLibmpvTransmux)
    ) {
      const useSegmentedHls =
        isServerlessBackend ||
        (!isMagnet && !forceContinuousTransmux && (effectiveForceVideo || preferSegmentedHls));
      return useSegmentedHls
        ? buildTransmuxHlsUrl(playableUrl, {
            audioIndex: selectedTransmuxAudioIndex,
            forceVideo: effectiveForceVideo,
            headersParam
          })
        : buildTransmuxUrl(playableUrl, {
            audioIndex: selectedTransmuxAudioIndex,
            startSeconds: transmuxStartOffset,
            forceVideo: effectiveForceVideo,
            headersParam
          });
    }

    if (forceProgressive) {
      if (playableUrl.includes('/api/proxy/hls?')) {
        const swapped = playableUrl
          .replace('/api/proxy/hls?', '/api/proxy/stream?')
          .concat(playableUrl.includes('noHlsRedirect=') ? '' : '&noHlsRedirect=1');
        return resolveApiUrl(
          headersParam && !swapped.includes('headers=') ? `${swapped}${headersParam}` : swapped
        );
      }
      if (/^https?:\/\//i.test(playableUrl)) {
        return resolveApiUrl(`/api/proxy/stream?url=${encodeURIComponent(playableUrl)}&noHlsRedirect=1${headersParam}`);
      }
      return resolveApiUrl(playableUrl);
    }

    const forceHlsProxy =
      playableUrl.includes('pengu.uk') ||
      playableUrl.includes('shegu.net') ||
      playableUrl.includes('hakunaymatata') ||
      playableUrl.includes('cdnvideo') ||
      playableUrl.includes('newvideostream') ||
      playableUrl.includes('kisskh') ||
      classified.needsHttpsProxy ||
      Boolean(headersParam);

    if (isHlsStream && (usingProxy || forceHlsProxy) && /^https?:\/\//i.test(playableUrl) && !playableUrl.includes('/api/proxy/hls')) {
      return resolveApiUrl(`/api/proxy/hls?url=${encodeURIComponent(playableUrl)}${headersParam}`);
    }

    if (
      (usingProxy || mpegtsCandidate || classified.isHubCloud || classified.needsHttpsProxy || Boolean(headersParam)) &&
      /^https?:\/\//i.test(playableUrl) &&
      !playableUrl.includes('/api/proxy') &&
      !playableUrl.includes('/api/torrent')
    ) {
      return resolveApiUrl(`/api/proxy/stream?url=${encodeURIComponent(playableUrl)}${headersParam}`);
    }

    if (
      headersParam &&
      (playableUrl.startsWith('/api/proxy/hls?') || playableUrl.startsWith('/api/proxy/stream?')) &&
      !playableUrl.includes('headers=')
    ) {
      return resolveApiUrl(`${playableUrl}${headersParam}`);
    }
    return resolveApiUrl(playableUrl);
  }, [
    wasmBlobUrl,
    playableUrl,
    engine,
    isMkv,
    usingProxy,
    usingTransmux,
    forceProgressive,
    forceContinuousTransmux,
    preferSegmentedHls,
    forceTranscodeVideo,
    transmuxStartOffset,
    pixeldrainMirrorIdx,
    pixeldrainForceProxy,
    pixeldrainResolved,
    isMagnet,
    torrentStatus,
    stream,
    streamCodecHints,
    browserDolbySupport,
    isServerlessBackend,
    serverCanTransmux,
    selectedTransmuxAudioIndex,
    engineFailoverState.activeEngine,
    engineFailoverState.failoverUsed,
    engineDecision.rule,
    manualEngineOverride
  ]);

  const handleChangeEngineOverride = useCallback(
    (override: PlaybackEngineId | null) => {
      const v = videoRef.current;
      const isCont = effectiveMediaUrl.includes('/api/proxy/transmux?');
      const livePos = resolveResumePositionSeconds({
        rawCurrentTime: v?.currentTime || 0,
        transmuxStartOffset,
        isContinuousTransmux: isCont,
        pendingSeekTargetSec: pendingSeekRef.current?.targetSec,
        pendingSeekAgeMs: pendingSeekRef.current ? Date.now() - pendingSeekRef.current.setAtMs : undefined,
        lastUiTimeSec: lastUiTickRef.current.time
      });
      setManualEngineOverride(override);
      const nextState = playbackManagerRef.current.setManualOverride(override);
      setEngineFailoverState(nextState);
      setPlayerError(null);
      if (override === 'LIBMPV' && serverCanTransmux && !isDash && !isEmbed && !isMagnet) {
        if (livePos > 2) {
          resumeAtRef.current = livePos;
          if (!isServerlessBackend && !preferSegmentedHls) {
            setTransmuxStartOffset(Math.floor(livePos));
          }
        }
        setDolbyTransmuxReason('Manual -> libmpv / FFmpeg Engine');
        setUsingTransmux(true);
        startBuffering(true);
      } else if (override === 'EXOPLAYER') {
        if (livePos > 2) resumeAtRef.current = livePos;
        setTransmuxStartOffset(0);
        setUsingTransmux(false);
        setDolbyTransmuxReason(null);
      }
    },
    [serverCanTransmux, isDash, isEmbed, isMagnet, effectiveMediaUrl, transmuxStartOffset, isServerlessBackend, preferSegmentedHls]
  );

  // Nuvio-derived startup & stall watchdog: differentiates pre-first-frame startup failures
  // from post-first-frame rebuffers and uses bounded candidate fallback across healthy sources.
  const watchdogStepRef = useRef<{ key: string; step: number }>({ key: '', step: 0 });
  const prematureEndRetryRef = useRef<{ key: string; count: number }>({ key: '', count: 0 });
  const transmuxModeFallbackTriedRef = useRef<{ key: string; toContinuous: boolean; toHls: boolean }>({
    key: '',
    toContinuous: false,
    toHls: false
  });
  const hasPresentedFrameRef = useRef<boolean>(false);
  const attemptedEnginesRef = useRef<{ key: string; set: Set<NuvioPlaybackEngineKind> }>({
    key: '',
    set: new Set()
  });
  const triedFallbackKeysRef = useRef<Set<string>>(new Set());
  const hls416RetryRef = useRef<{ key: string; retried: boolean }>({ key: '', retried: false });
  const exoAutoFallbackTriedRef = useRef<{ key: string; tried: boolean }>({ key: '', tried: false });

  useEffect(() => {
    const streamKey = String(stream?.id || stream?.url || stream?.directUrl || '');
    if (watchdogStepRef.current.key !== streamKey) {
      watchdogStepRef.current = { key: streamKey, step: 0 };
      prematureEndRetryRef.current = { key: streamKey, count: 0 };
      transmuxModeFallbackTriedRef.current = { key: streamKey, toContinuous: false, toHls: false };
      hasPresentedFrameRef.current = false;
      setHasPresentedFrame(false);
      setDismissedSkipKey('');
      attemptedEnginesRef.current = { key: streamKey, set: new Set() };
      hls416RetryRef.current = { key: streamKey, retried: false };
      exoAutoFallbackTriedRef.current = { key: streamKey, tried: false };
      const currentKey = sourceFallbackKey(stream);
      if (currentKey) triedFallbackKeysRef.current.add(currentKey);
    }
    if (!isBuffering || !isDirectVideo || !effectiveMediaUrl || playerError || isMagnet || isEmbed) {
      return;
    }
    // Nuvio startup timeout is 45s for direct/HLS streams; keep 90s headroom when server FFmpeg transmux is warming up
    const isTransmuxWarmup = usingTransmux || effectiveMediaUrl.includes('/api/proxy/transmux');
    const timeoutMs = isTransmuxWarmup ? 90_000 : SOURCE_STARTUP_TIMEOUT_MS;
    const timer = setTimeout(() => {
      if (!isBufferingRef.current) return;
      const v = videoRef.current;
      if (v && (v.readyState >= 2 || v.currentTime > 0.25)) {
        hasPresentedFrameRef.current = true;
        stopBuffering();
        return;
      }
      if (hasPresentedFrameRef.current) return;
      if (watchdogStepRef.current.step >= SOURCE_FALLBACK_MAX_SOURCES) return;
      console.warn(`[NuvioPlayback] Startup watchdog triggered (>${Math.round(timeoutMs / 1000)}s). Evaluating fallback...`);

      const currentCandidates = getPlaybackEngineCandidates({
        url: effectiveMediaUrl,
        isHls: Boolean(engine === 'hls' || stream.isHls || effectiveMediaUrl.includes('.m3u8')),
        isDash: Boolean(engine === 'dash' || stream.isDash || effectiveMediaUrl.includes('.mpd')),
        isMpegts: Boolean(isMpegtsDirectCandidate(playableUrl)),
        canUseHlsJs: Hls.isSupported(),
        canPlayNativeHls: Boolean(v?.canPlayType('application/vnd.apple.mpegurl')),
        canUseDashJs: true,
        canPlayNativeDash: false,
        serverCanTransmux,
        usingTransmux,
        forceContinuousTransmux,
        forceProgressive,
        hasWasmBlob: Boolean(wasmBlobUrl)
      });
      const currentEngineKind: NuvioPlaybackEngineKind = wasmBlobUrl
        ? 'wasm'
        : usingMpegts
          ? 'mpegts'
          : effectiveMediaUrl.includes('/api/proxy/transmux?')
            ? 'transmux-continuous'
            : effectiveMediaUrl.includes('/api/proxy/transmux-hls')
              ? 'transmux-hls'
              : isDash
                ? 'dash.js'
                : engine === 'hls' || stream.isHls
                  ? 'hls.js'
                  : 'native-file';
      attemptedEnginesRef.current.set.add(currentEngineKind);

      if (
        watchdogStepRef.current.step === 0 &&
        !usingProxy &&
        !usingTransmux &&
        !effectiveMediaUrl.includes('/api/proxy') &&
        /^https?:\/\//i.test(playableUrl)
      ) {
        watchdogStepRef.current.step = 1;
        setUsingProxy(true);
        startBuffering(true);
        return;
      }

      const nextEngine = getAlternativePlaybackEngine({
        url: effectiveMediaUrl,
        currentEngine: currentEngineKind,
        attemptedEngines: attemptedEnginesRef.current.set,
        candidates: currentCandidates
      });

      if (
        watchdogStepRef.current.step < 2 &&
        (nextEngine === 'transmux-hls' || nextEngine === 'transmux-continuous') &&
        serverCanTransmux &&
        !usingTransmux &&
        playableUrl &&
        !playableUrl.includes('.mpd')
      ) {
        watchdogStepRef.current.step = 2;
        setUsingTransmux(true);
        startBuffering(true);
        return;
      }

      if (
        watchdogStepRef.current.step < SOURCE_FALLBACK_MAX_SOURCES &&
        triedFallbackKeysRef.current.size < SOURCE_FALLBACK_MAX_SOURCES &&
        availableStreams.length > 1 &&
        onSelectStream
      ) {
        const nextStream = nextNuvioSourceFallbackCandidate({
          streams: availableStreams,
          triedKeys: triedFallbackKeysRef.current,
          failedAddonName: stream.addonName,
          failedInfoHash: stream.infoHash
        });
        if (nextStream && nextStream !== stream) {
          watchdogStepRef.current.step += 1;
          triedFallbackKeysRef.current.add(sourceFallbackKey(nextStream));
          onSelectStream(nextStream);
          return;
        }
      }
      stopBuffering();
      setPlayerError('Stream timed out starting playback. Switch to another source or open in VLC.');
    }, timeoutMs);
    return () => clearTimeout(timer);
  }, [
    isBuffering,
    isDirectVideo,
    effectiveMediaUrl,
    playerError,
    isMagnet,
    isEmbed,
    usingProxy,
    usingTransmux,
    usingMpegts,
    forceContinuousTransmux,
    forceProgressive,
    wasmBlobUrl,
    engine,
    isDash,
    serverCanTransmux,
    playableUrl,
    availableStreams,
    stream,
    onSelectStream
  ]);

  // Nuvio Frame-Delivery Watchdog (polls every 1s for advancing frames & videoWidth > 0; resets when paused)
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !isDirectVideo || !effectiveMediaUrl || playerError || isMagnet || isEmbed) {
      return;
    }
    const isTransmuxWarmup = usingTransmux || effectiveMediaUrl.includes('/api/proxy/transmux');
    const timeoutMs = isTransmuxWarmup ? 90_000 : SOURCE_STARTUP_TIMEOUT_MS;
    const watchdog = createPlaybackWatchdog(
      v,
      (reasonMsg, hadFrames) => {
        if (hadFrames) {
          // Stall mid-playback: auto-upgrade direct stream to relay/proxy before surfacing any error
          if (!usingProxy && !effectiveMediaUrl.includes('/api/proxy') && /^https?:\/\//i.test(playableUrl)) {
            setUsingProxy(true);
            startBuffering(true);
            return;
          }
        }
        if (!triggerCodecFailoverRef.current(reasonMsg)) {
          stopBuffering();
          setPlayerError(reasonMsg);
        }
      },
      timeoutMs,
      1000
    );
    return () => watchdog.stop();
  }, [isDirectVideo, effectiveMediaUrl, playerError, isMagnet, isEmbed, usingProxy, usingTransmux, playableUrl]);


  // Resolve Pixeldrain stream metadata, transmux requirements, and rate-limit status before playing
  useEffect(() => {
    if (!playableUrl) return;
    const classified = classifyStreamSource(playableUrl, stream);
    if (!classified.isPixeldrain || !classified.pixeldrainFileId) {
      setPixeldrainResolved(null);
      return;
    }
    const fileId = classified.pixeldrainFileId;
    let isMounted = true;
    setPixeldrainForceProxy(false);
    resolvePixeldrainInfo(fileId, apiFetch)
      .then(resolved => {
        if (!isMounted) return;
        if (!resolved) {
          setPixeldrainForceProxy(true);
          setPixeldrainResolved({
            fileId,
            isMkv: classified.isTransmuxContainer,
            needsTransmux: classified.isTransmuxContainer,
            resolvedFrom: 'server'
          });
          return;
        }
        setPixeldrainResolved({
          fileId,
          filename: resolved.filename,
          mimeType: resolved.mimeType,
          isMkv: resolved.isMkv,
          needsTransmux: resolved.needsTransmux,
          isRateLimited: resolved.isRateLimited,
          isNotFound: resolved.isNotFound,
          directUrl: resolved.directUrl,
          statusMessage: resolved.statusMessage,
          resolvedFrom: resolved.resolvedFrom
        });
        if (typeof resolved.canTransmux === 'boolean') {
          setServerCanTransmux(resolved.canTransmux);
        }
        if (resolved.isNotFound) {
          setServerCanTransmux(false);
          setPlayerError(resolved.statusMessage || 'Pixeldrain file not found or removed.');
          stopBuffering();
        } else if (resolved.needsTransmux && resolved.canTransmux && !usingTransmux) {
          const cur = videoRef.current?.currentTime || 0;
          if (cur > 2) resumeAtRef.current = cur;
          setUsingTransmux(true);
        }
      })
      .catch(() => {
        if (!isMounted) return;
        setPixeldrainForceProxy(true);
        setPixeldrainResolved({
          fileId,
          isMkv: classified.isTransmuxContainer,
          needsTransmux: classified.isTransmuxContainer,
          resolvedFrom: 'server'
        });
      });
    return () => {
      isMounted = false;
    };
  }, [playableUrl, stream?.id, stream?.pixeldrainFileId]);

  const handleRunWasmDecode = async (forceVideoTranscode: boolean) => {
    if (!playableUrl) return;
    const headersParam = buildProxyHeadersParam(stream);
    const sourceUrl =
      /^https?:\/\//i.test(playableUrl) && !playableUrl.includes('/api/proxy')
        ? resolveApiUrl(`/api/proxy/stream?url=${encodeURIComponent(playableUrl)}${headersParam}`)
        : resolveApiUrl(playableUrl);
    try {
      const result = await vlcWasmEngine.transmuxUrlToBlob(sourceUrl, {
        forceVideoTranscode,
        onProgress: (p: WasmTransmuxProgress) => setWasmProgress(p)
      });
      if (!result?.blobUrl) return;
      if (wasmBlobUrl) {
        try {
          URL.revokeObjectURL(wasmBlobUrl);
        } catch {}
      }
      setPlayerError(null);
      setWasmBlobUrl(result.blobUrl);
      setShowVlcModal(false);
    } catch (err: any) {
      setWasmProgress({
        stage: 'error',
        percent: 0,
        message: err?.message || 'Client-side WASM decode failed.'
      });
    }
  };

  // Enforce no-referrer while player is mounted so direct client-IP playback never leaks Referer to Pixeldrain/CDNs
  useEffect(() => {
    if (typeof document === 'undefined') return;
    let meta = document.querySelector('meta[name="referrer"]') as HTMLMetaElement | null;
    const existed = Boolean(meta);
    const prevContent = meta?.getAttribute('content') || '';
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'referrer';
      document.head.appendChild(meta);
    }
    meta.setAttribute('content', 'no-referrer');
    return () => {
      if (!meta) return;
      if (existed) {
        meta.setAttribute('content', prevContent || 'strict-origin-when-cross-origin');
      } else {
        meta.remove();
      }
    };
  }, []);

  // Reset fallback and torrent state when underlying stream changes
  useEffect(() => {
    const routeResumeKey = `${mediaType || 'movie'}:${stream.imdbId || stream.tmdbId || mediaTitle}:${currentSeason || 1}:${currentEpisode || 1}`;
    if (appliedResumeKeyRef.current === routeResumeKey) {
      resumeAtRef.current = 0;
    }
    setUsingProxy(false);
    setUsingTransmux(false);
    setForceProgressive(false);
    setForceContinuousTransmux(false);
    setPreferSegmentedHls(false);
    setForceTranscodeVideo(false);
    setProbedAudioTracks([]);
    setProbedSubtitleTracks([]);
    setProbedDuration(0);
    knownDurationRef.current = 0;
    hlsTotalDurationRef.current = 0;
    pendingSeekRef.current = null;
    setDolbyTransmuxReason(null);
    lastProbedUrlRef.current = '';
    setTransmuxStartOffset(0);
    transmuxModeFallbackTriedRef.current = { key: '', toContinuous: false, toHls: false };
    setUsingMpegts(false);
    setPixeldrainMirrorIdx(0);
    setTorrentStatus(null);
    setTorrentError(null);
    setLoopA(null);
    setLoopB(null);
    setHlsAudioTracks([]);
    setNativeAudioTracks([]);
    setHlsLevels([]);
    setActiveHlsLevel(-1);
    setSelectedAudioTrackId('');
    setSelectedTransmuxAudioIndex(0);
    setAudioDelaySec(0);
    setSubtitleDelaySec(0);
    setActiveMenu(null);
    setUpNextDismissedKey('');
    setWasmProgress(null);
    setWasmBlobUrl(prev => {
      if (prev) {
        try {
          URL.revokeObjectURL(prev);
        } catch {}
      }
      return null;
    });
  }, [stream.id, stream.url, stream.directUrl, stream.embedUrl, stream.infoHash]);

  const lastProbedUrlRef = useRef<string>('');

  // Background stream header probe for direct/MP4/proxy streams to catch unlabeled Dolby Audio (AC-3/E-AC-3/TrueHD)
  // or Dolby Vision (dvh1/dvhe) tracks that would otherwise play silently or with wrong colors on mobile WebView.
  useEffect(() => {
    if (!playableUrl || !isDirectVideo || !serverCanTransmux || isEmbed || isDash) return;
    if (isMagnet && !torrentStatus?.ready) return;
    const classified = classifyStreamSource(playableUrl, stream);
    const isInternalProxyUrl =
      playableUrl.startsWith('/api/proxy/stream?') ||
      playableUrl.startsWith('/api/proxy/transmux?') ||
      playableUrl.startsWith('/api/proxy/pixeldrain/') ||
      playableUrl.startsWith('/api/torrent/stream?');
    const canProbeUrl =
      /^https?:\/\//i.test(playableUrl) || isInternalProxyUrl || classified.isPixeldrain;
    if (classified.isHls || !canProbeUrl) return;
    if (classified.isPixeldrain && pixeldrainResolved?.isNotFound) return;

    const probeTarget =
      classified.isPixeldrain && classified.pixeldrainFileId
        ? `/api/proxy/pixeldrain/${classified.pixeldrainFileId}`
        : playableUrl;
    if (lastProbedUrlRef.current === probeTarget) return;
    lastProbedUrlRef.current = probeTarget;

    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    const headersParam = buildProxyHeadersParam(stream);
    const probeEndpoint = resolveApiUrl(`/api/proxy/probe?url=${encodeURIComponent(probeTarget)}${headersParam}`);

    const runProbe = (attempt: number) => {
      if (cancelled) return;
      apiFetch(probeEndpoint)
        .then(r => (r.ok ? r.json() : null))
        .then(probe => {
          if (cancelled) return;
          if (!probe) {
            if (attempt < 1) {
              retryTimer = setTimeout(() => runProbe(attempt + 1), 3000);
            }
            return;
          }
          if (
            typeof probe.upstreamUrl === 'string' &&
            probe.upstreamUrl.toLowerCase().includes('no-streams.mp4')
          ) {
            setPlayerError(
              'This source returned an empty placeholder clip (no stream available). Switch to another source.'
            );
            stopBuffering();
            return;
          }
          if (Array.isArray(probe.audioTracks) && probe.audioTracks.length > 0) {
            setProbedAudioTracks(
              probe.audioTracks.map((t: any, idx: number) => ({
                index: typeof t.index === 'number' ? t.index : idx,
                language: t.language || 'und',
                label: t.label || `Audio ${idx + 1}`,
                codec: String(t.codec || '').toLowerCase(),
                channels: t.channels
              }))
            );
          }

          if (Array.isArray(probe.subtitleTracks) && probe.subtitleTracks.length > 0) {
            setProbedSubtitleTracks(
              probe.subtitleTracks.map((t: any, idx: number) => {
                const subIdx = typeof t.index === 'number' ? t.index : idx;
                return {
                  id: `embedded-probe-sub-${subIdx}`,
                  index: subIdx,
                  language: t.language || 'und',
                  label: t.label || `Embedded Subtitle ${subIdx + 1}`,
                  codec: String(t.codec || '').toLowerCase(),
                  url: `/api/proxy/embedded-subtitle?url=${encodeURIComponent(probeTarget)}&sub=${subIdx}`
                };
              })
            );
          }

          const rawProbedDur = Number(probe.duration);
          const isPlausibleProbeDur =
            Number.isFinite(rawProbedDur) &&
            rawProbedDur > 0 &&
            (expectedDurationSec <= 0 || rawProbedDur <= Math.max(expectedDurationSec * 4, 6 * 3600));
          if (isPlausibleProbeDur) {
            knownDurationRef.current = Math.max(knownDurationRef.current, rawProbedDur);
            setProbedDuration(rawProbedDur);
            setDuration(rawProbedDur);
          } else if (attempt < 1 && (!Number.isFinite(rawProbedDur) || rawProbedDur <= 0)) {
            retryTimer = setTimeout(() => runProbe(attempt + 1), 3500);
          }

          const captureCurForTransmuxSwitch = () => {
            const cur = resolveResumePositionSeconds({
              rawCurrentTime: videoRef.current?.currentTime || 0,
              transmuxStartOffset,
              isContinuousTransmux: effectiveMediaUrl.includes('/api/proxy/transmux?'),
              pendingSeekTargetSec: pendingSeekRef.current?.targetSec,
              pendingSeekAgeMs: pendingSeekRef.current ? Date.now() - pendingSeekRef.current.setAtMs : undefined,
              lastUiTimeSec: lastUiTickRef.current.time
            });
            if (cur > 2) {
              resumeAtRef.current = cur;
              if (!isServerlessBackend && !preferSegmentedHls) {
                setTransmuxStartOffset(Math.floor(cur));
              }
            }
          };

          if (probe.isDolbyVision && !browserDolbySupport.dolbyVision) {
            captureCurForTransmuxSwitch();
            setForceTranscodeVideo(true);
            setDolbyTransmuxReason('Dolby Vision -> 8-bit BT.709 H.264/AAC');
            setUsingTransmux(true);
            return;
          }

          const primaryAudio = Array.isArray(probe.audioTracks)
            ? probe.audioTracks[selectedTransmuxAudioIndex] || probe.audioTracks[0]
            : null;
          const primaryCodec = String(primaryAudio?.codec || '').toLowerCase();
          const isPrimaryAudioSupported =
            primaryCodec === 'ac3'
              ? browserDolbySupport.ac3
              : primaryCodec === 'eac3'
              ? browserDolbySupport.eac3
              : primaryCodec === 'truehd' || primaryCodec === 'mlp'
              ? browserDolbySupport.truehd
              : primaryCodec === 'dts'
              ? browserDolbySupport.dts
              : !probe.hasUnsafeAudio;

          if ((probe.hasUnsafeAudio || probe.isUnsupportedContainer) && !isPrimaryAudioSupported) {
            captureCurForTransmuxSwitch();
            if (isDolbyAudioCodecString(primaryCodec)) {
              setDolbyTransmuxReason(`${primaryCodec.toUpperCase()} -> Stereo AAC`);
            }
            setUsingTransmux(true);
          }
        })
        .catch(() => {
          if (!cancelled && attempt < 1) {
            retryTimer = setTimeout(() => runProbe(attempt + 1), 3000);
          }
        });
    };

    const probeDelayMs =
      classified.isPixeldrain || classified.isTransmuxContainer || isMkv || usingTransmux ? 0 : 250;
    const probeDelayTimer = setTimeout(() => runProbe(0), probeDelayMs);

    return () => {
      cancelled = true;
      clearTimeout(probeDelayTimer);
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [playableUrl, isDirectVideo, serverCanTransmux, isEmbed, isDash, isMagnet, torrentStatus?.ready, stream, browserDolbySupport, pixeldrainResolved?.isNotFound, expectedDurationSec]);

  // Prepare & poll server-side P2P torrent stream if needed
  useEffect(() => {
    const rawUrl = (stream.directUrl || stream.embedUrl || stream.url || '').trim();
    const isTor =
      stream.format === 'magnet' ||
      stream.sourceType === 'torrent' ||
      rawUrl.toLowerCase().startsWith('magnet:?') ||
      Boolean(stream.infoHash);
    if (!isTor) return;

    if (isServerlessBackend) {
      setTorrentError('BitTorrent P2P streaming requires a dedicated server (Vercel serverless does not support background BitTorrent peers). Please select an HLS or direct video stream above.');
      return;
    }

    let mounted = true;
    let pollTimer: ReturnType<typeof setTimeout> | null = null;
    setTorrentError(null);

    const schedulePoll = (infoHash: string, delayMs: number) => {
      if (!mounted) return;
      pollTimer = setTimeout(async () => {
        if (!mounted) return;
        try {
          const latest = await api.getTorrentStatus(infoHash);
          if (!mounted) return;
          if (latest) {
            setTorrentStatus(latest);
            schedulePoll(infoHash, latest.ready ? 3000 : 1000);
            return;
          }
        } catch {}
        schedulePoll(infoHash, delayMs);
      }, delayMs);
    };

    api
      .prepareTorrent({
        magnet: rawUrl.toLowerCase().startsWith('magnet:?') ? rawUrl : undefined,
        infoHash: stream.infoHash,
        fileIdx: stream.fileIdx,
        sources: stream.sources,
        title: mediaTitle,
        season: stream.season,
        episode: stream.episode,
        filename: stream.filename,
        waitMs: 2500
      })
      .then(status => {
        if (!mounted) return;
        setTorrentStatus(status);
        if (!status.ok && status.error) {
          setTorrentError(status.error);
          return;
        }
        if (status.infoHash) {
          schedulePoll(status.infoHash, status.ready ? 3000 : 1000);
        }
      })
      .catch(err => {
        if (mounted) setTorrentError(err?.message || 'Failed to connect to torrent peers');
      });

    return () => {
      mounted = false;
      if (pollTimer) clearTimeout(pollTimer);
    };
  }, [stream, mediaTitle, torrentRetryTick]);

  // Clean up Hls on unmount or stream change
  useEffect(() => {
    setPlayerError(null);
    stopBuffering();
    const reloadingSeekTransmux = effectiveMediaUrl.includes('/api/proxy/transmux?') && transmuxStartOffset > 0;
    const pendingAge = pendingSeekRef.current ? Date.now() - pendingSeekRef.current.setAtMs : Infinity;
    const activePendingSeek =
      pendingSeekRef.current && pendingAge <= 30_000 ? pendingSeekRef.current.targetSec : 0;
    if (resumeAtRef.current <= 0 && !reloadingSeekTransmux && activePendingSeek <= 2) {
      setCurrentTime(0);
      if (probedDuration <= 0 && knownDurationRef.current <= 0) setDuration(0);
    } else if (reloadingSeekTransmux) {
      setCurrentTime(transmuxStartOffset);
    } else if (resumeAtRef.current > 2 || activePendingSeek > 2) {
      if (resumeAtRef.current <= 2 && activePendingSeek > 2) {
        resumeAtRef.current = activePendingSeek;
      }
      setCurrentTime(Math.max(resumeAtRef.current, activePendingSeek));
    }

    const video = videoRef.current;
    if (!video || !isDirectVideo || !effectiveMediaUrl) return;

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    if (dashPlayerRef.current) {
      dashPlayerRef.current.destroy();
      dashPlayerRef.current = null;
    }
    if (mpegtsPlayerRef.current) {
      try {
        mpegtsPlayerRef.current.pause();
        mpegtsPlayerRef.current.unload();
        mpegtsPlayerRef.current.detachMediaElement();
        mpegtsPlayerRef.current.destroy();
      } catch {}
      mpegtsPlayerRef.current = null;
    }
    setUsingMpegts(false);

    let cancelled = false;
    const isHlsUrl =
      !wasmBlobUrl &&
      !forceProgressive &&
      (effectiveMediaUrl.includes('.m3u8') ||
        effectiveMediaUrl.includes('/api/proxy/transmux-hls') ||
        (engine === 'hls' && !usingTransmux) ||
        (stream.isHls && !usingTransmux));
    const isDashUrl =
      !wasmBlobUrl &&
      !usingTransmux &&
      (effectiveMediaUrl.includes('.mpd') || engine === 'dash' || stream.isDash);
    const mpegtsMediaType =
      !wasmBlobUrl && !isHlsUrl && !isDashUrl && !usingTransmux
        ? isMpegtsDirectCandidate(playableUrl)
        : null;

    const captureResumeTime = (): number => {
      const pos = resolveResumePositionSeconds({
        rawCurrentTime: videoRef.current?.currentTime || 0,
        transmuxStartOffset,
        isContinuousTransmux: effectiveMediaUrl.includes('/api/proxy/transmux?'),
        pendingSeekTargetSec: pendingSeekRef.current?.targetSec,
        pendingSeekAgeMs: pendingSeekRef.current ? Date.now() - pendingSeekRef.current.setAtMs : undefined,
        lastUiTimeSec: lastUiTickRef.current.time
      });
      if (pos > 2) resumeAtRef.current = pos;
      return pos;
    };

    const prepareContinuousTransmuxResume = (posSec: number) => {
      if (posSec > 2 && !isServerlessBackend && !preferSegmentedHls) {
        setTransmuxStartOffset(Math.floor(posSec));
      }
    };

    if (isExpiredStreamUrl(effectiveMediaUrl)) {
      stopBuffering();
      setPlayerError('This signed stream URL has expired. Switch to another source.');
      return;
    }

    const attemptVideoPlay = (targetVideo: HTMLVideoElement) => {
      if (cancelled) return;
      const playPromise = targetVideo.play();
      if (!playPromise || typeof playPromise.then !== 'function') return;
      playPromise
        .then(() => {
          if (!cancelled) setIsPlaying(true);
        })
        .catch(err => {
          if (cancelled) return;
          const errName = String((err as any)?.name || '');
          const errMsg = String((err as any)?.message || '');
          if (
            isExpectedPlayInterruption(err) ||
            errName === 'AbortError' ||
            errName === 'NotSupportedError' ||
            /no supported source|interrupted by a new load/i.test(errMsg)
          ) {
            return;
          }
          if (errName === 'NotAllowedError') {
            targetVideo.muted = true;
            setIsMuted(true);
            setAutoplayMuted(true);
            targetVideo.play()
              .then(() => {
                if (!cancelled) setIsPlaying(true);
              })
              .catch(() => {
                if (!cancelled) setIsPlaying(false);
              });
          } else {
            setIsPlaying(false);
          }
        });
    };

    if (mpegtsMediaType) {
      startBuffering(true);
      const player = createMpegtsPlayer(video, effectiveMediaUrl, mpegtsMediaType);
      if (player) {
        mpegtsPlayerRef.current = player;
        setUsingMpegts(true);
        player.on('error', () => {
          if (cancelled) return;
          captureResumeTime();
          if (serverCanTransmux && !usingTransmux) {
            setUsingTransmux(true);
          } else if (!triggerCodecFailoverRef.current('MPEG-TS codec decode failed.')) {
            stopBuffering();
            setPlayerError('MPEG-TS decode failed. Open VLC Codec Hub to decode via Client-Side WASM.');
          }
        });
        stopBuffering();
        attemptVideoPlay(video);
      } else {
        if (video.getAttribute('src') !== effectiveMediaUrl) {
          video.src = effectiveMediaUrl;
        }
        attemptVideoPlay(video);
      }
    } else if (isDashUrl) {
      startBuffering(true);
      try {
        const dp = dashjs.MediaPlayer().create();
        dashPlayerRef.current = dp;
        // NuvioTVSmart dashJsEngine settings + adaptive proxy interceptor
        (dp as any).updateSettings?.({
          streaming: {
            buffer: {
              fastSwitchEnabled: true,
              bufferToKeep: 20,
              bufferPruningInterval: 20,
              bufferTimeDefault: 12
            },
            scheduling: {
              scheduleWhilePaused: false
            },
            liveCatchup: {
              enabled: false
            }
          }
        });
        if (effectiveMediaUrl.includes('/api/proxy/') || effectiveMediaUrl.includes('/proxy/')) {
          (dp as any).addRequestInterceptor?.((request: any) => {
            if (request?.url) {
              request.url = routeAdaptiveProxyRequest(request.url, effectiveMediaUrl);
            }
            return Promise.resolve(request);
          });
        }
        dp.initialize(video, effectiveMediaUrl, true);
        dp.on(dashjs.MediaPlayer.events.CAN_PLAY, () => {
          stopBuffering();
          if (resumeAtRef.current > 2 && videoRef.current) {
            try {
              videoRef.current.currentTime = resumeAtRef.current;
            } catch {}
            resumeAtRef.current = 0;
          }
          setIsPlaying(true);
        });
        dp.on(dashjs.MediaPlayer.events.ERROR, (e: any) => {
          console.error('[NuvioPlayback] DASH error:', e);
          captureResumeTime();
          if (!usingProxy && effectiveMediaUrl && !effectiveMediaUrl.includes('/api/proxy')) {
            setUsingProxy(true);
            return;
          }
          if (serverCanTransmux && !usingTransmux) {
            setUsingTransmux(true);
            return;
          }
          const errDetail = String(e?.error?.message || e?.error || 'DASH codec decode error');
          if (!triggerCodecFailoverRef.current(errDetail)) {
            stopBuffering();
            setPlayerError('DASH stream playback error. Try another server.');
          }
        });
      } catch (err) {
        console.error('[NuvioPlayback] DASH init failure:', err);
        stopBuffering();
        setPlayerError('Failed to initialize DASH player.');
      }
    } else if (isHlsUrl && Hls.isSupported()) {
      startBuffering(true);
      const isTransmuxHls = effectiveMediaUrl.includes('/api/proxy/transmux-hls');
      const ChunkLoaderClass = createHlsChunkLoaderClass(Hls, { isServerlessBackend });
      const initialStartPos = resumeAtRef.current > 2 ? resumeAtRef.current : -1;
      const reqHeaders = (stream.headers || stream.behaviorHints?.proxyHeaders?.request || {}) as Record<string, string>;
      const hls = new Hls(
        buildNuvioHlsConfig({
          isTransmuxHls,
          initialStartPosition: initialStartPos,
          loaderClass: ChunkLoaderClass,
          requestHeaders: reqHeaders
        })
      );
      const bufferMonitor = createHlsBufferMonitor();

      hlsRef.current = hls;
      hls.on(Hls.Events.MEDIA_ATTACHED, () => {
        if (cancelled) return;
        try {
          hls.loadSource(effectiveMediaUrl);
        } catch (err) {
          console.warn('[NuvioPlayback] HLS loadSource error:', err);
        }
      });
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
        stopBuffering();
        // NuvioTVSmart contract: let adaptive bitrate sample network bandwidth first before raising quality
        try {
          hls.startLevel = -1;
        } catch {}
        try {
          hls.startLoad(initialStartPos);
        } catch {}
        if (Array.isArray(data?.levels) && data.levels.length > 1) {
          setHlsLevels(
            data.levels.map((lvl, idx) => ({
              index: idx,
              label: lvl.height ? `${lvl.height}p` : lvl.bitrate ? `${Math.round(lvl.bitrate / 1000)}k` : `Level ${idx + 1}`,
              bitrate: lvl.bitrate
            }))
          );
          setActiveHlsLevel(hls.currentLevel);
        } else {
          setHlsLevels([]);
        }
        const totalHlsDur = (data as any)?.levels?.[0]?.details?.totalduration;
        if (Number.isFinite(totalHlsDur) && totalHlsDur > 0) {
          hlsTotalDurationRef.current = Math.max(hlsTotalDurationRef.current, totalHlsDur);
          knownDurationRef.current = Math.max(knownDurationRef.current, totalHlsDur);
          setDuration(prev =>
            Number.isFinite(prev) && prev > totalHlsDur * 0.5 ? prev : totalHlsDur
          );
        }

        // Check HLS manifest video/audio codecs for Dolby Vision / AC-3 / E-AC-3 unsupported on Android WebView
        if (!isTransmuxHls && serverCanTransmux) {
          const levels = Array.isArray(data?.levels) ? data.levels : [];
          const hasDoViLevel =
            levels.length > 0 &&
            levels.every(l => isDolbyVisionCodecString((l as any).videoCodec || (l as any).codecSet)) &&
            !browserDolbySupport.dolbyVision;
          if (hasDoViLevel) {
            const pos = captureResumeTime();
            prepareContinuousTransmuxResume(pos);
            setForceTranscodeVideo(true);
            setDolbyTransmuxReason('HLS Dolby Vision -> 8-bit H.264/AAC');
            hls.destroy();
            setUsingTransmux(true);
            return;
          }

          const tracks = Array.isArray((data as any)?.audioTracks) ? (data as any).audioTracks : hls.audioTracks || [];
          const levelAudioCodecs = levels.map(l => String((l as any).audioCodec || '').toLowerCase()).filter(Boolean);
          const allLevelsDolbyAudio =
            levelAudioCodecs.length > 0 &&
            levelAudioCodecs.every(c => isDolbyAudioCodecString(c)) &&
            !browserDolbySupport.eac3 &&
            !browserDolbySupport.ac3;

          if (tracks.length > 0) {
            const nonDolbyTrack = tracks.find((t: any) => !isDolbyAudioCodecString(t.audioCodec));
            const currentAudioObj = tracks[hls.audioTrack >= 0 ? hls.audioTrack : 0];
            if (currentAudioObj && isDolbyAudioCodecString(currentAudioObj.audioCodec)) {
              const needsTransmuxAudio =
                (currentAudioObj.audioCodec?.toLowerCase().includes('ac-3') ? !browserDolbySupport.ac3 : !browserDolbySupport.eac3);
              if (needsTransmuxAudio) {
                if (nonDolbyTrack && typeof nonDolbyTrack.id === 'number') {
                  try {
                    hls.audioTrack = nonDolbyTrack.id;
                  } catch {}
                } else {
                  const pos = captureResumeTime();
                  prepareContinuousTransmuxResume(pos);
                  setDolbyTransmuxReason('HLS Dolby Audio -> Stereo AAC');
                  hls.destroy();
                  setUsingTransmux(true);
                  return;
                }
              }
            }
          } else if (allLevelsDolbyAudio) {
            const pos = captureResumeTime();
            prepareContinuousTransmuxResume(pos);
            setDolbyTransmuxReason('HLS Dolby Audio -> Stereo AAC');
            hls.destroy();
            setUsingTransmux(true);
            return;
          }
        }

        if (resumeAtRef.current > 2) {
          if (video.readyState >= 1 && Math.abs(video.currentTime - resumeAtRef.current) > 1.5) {
            try {
              video.currentTime = resumeAtRef.current;
            } catch {}
            resumeAtRef.current = 0;
          } else if (video.readyState >= 1) {
            resumeAtRef.current = 0;
          }
        }
        video.volume = volume / 100;
        video.playbackRate = playbackRate;
        attemptVideoPlay(video);
      });

      hls.on(Hls.Events.LEVEL_LOADED, (_event, data) => {
        const totalDur = data?.details?.totalduration;
        if (Number.isFinite(totalDur) && totalDur > 0) {
          // Ignore anomalous 1-segment fallback durations when full VOD duration is already known
          if (hlsTotalDurationRef.current > 60 && totalDur < hlsTotalDurationRef.current * 0.5) {
            return;
          }
          hlsTotalDurationRef.current = totalDur;
          knownDurationRef.current = Math.max(knownDurationRef.current, totalDur);
          setDuration(totalDur);
        }
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
        if (hls.autoLevelEnabled) {
          setActiveHlsLevel(-1);
        } else if (typeof data?.level === 'number') {
          setActiveHlsLevel(data.level);
        }
      });

      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, (_event, data) => {
        if (Array.isArray(data?.audioTracks) && data.audioTracks.length > 0) {
          setHlsAudioTracks(
            data.audioTracks.map((t, idx) => ({
              id: typeof t.id === 'number' ? t.id : idx,
              name: t.name,
              lang: t.lang,
              audioCodec: (t as any).audioCodec
            }))
          );
          if (typeof hls.audioTrack === 'number' && hls.audioTrack >= 0) {
            setSelectedAudioTrackId(`hls-audio-${hls.audioTrack}`);
          }

          if (!isTransmuxHls && serverCanTransmux) {
            const nonDolby = data.audioTracks.find((t: any) => !isDolbyAudioCodecString(t.audioCodec));
            const activeTrack = data.audioTracks[hls.audioTrack >= 0 ? hls.audioTrack : 0] as any;
            if (activeTrack && isDolbyAudioCodecString(activeTrack.audioCodec)) {
              const codecLower = String(activeTrack.audioCodec || '').toLowerCase();
              const unsupported = codecLower.includes('ac-3') ? !browserDolbySupport.ac3 : !browserDolbySupport.eac3;
              if (unsupported) {
                if (nonDolby && typeof nonDolby.id === 'number') {
                  try {
                    hls.audioTrack = nonDolby.id;
                    setSelectedAudioTrackId(`hls-audio-${nonDolby.id}`);
                  } catch {}
                } else {
                  const pos = captureResumeTime();
                  prepareContinuousTransmuxResume(pos);
                  setDolbyTransmuxReason('HLS Dolby Audio -> Stereo AAC');
                  hls.destroy();
                  setUsingTransmux(true);
                  return;
                }
              }
            }
          }
        }
      });

      hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, (_event, data) => {
        if (data.subtitleTracks && data.subtitleTracks.length > 0) {
          const tracks = data.subtitleTracks
            .filter(t => Boolean(t.url))
            .map((t, idx) => ({
              id: `hls-embedded-sub-${idx}`,
              label: `${t.name || t.lang || `Subtitle ${idx + 1}`} · Embedded`,
              lang: t.lang || 'en',
              url: t.url
            }));
          try {
            hls.subtitleTrack = -1;
          } catch {}
          setHlsSubtitles(tracks);
        }
      });

      let mediaRecoveryAttempts = 0;
      let networkRecoveryAttempts = 0;

      hls.on(Hls.Events.BUFFER_CODECS, (_event, data) => {
        bufferMonitor.onBufferCodecs(data as any);
      });

      hls.on(Hls.Events.BUFFER_APPENDED, (_event, data) => {
        bufferMonitor.onBufferAppended(data as any);
      });

      hls.on(Hls.Events.FRAG_BUFFERED, (_event, data) => {
        networkRecoveryAttempts = 0;
        const fragStartPts = Number((data as any)?.frag?.startPTS);
        const fragStart = Number((data as any)?.frag?.start);
        if (Number.isFinite(fragStartPts) && Number.isFinite(fragStart)) {
          const origin = fragStartPts - fragStart;
          if (Math.abs(origin) > 0.05 && Math.abs(hlsPtsOriginRef.current - origin) > 0.05) {
            hlsPtsOriginRef.current = origin > 0 ? origin : 0;
          }
        }
        const status = bufferMonitor.onFragBuffered(data as any);
        if (status.videoNotBuffered && !isTransmuxHls && serverCanTransmux) {
          console.warn('[NuvioPlayback] HLS audio/fragments buffering without video frames; escalating to transmux.');
          const pos = captureResumeTime();
          prepareContinuousTransmuxResume(pos);
          setDolbyTransmuxReason('HLS Video Codec Fallback -> H.264/AAC');
          hls.destroy();
          setUsingTransmux(true);
        }
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (cancelled) return;
        const respStatus = Number((data as any)?.response?.code || (data as any)?.networkDetails?.status || 0);

        // NuvioTVSmart fast-fail on 416 (Range Not Satisfiable): reload at current/seeked position instead of resetting to 0
        if (!data.fatal && respStatus === 416 && data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          if (!hls416RetryRef.current.retried) {
            hls416RetryRef.current.retried = true;
            const resumePos = captureResumeTime();
            try {
              hls.startLoad(video.currentTime > 2 ? -1 : resumePos > 2 ? resumePos : 0);
              return;
            } catch {}
          }
        }

        if (
          isTransmuxHls &&
          data.fatal &&
          (respStatus === 503 ||
            respStatus === 504 ||
            respStatus === 502 ||
            respStatus === 422 ||
            data.details === Hls.ErrorDetails.MANIFEST_PARSING_ERROR)
        ) {
          captureResumeTime();
          if (
            !isServerlessBackend &&
            !forceContinuousTransmux &&
            respStatus !== 503 &&
            !transmuxModeFallbackTriedRef.current.toContinuous
          ) {
            transmuxModeFallbackTriedRef.current.toContinuous = true;
            setTransmuxStartOffset(Math.floor(resumeAtRef.current || 0));
            setPreferSegmentedHls(false);
            setForceContinuousTransmux(true);
            hls.destroy();
            return;
          }
          if (respStatus === 503) setServerCanTransmux(false);
          setUsingTransmux(false);
          setUsingProxy(true);
          hls.destroy();
          return;
        }
        if (
          data.type === Hls.ErrorTypes.NETWORK_ERROR &&
          (respStatus === 403 || respStatus === 429)
        ) {
          let errMessage = 'Upstream media host denied or rate-limited this stream. Switch to another source.';
          try {
            const rawResp = (data as any)?.response?.data || (data as any)?.response?.text;
            const parsed = typeof rawResp === 'string' ? JSON.parse(rawResp) : rawResp;
            if (parsed?.error) errMessage = parsed.error;
          } catch {}
          setPlayerError(errMessage);
          hls.destroy();
          stopBuffering();
          return;
        }

        // Codec incompatibility in HLS (typically E-AC-3 / AC-3 / Dolby Vision in Android WebView MSE)
        const isCodecError =
          data.details === Hls.ErrorDetails.BUFFER_ADD_CODEC_ERROR ||
          data.details === Hls.ErrorDetails.BUFFER_INCOMPATIBLE_CODECS_ERROR ||
          data.details === Hls.ErrorDetails.MANIFEST_INCOMPATIBLE_CODECS_ERROR;
        if (!isTransmuxHls && isCodecError && serverCanTransmux) {
          const pos = captureResumeTime();
          prepareContinuousTransmuxResume(pos);
          const errCodec = String((data as any)?.mimeType || (data as any)?.err?.message || '');
          if (isDolbyVisionCodecString(errCodec)) {
            setForceTranscodeVideo(true);
            setDolbyTransmuxReason('HLS Dolby Vision -> 8-bit H.264/AAC');
          } else {
            setDolbyTransmuxReason('Unsupported HLS Audio/Video Codec -> AAC/H.264');
          }
          hls.destroy();
          setUsingTransmux(true);
          return;
        }

        if (
          !isTransmuxHls &&
          data.fatal &&
          data.details === Hls.ErrorDetails.MANIFEST_PARSING_ERROR &&
          !forceProgressive
        ) {
          captureResumeTime();
          setForceProgressive(true);
          hls.destroy();
          return;
        }
        if (data.fatal) {
          captureResumeTime();
          switch (data.type) {
            case Hls.ErrorTypes.NETWORK_ERROR:
              if (respStatus === 416 && !hls416RetryRef.current.retried) {
                hls416RetryRef.current.retried = true;
                const resumePos = captureResumeTime();
                try {
                  hls.startLoad(video.currentTime > 2 ? -1 : resumePos > 2 ? resumePos : 0);
                  return;
                } catch {}
              }
              if (!isTerminalHlsHttpStatus(respStatus) && networkRecoveryAttempts < HLS_MAX_NETWORK_RECOVERY_ATTEMPTS) {
                networkRecoveryAttempts += 1;
                setTimeout(() => {
                  if (cancelled || hlsRef.current !== hls) return;
                  try {
                    hls.stopLoad();
                    const pos = resumeAtRef.current;
                    hls.startLoad(video.currentTime > 2 ? -1 : pos > 2 ? pos : -1);
                  } catch {}
                }, HLS_NETWORK_RECOVERY_DELAY_MS);
                return;
              }
              if (!usingProxy && !effectiveMediaUrl.includes('/api/proxy')) {
                console.log('[NuvioPlayback] HLS network/CORS error. Auto-fallback to Pineapple stream proxy.');
                setUsingProxy(true);
              } else {
                setPlayerError(
                  respStatus
                    ? `Stream unavailable (HTTP ${respStatus}). Switch to another source.`
                    : 'Stream network error. Provider may be geo-restricted or expired.'
                );
                stopBuffering();
              }
              break;
            case Hls.ErrorTypes.MEDIA_ERROR:
              if (mediaRecoveryAttempts < 1) {
                mediaRecoveryAttempts += 1;
                hls.recoverMediaError();
              } else if (!isTransmuxHls && serverCanTransmux) {
                const pos = captureResumeTime();
                prepareContinuousTransmuxResume(pos);
                hls.destroy();
                playbackManagerRef.current.onPlaybackError(true);
                setEngineFailoverState(playbackManagerRef.current.getState());
                setDolbyTransmuxReason('HLS Codec Failover -> libmpv / FFmpeg');
                setUsingTransmux(true);
              } else {
                hls.destroy();
                if (!triggerCodecFailoverRef.current('Unable to decode HLS media stream.')) {
                  setPlayerError('Unable to decode HLS media stream. Open VLC Codec Hub for Client-Side WASM decode.');
                  stopBuffering();
                }
              }
              break;
            default:
              hls.destroy();
              if (!triggerCodecFailoverRef.current('Unable to decode video stream.')) {
                setPlayerError('Unable to decode video stream. Open VLC Codec Hub for Client-Side WASM decode.');
                stopBuffering();
              }
              break;
          }
        }
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl') && isHlsUrl) {
      // Native Safari/iOS HLS
      if (video.getAttribute('src') !== effectiveMediaUrl) {
        video.src = effectiveMediaUrl;
      }
      attemptVideoPlay(video);
    } else {
      // Standard MP4 / WebM / WASM Blob progressive video
      if (video.getAttribute('src') !== effectiveMediaUrl) {
        video.src = effectiveMediaUrl;
      }
      attemptVideoPlay(video);
    }

    return () => {
      cancelled = true;
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      if (dashPlayerRef.current) {
        dashPlayerRef.current.destroy();
        dashPlayerRef.current = null;
      }
      if (mpegtsPlayerRef.current) {
        try {
          mpegtsPlayerRef.current.pause();
          mpegtsPlayerRef.current.unload();
          mpegtsPlayerRef.current.detachMediaElement();
          mpegtsPlayerRef.current.destroy();
        } catch {}
        mpegtsPlayerRef.current = null;
      }
    };
  }, [
    effectiveMediaUrl,
    isDirectVideo,
    engine,
    stream.isHls,
    stream.isDash,
    usingProxy,
    usingTransmux,
    forceProgressive,
    wasmBlobUrl,
    serverCanTransmux
  ]);

  const emitProgressIfAllowed = useCallback((positionSec: number, durationSec: number, force = false) => {
    if (!onProgressUpdate || !Number.isFinite(durationSec) || durationSec <= 0) return;
    const streamKey = String(stream?.id || stream?.url || stream?.directUrl || '');
    const nowMs = Date.now();
    const prev = lastProgressEmitRef.current;
    const sameStream = prev.streamKey === streamKey;
    if (
      !sameStream ||
      shouldEmitProgressUpdate({
        nowMs,
        lastEmitMs: sameStream ? prev.atMs : 0,
        positionSeconds: positionSec,
        durationSeconds: durationSec,
        lastPositionSeconds: sameStream ? prev.posSec : 0,
        force
      })
    ) {
      lastProgressEmitRef.current = {
        atMs: nowMs,
        posSec: positionSec,
        streamKey
      };
      const pct = Math.min(100, Math.max(0, Math.round((positionSec / durationSec) * 100)));
      onProgressUpdate(Math.round(positionSec), Math.round(durationSec), pct);
    }
  }, [onProgressUpdate, stream?.id, stream?.url, stream?.directUrl]);

  const loadSegmentedHlsSubtitlesAround = useCallback((positionSec: number) => {
    const manifest = hlsSubManifestRef.current;
    if (!manifest || manifest.trackId !== activeSubtitleId || manifest.segments.length === 0) return;
    const needed = manifest.segments.filter(
      s => !s.fetched && s.end >= Math.max(0, positionSec - 15) && s.start <= positionSec + 180
    );
    if (needed.length === 0) return;
    needed.forEach(s => {
      s.fetched = true;
    });
    const ptsOrigin = manifest.isEmbedded ? 0 : hlsPtsOriginRef.current;
    Promise.allSettled(
      needed.map(async seg => {
        const sr = await apiFetch(seg.url);
        return sr.ok ? parseWebVttCues(await sr.text(), { videoPtsOriginSec: ptsOrigin }) : [];
      })
    ).then(results => {
      const extra: Array<{ start: number; end: number; text: string }> = [];
      for (const r of results) {
        if (r.status === 'fulfilled') extra.push(...r.value);
      }
      if (extra.length === 0) return;
      setParsedSubtitleCues(prev => {
        const seen = new Set(prev.map(c => `${c.start.toFixed(2)}|${c.end.toFixed(2)}|${c.text}`));
        const merged = [...prev];
        let added = false;
        for (const cue of extra) {
          const k = `${cue.start.toFixed(2)}|${cue.end.toFixed(2)}|${cue.text}`;
          if (!seen.has(k)) {
            seen.add(k);
            merged.push(cue);
            added = true;
          }
        }
        if (!added) return prev;
        merged.sort((a, b) => a.start - b.start);
        return merged;
      });
    });
  }, [activeSubtitleId]);

  // Handle native video time and buffering updates
  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (video && !video.paused && !video.ended && video.readyState >= 2) {
      if (playerError || visiblePlayerError) {
        setPlayerError(null);
        setVisiblePlayerError(null);
      }
    }
    if (!video) return;
    if (video.readyState >= 3 && !video.seeking) {
      if (video.currentTime > 0) {
        hasPresentedFrameRef.current = true;
        setHasPresentedFrame(prev => (prev ? prev : true));
      }
      stopBuffering();
    }
    const rawBufEnd =
      video.buffered.length > 0
        ? (() => {
            try {
              return video.buffered.end(video.buffered.length - 1);
            } catch {
              return 0;
            }
          })()
        : 0;
    const isContinuous = effectiveMediaUrl.includes('/api/proxy/transmux?');
    // VLC A-B Loop enforcement
    if (loopA !== null && loopB !== null && loopB > loopA) {
      const liveForLoop = (isContinuous ? transmuxStartOffset : 0) + (Number.isFinite(video.currentTime) ? video.currentTime : 0);
      if (liveForLoop >= loopB) {
        if (isContinuous) {
          setTransmuxStartOffset(Math.floor(loopA));
          setCurrentTime(loopA);
        } else {
          video.currentTime = loopA;
        }
      }
    }
    const isHlsActive =
      Boolean(hlsRef.current) ||
      effectiveMediaUrl.includes('.m3u8') ||
      effectiveMediaUrl.includes('/api/proxy/transmux-hls');
    const bestKnownDuration = Math.max(
      knownDurationRef.current,
      hlsTotalDurationRef.current
    );
    const metrics = resolveEffectivePlaybackMetrics({
      rawCurrentTime: video.currentTime,
      rawDuration: video.duration,
      rawBufferedEnd: rawBufEnd,
      transmuxStartOffset,
      probedDuration,
      knownDuration: bestKnownDuration,
      expectedDuration: expectedDurationSec,
      isContinuousTransmux: isContinuous,
      isHls: isHlsActive,
      readyState: video.readyState
    });

    if (metrics.isAuthoritativeDuration && metrics.duration > 0) {
      knownDurationRef.current = Math.max(knownDurationRef.current, metrics.duration);
    }
    if (
      pendingSeekRef.current &&
      !video.seeking &&
      video.readyState >= 2 &&
      (Math.abs(metrics.currentTime - pendingSeekRef.current.targetSec) <= 4 ||
        Date.now() - pendingSeekRef.current.setAtMs > 12_000)
    ) {
      pendingSeekRef.current = null;
    }

    if (hlsSubManifestRef.current) {
      loadSegmentedHlsSubtitlesAround(metrics.currentTime);
    }

    const prevUiDuration = lastUiTickRef.current.duration;
    const durationChanged = Math.abs(metrics.duration - prevUiDuration) >= 1;
    if (
      shouldUpdatePlayerUiTick({
        prevTime: lastUiTickRef.current.time,
        nextTime: metrics.currentTime,
        prevBuffered: lastUiTickRef.current.buffered,
        nextBuffered: metrics.bufferedEnd,
        force: isSeekingTimelineRef.current || durationChanged
      })
    ) {
      lastUiTickRef.current = {
        time: metrics.currentTime,
        buffered: metrics.bufferedEnd,
        duration: metrics.duration
      };
      setCurrentTime(metrics.currentTime);
      if (durationChanged || prevUiDuration === 0) {
        setDuration(metrics.duration);
      }
      if (rawBufEnd > 0 || isContinuous) {
        setBufferedEnd(metrics.bufferedEnd);
      }
    }

    if (metrics.isAuthoritativeDuration && metrics.duration > 0) {
      emitProgressIfAllowed(metrics.currentTime, metrics.duration, false);
    }
  };

  const handleVideoError = () => {
    const v = videoRef.current;
    if (!v || !effectiveMediaUrl || !isDirectVideo) return;
    const isCont = effectiveMediaUrl.includes('/api/proxy/transmux?');
    const pos = resolveResumePositionSeconds({
      rawCurrentTime: v.currentTime || 0,
      transmuxStartOffset,
      isContinuousTransmux: isCont,
      pendingSeekTargetSec: pendingSeekRef.current?.targetSec,
      pendingSeekAgeMs: pendingSeekRef.current ? Date.now() - pendingSeekRef.current.setAtMs : undefined,
      lastUiTimeSec: lastUiTickRef.current.time
    });
    if (pos > 2) resumeAtRef.current = pos;

    if (!usingTransmux && !pixeldrainForceProxy && effectiveMediaUrl.startsWith('https://pixeldrain.com/api/file/')) {
      setPixeldrainForceProxy(true);
      startBuffering(true);
      return;
    }

    if (!usingTransmux && effectiveMediaUrl.includes('/api/proxy/pixeldrain/')) {
      void (async () => {
        try {
          const checkRes = await apiFetch(effectiveMediaUrl, {
            headers: { Range: 'bytes=0-0' }
          });
          if (!checkRes.ok && (checkRes.status === 403 || checkRes.status === 429 || checkRes.status === 404)) {
            const errJson = await checkRes.json().catch(() => null);
            setPlayerError(
              errJson?.error || 'Pixeldrain temporarily blocked or rate-limited this file. Switch to another server.'
            );
            stopBuffering();
            return;
          }
        } catch {}
        if (serverCanTransmux && playableUrl && !playableUrl.includes('.m3u8') && !playableUrl.includes('.mpd')) {
          if (pos > 2 && !isServerlessBackend && !preferSegmentedHls) {
            setTransmuxStartOffset(Math.floor(pos));
          }
          setUsingTransmux(true);
          startBuffering(true);
        } else if (!triggerCodecFailoverRef.current('Video decode failed.')) {
          setPlayerError('Video decode failed. Open VLC Codec Hub to decode via Client-Side WASM.');
          stopBuffering();
        }
      })();
      return;
    }

    if (!usingProxy && effectiveMediaUrl && !effectiveMediaUrl.includes('/api/proxy') && !effectiveMediaUrl.includes('/api/torrent')) {
      console.log('[StreamVideoPlayer] Video element error. Switching to streaming proxy.');
      setUsingProxy(true);
    } else if (serverCanTransmux && !usingTransmux && playableUrl && !playableUrl.includes('.mpd')) {
      console.log('[StreamVideoPlayer] Video decode error. Switching to FFmpeg browser compatibility transmux.');
      if (pos > 2 && !isServerlessBackend && !preferSegmentedHls) {
        setTransmuxStartOffset(Math.floor(pos));
      }
      setUsingTransmux(true);
      startBuffering(true);
    } else if (
      serverCanTransmux &&
      usingTransmux &&
      effectiveMediaUrl.includes('/api/proxy/transmux?')
    ) {
      if (!isServerlessBackend && !transmuxModeFallbackTriedRef.current.toHls) {
        // Immediately promote continuous pipe failures to segmented HLS transmux without spawning a second continuous FFmpeg process
        transmuxModeFallbackTriedRef.current.toHls = true;
        if (pos > 2) resumeAtRef.current = pos;
        setForceContinuousTransmux(false);
        setPreferSegmentedHls(true);
        startBuffering(true);
      } else if (!triggerCodecFailoverRef.current('Video playback decode error.')) {
        setPlayerError('Video playback error. Open VLC Codec Hub to decode in-browser with WASM FFmpeg.');
        stopBuffering();
      }
    } else if (!triggerCodecFailoverRef.current('Video playback decode error.')) {
      setPlayerError('Video playback error. Open VLC Codec Hub to decode in-browser with WASM FFmpeg.');
      stopBuffering();
    }
  };

  const resetHideControlsTimer = useCallback(() => {
    setShowPauseIdleOverlay(false);
    setShowControls(true);
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    controlsTimeoutRef.current = setTimeout(() => {
      if (isPlaying && !activeMenu && !isDrawerOpen && !isSeekingTimeline) {
        setShowControls(false);
      }
    }, 2800);
  }, [isPlaying, activeMenu, isDrawerOpen, isSeekingTimeline]);

  const showLockHudTemporarily = useCallback((forceShow?: boolean) => {
    if (lockHudTimerRef.current) {
      clearTimeout(lockHudTimerRef.current);
      lockHudTimerRef.current = null;
    }
    setIsLockHudVisible(prev => {
      const next = typeof forceShow === 'boolean' ? forceShow : !prev;
      if (next) {
        lockHudTimerRef.current = setTimeout(() => {
          setIsLockHudVisible(false);
          lockHudTimerRef.current = null;
        }, 3200);
      }
      return next;
    });
  }, []);

  const handleContainerMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (isScreenLocked) return;
      if (Date.now() - lastTouchAtRef.current < 750) return;
      const dx = Math.abs(e.clientX - lastMousePosRef.current.x);
      const dy = Math.abs(e.clientY - lastMousePosRef.current.y);
      if (lastMousePosRef.current.x >= 0 && dx < 4 && dy < 4) return;
      lastMousePosRef.current = { x: e.clientX, y: e.clientY };
      resetHideControlsTimer();
    },
    [isScreenLocked, resetHideControlsTimer]
  );

  useEffect(() => {
    if (isScreenLocked) return;
    if (!isPlaying || activeMenu || isDrawerOpen || isSeekingTimeline) {
      setShowControls(true);
      if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    } else {
      resetHideControlsTimer();
    }
  }, [isScreenLocked, isPlaying, activeMenu, isDrawerOpen, isSeekingTimeline, resetHideControlsTimer]);

  const handleTogglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (autoplayMuted && video.muted) {
      video.muted = false;
      setIsMuted(false);
      setAutoplayMuted(false);
    }
    if (video.paused) {
      video.play().then(() => setIsPlaying(true)).catch(() => {});
    } else {
      video.pause();
      setIsPlaying(false);
    }
    resetHideControlsTimer();
  }, [autoplayMuted, resetHideControlsTimer]);

  const handleToggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setIsMuted(video.muted);
    setAutoplayMuted(false);
    triggerVolumeOsd();
  }, [triggerVolumeOsd]);

  const seekToSeconds = useCallback((target: number) => {
    const video = videoRef.current;
    if (!video) return;
    const effectiveDur = Math.max(
      Number.isFinite(duration) && duration > 0 ? duration : 0,
      probedDuration,
      knownDurationRef.current,
      hlsTotalDurationRef.current
    );
    const clampedTarget = clampSeekTargetSeconds(target, effectiveDur);
    pendingSeekRef.current = { targetSec: clampedTarget, setAtMs: Date.now() };
    if (effectiveMediaUrl.includes('/api/proxy/transmux?')) {
      resumeAtRef.current = 0;
      setTransmuxStartOffset(Math.floor(clampedTarget));
      setCurrentTime(clampedTarget);
      startBuffering(true);
    } else {
      if (video.readyState < 1) {
        resumeAtRef.current = clampedTarget;
      } else {
        try {
          video.currentTime = clampedTarget;
        } catch {
          resumeAtRef.current = clampedTarget;
        }
      }
      setCurrentTime(clampedTarget);
    }
    if (hlsSubManifestRef.current) {
      loadSegmentedHlsSubtitlesAround(clampedTarget);
    }
  }, [duration, probedDuration, effectiveMediaUrl, loadSegmentedHlsSubtitlesAround]);

  const handleToggleFullscreen = useCallback(async () => {
    const doc = document as any;
    const fsEl = doc.fullscreenElement || doc.webkitFullscreenElement || doc.mozFullScreenElement;

    if (!isFullscreen && !fsEl) {
      const el = containerRef.current as any;
      if (el) {
        const reqFs =
          el.requestFullscreen ||
          el.webkitRequestFullscreen ||
          el.mozRequestFullScreen ||
          el.msRequestFullscreen;
        if (reqFs) {
          try {
            await reqFs.call(el);
            setIsFullscreen(true);
            await enterImmersiveFullscreen();
            try {
              await (screen.orientation as any)?.lock?.('landscape');
            } catch {}
            return;
          } catch {}
        }
      }
      const videoEl = videoRef.current as any;
      if (videoEl?.webkitEnterFullscreen) {
        try {
          videoEl.webkitEnterFullscreen();
          return;
        } catch {}
      }
      setIsFullscreen(true);
      await enterImmersiveFullscreen();
    } else {
      if (fsEl) {
        const exitFn =
          doc.exitFullscreen ||
          doc.webkitExitFullscreen ||
          doc.mozCancelFullScreen ||
          doc.msExitFullscreen;
        try {
          await exitFn?.call(doc);
        } catch {}
      }
      await exitImmersiveFullscreen();
      try {
        (screen.orientation as any)?.unlock?.();
      } catch {}
      setIsFullscreen(false);
    }
  }, [isFullscreen]);

  const handleBackClick = useCallback(() => {
    try {
      const doc = document as any;
      if (doc.fullscreenElement || doc.webkitFullscreenElement || doc.mozFullScreenElement || doc.msFullscreenElement) {
        const exitFn =
          doc.exitFullscreen ||
          doc.webkitExitFullscreen ||
          doc.mozCancelFullScreen ||
          doc.msExitFullscreen;
        if (typeof exitFn === 'function') {
          Promise.resolve(exitFn.call(doc)).catch(() => {});
        }
      }
      void exitImmersiveFullscreen();
      (screen.orientation as any)?.unlock?.();
    } catch {}
    setIsFullscreen(false);
    onClose?.();
  }, [onClose]);

  const handleCycleVideoScale = useCallback(() => {
    setVideoScale(prev => cycleVideoScale(prev));
  }, []);

  // Stremio-style 2x hold helpers for pointer & Space key
  const startSpeedHold = useCallback(() => {
    const video = videoRef.current;
    if (!video || !isDirectVideo || video.paused) return;
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    holdTriggeredRef.current = false;
    holdTimerRef.current = setTimeout(() => {
      holdTriggeredRef.current = true;
      rateBeforeHoldRef.current = playbackRate;
      video.playbackRate = 2;
      setIsSpeedBoostHeld(true);
    }, 420);
  }, [isDirectVideo, playbackRate]);

  const stopSpeedHold = useCallback(() => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (holdTriggeredRef.current) {
      const prevRate = rateBeforeHoldRef.current || 1;
      if (videoRef.current) videoRef.current.playbackRate = prevRate;
      setIsSpeedBoostHeld(false);
    }
  }, []);

  const latestPlayerContextRef = useRef({
    isFullscreen,
    activeMenu,
    isDrawerOpen,
    onClose,
    volume,
    currentTime,
    duration,
    probedDuration,
    transmuxStartOffset,
    effectiveMediaUrl,
    parsedSubtitleCues,
    activeSubtitleId,
    subtitleDelaySec,
    handleTogglePlay,
    handleToggleMute,
    handleToggleFullscreen,
    handleCycleVideoScale,
    handleVolumeChange,
    seekToSeconds,
    startSpeedHold,
    stopSpeedHold,
    triggerVolumeOsd,
    triggerSeekOsd,
    resetHideControlsTimer,
    emitProgressIfAllowed,
    handleFrameStep,
    handleCaptureSnapshot,
    skipStepSeconds: nuvioPrefs.skipStepSeconds
  });
  latestPlayerContextRef.current = {
    isFullscreen,
    activeMenu,
    isDrawerOpen,
    onClose,
    volume,
    currentTime,
    duration,
    probedDuration,
    transmuxStartOffset,
    effectiveMediaUrl,
    parsedSubtitleCues,
    activeSubtitleId,
    subtitleDelaySec,
    handleTogglePlay,
    handleToggleMute,
    handleToggleFullscreen,
    handleCycleVideoScale,
    handleVolumeChange,
    seekToSeconds,
    startSpeedHold,
    stopSpeedHold,
    triggerVolumeOsd,
    triggerSeekOsd,
    resetHideControlsTimer,
    emitProgressIfAllowed,
    handleFrameStep,
    handleCaptureSnapshot,
    skipStepSeconds: nuvioPrefs.skipStepSeconds
  };

  useEffect(() => {
    const onFullscreenChange = () => {
      const doc = document as any;
      const active = Boolean(
        doc.fullscreenElement || doc.webkitFullscreenElement || doc.mozFullScreenElement
      );
      setIsFullscreen(active);
      if (active) {
        void enterImmersiveFullscreen();
      } else {
        void exitImmersiveFullscreen();
        try {
          (screen.orientation as any)?.unlock?.();
        } catch {}
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      const ctx = latestPlayerContextRef.current;
      if (e.code === 'Escape') {
        if (ctx.activeMenu) {
          e.preventDefault();
          setActiveMenu(null);
          return;
        }
        if (ctx.isDrawerOpen) {
          e.preventDefault();
          setIsDrawerOpen(false);
          return;
        }
        if (ctx.isFullscreen) {
          const doc = document as any;
          if (!doc.fullscreenElement && !doc.webkitFullscreenElement) {
            setIsFullscreen(false);
            void exitImmersiveFullscreen();
          }
          return;
        }
        if (ctx.onClose) {
          e.preventDefault();
          ctx.onClose();
          return;
        }
      }
      const video = videoRef.current;
      if (!video) return;
      const lower = e.key.toLowerCase();

      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        ctx.startSpeedHold();
        return;
      }
      if (lower === 'k') {
        e.preventDefault();
        ctx.handleTogglePlay();
      } else if (lower === 'f') {
        e.preventDefault();
        void ctx.handleToggleFullscreen();
      } else if (lower === 'm') {
        e.preventDefault();
        ctx.handleToggleMute();
      } else if (lower === 's' && !e.shiftKey) {
        e.preventDefault();
        setActiveMenu(prev => (prev === 'subtitles' ? null : 'subtitles'));
      } else if (lower === 'a') {
        e.preventDefault();
        setActiveMenu(prev => (prev === 'audio' ? null : 'audio'));
      } else if (lower === 'r') {
        e.preventDefault();
        setActiveMenu(prev => (prev === 'speed' ? null : 'speed'));
      } else if (lower === 'd' || lower === 'i') {
        e.preventDefault();
        setActiveMenu(null);
        setIsDrawerOpen(prev => !prev);
      } else if (lower === 'v') {
        e.preventDefault();
        ctx.handleCycleVideoScale();
      } else if (lower === 'arrowright' || lower === 'l') {
        e.preventDefault();
        const now = Date.now();
        const prev = seekRepeatRef.current;
        const count = prev.dir === 1 && now - prev.lastAt < 650 ? prev.count + 1 : 0;
        seekRepeatRef.current = { count, lastAt: now, dir: 1 };
        const step = computeKeyboardSeekStep(count, ctx.skipStepSeconds || 10);
        const isCont = ctx.effectiveMediaUrl.includes('/api/proxy/transmux?');
        const baseCur = isCont
          ? ctx.transmuxStartOffset + (Number.isFinite(video.currentTime) ? video.currentTime : 0)
          : (Number.isFinite(video.currentTime) ? video.currentTime : ctx.currentTime);
        const maxDur = (Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0) || ctx.probedDuration || ctx.duration;
        const target = maxDur > 0 ? Math.min(maxDur, baseCur + step) : baseCur + step;
        ctx.seekToSeconds(target);
        ctx.triggerSeekOsd(step, target);
      } else if (lower === 'arrowleft' || lower === 'j') {
        e.preventDefault();
        const now = Date.now();
        const prev = seekRepeatRef.current;
        const count = prev.dir === -1 && now - prev.lastAt < 650 ? prev.count + 1 : 0;
        seekRepeatRef.current = { count, lastAt: now, dir: -1 };
        const step = computeKeyboardSeekStep(count, ctx.skipStepSeconds || 10);
        const isCont = ctx.effectiveMediaUrl.includes('/api/proxy/transmux?');
        const baseCur = isCont
          ? ctx.transmuxStartOffset + (Number.isFinite(video.currentTime) ? video.currentTime : 0)
          : (Number.isFinite(video.currentTime) ? video.currentTime : ctx.currentTime);
        const target = Math.max(0, baseCur - step);
        ctx.seekToSeconds(target);
        ctx.triggerSeekOsd(-step, target);
      } else if (lower === 'arrowup') {
        e.preventDefault();
        ctx.handleVolumeChange(ctx.volume + 5);
        ctx.triggerVolumeOsd();
      } else if (lower === 'arrowdown') {
        e.preventDefault();
        ctx.handleVolumeChange(ctx.volume - 5);
        ctx.triggerVolumeOsd();
      } else if (lower === 'e' || e.key === '.') {
        e.preventDefault();
        ctx.handleFrameStep(1 / 24);
      } else if (e.key === ',') {
        e.preventDefault();
        ctx.handleFrameStep(-1 / 24);
      } else if (e.shiftKey && lower === 's') {
        e.preventDefault();
        ctx.handleCaptureSnapshot();
      }
      ctx.resetHideControlsTimer();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      const ctx = latestPlayerContextRef.current;
      if (e.code === 'Space') {
        e.preventDefault();
        const wasHeld = holdTriggeredRef.current;
        ctx.stopSpeedHold();
        if (!wasHeld) {
          ctx.handleTogglePlay();
        }
        holdTriggeredRef.current = false;
      }
    };
    const onAppPause = () => {
      const ctx = latestPlayerContextRef.current;
      const v = videoRef.current;
      const isCont = ctx.effectiveMediaUrl.includes('/api/proxy/transmux?');
      const effCur = (isCont ? ctx.transmuxStartOffset : 0) + (v && Number.isFinite(v.currentTime) ? v.currentTime : 0);
      const effDur = (v && Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 0) || ctx.probedDuration || ctx.duration;
      if (effDur > 0 && effCur > 2) {
        ctx.emitProgressIfAllowed(effCur, effDur, true);
      }
    };
    const onNetworkChange = (e: Event) => {
      if ((e as CustomEvent)?.detail?.connected && hlsRef.current) {
        try {
          hlsRef.current.startLoad();
        } catch {}
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('webkitfullscreenchange', onFullscreenChange);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('pineapple-app-pause', onAppPause);
    window.addEventListener('pineapple-network-change', onNetworkChange);
    const unregisterBack = registerAndroidBackHandler(() => {
      const ctx = latestPlayerContextRef.current;
      if (ctx.activeMenu) {
        setActiveMenu(null);
        return true;
      }
      if (ctx.isDrawerOpen) {
        setIsDrawerOpen(false);
        return true;
      }
      if (ctx.isFullscreen) {
        void ctx.handleToggleFullscreen();
        return true;
      }
      return false;
    });
    return () => {
      unregisterBack();
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pineapple-app-pause', onAppPause);
      window.removeEventListener('pineapple-network-change', onNetworkChange);
    };
  }, []);

  useEffect(() => {
    return () => {
      void exoSessionRef.current?.stop();
      exoSessionRef.current = null;
      void exitImmersiveFullscreen();
    };
  }, []);

  // Always unwrap server proxy/transmux URLs so VLC, Kodi, and Copy Link receive the direct raw upstream URL
  const externalStreamUrl = useMemo(() => {
    return unwrapExternalStreamUrl(stream.directUrl || stream.url || playableUrl || '');
  }, [stream.directUrl, stream.url, playableUrl]);

  // Fetch multi-addon subtitles (OpenSubtitles, SubDL, PenguPlay, etc.) for inline playback
  useEffect(() => {
    let mounted = true;
    setAddonSubtitles([]);
    setHlsSubtitles([]);
    setActiveSubtitleId('off');
    setParsedSubtitleCues([]);
    setCurrentSubtitleText(null);
    failedSubIdsRef.current.clear();
    subFallbackCountRef.current = 0;
    hlsPtsOriginRef.current = 0;

    const rawId = stream.imdbId || (stream.tmdbId ? `tmdb-${stream.season ? 'tv' : 'movie'}-${stream.tmdbId}` : '');
    if (!rawId) return;

    const type: 'movie' | 'tv' = stream.season ? 'tv' : 'movie';
    api
      .resolveAddonSubtitles(type, rawId, stream.season, stream.episode, stream.imdbId, stream.tmdbId)
      .then(subs => {
        if (!mounted || !Array.isArray(subs) || subs.length === 0) return;
        setAddonSubtitles(
          subs.map((s, idx) => ({
            id: s.id || `inline-addon-sub-${idx}`,
            label: s.label || s.lang || `Subtitle ${idx + 1}`,
            lang: s.lang || 'en',
            url: s.url,
            source: s.source
          }))
        );
      })
      .catch(() => {});

    return () => {
      mounted = false;
    };
  }, [stream.id, stream.imdbId, stream.tmdbId, stream.season, stream.episode]);

  // Apply saved watch progress once per movie/episode when initialPositionSeconds resolves
  useEffect(() => {
    const pos = Math.floor(initialPositionSeconds || 0);
    if (pos < 10) return;
    const routeResumeKey = `${mediaType || 'movie'}:${stream.imdbId || stream.tmdbId || mediaTitle}:${currentSeason || 1}:${currentEpisode || 1}`;
    if (appliedResumeKeyRef.current === routeResumeKey) return;
    appliedResumeKeyRef.current = routeResumeKey;

    const video = videoRef.current;
    const isCont = effectiveMediaUrl.includes('/api/proxy/transmux?');
    const livePos = (isCont ? transmuxStartOffset : 0) + (video?.currentTime || 0);
    // If playback has already advanced past startup before the async progress response arrived, never pull playback backward
    if (livePos >= 5) {
      return;
    }

    resumeAtRef.current = pos;
    setResumedFromSec(pos);

    if (isCont) {
      setTransmuxStartOffset(pos);
      resumeAtRef.current = 0;
    } else if (video && video.readyState >= 1 && video.currentTime < 3) {
      try {
        video.currentTime = pos;
        resumeAtRef.current = 0;
      } catch {}
    }

    const timer = setTimeout(() => setResumedFromSec(0), 12000);
    return () => clearTimeout(timer);
  }, [initialPositionSeconds, mediaType, stream.imdbId, stream.tmdbId, mediaTitle, currentSeason, currentEpisode, effectiveMediaUrl, transmuxStartOffset]);

  // Cleanup any locally uploaded subtitle blob URLs on unmount
  useEffect(() => {
    return () => {
      localSubtitles.forEach(s => {
        try {
          if (s.url.startsWith('blob:')) URL.revokeObjectURL(s.url);
        } catch {}
      });
    };
  }, [localSubtitles]);

  const handleRefreshSubtitles = useCallback(() => {
    const rawId = stream.imdbId || (stream.tmdbId ? `tmdb-${stream.season ? 'tv' : 'movie'}-${stream.tmdbId}` : '');
    if (!rawId) return;
    setIsRefreshingSubtitles(true);
    const type: 'movie' | 'tv' = stream.season ? 'tv' : 'movie';
    api
      .resolveAddonSubtitles(type, rawId, stream.season, stream.episode, stream.imdbId, stream.tmdbId)
      .then(subs => {
        if (!Array.isArray(subs)) return;
        failedSubIdsRef.current.clear();
        subFallbackCountRef.current = 0;
        setAddonSubtitles(
          subs.map((s, idx) => ({
            id: s.id || `inline-addon-sub-${idx}`,
            label: s.label || s.lang || `Subtitle ${idx + 1}`,
            lang: s.lang || 'en',
            url: s.url,
            source: s.source
          }))
        );
      })
      .catch(() => {})
      .finally(() => setIsRefreshingSubtitles(false));
  }, [stream.imdbId, stream.tmdbId, stream.season, stream.episode]);

  const handleUploadSubtitleFile = useCallback((file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const raw = String(reader.result || '');
        const vtt = convertSubtitleTextToVtt(raw, file.name);
        const blob = new Blob([vtt], { type: 'text/vtt;charset=utf-8' });
        const blobUrl = URL.createObjectURL(blob);
        const id = `local-sub-${Date.now()}`;
        const cleanLabel = file.name.replace(/\.(srt|vtt|ass|ssa)$/i, '').slice(0, 48) || 'Local Subtitle';
        setLocalSubtitles(prev => [
          { id, label: cleanLabel, lang: 'en', url: blobUrl },
          ...prev
        ]);
        failedSubIdsRef.current.delete(id);
        setActiveSubtitleId(id);
      } catch {}
    };
    reader.readAsText(file);
  }, []);

  const allSubtitles = useMemo<StremioSubtitleTrack[]>(() => {
    const list: StremioSubtitleTrack[] = [];
    for (const s of hlsSubtitles) {
      if (s.url && !list.some(item => item.url === s.url)) {
        const norm = normalizeLangCode(s.lang);
        list.push({
          id: s.id,
          label: s.label,
          lang: norm,
          langLabel: getLanguageLabel(norm),
          url: s.url,
          origin: 'EMBEDDED',
          source: 'Embedded HLS'
        });
      }
    }
    for (const s of addonSubtitles) {
      if (s.url && !list.some(item => item.url === s.url)) {
        const norm = normalizeLangCode(s.lang);
        list.push({
          id: s.id,
          label: s.label,
          lang: norm,
          langLabel: getLanguageLabel(norm),
          url: s.url,
          origin: 'ADDON',
          source: s.source || 'Addon'
        });
      }
    }
    if (stream.subtitles?.length) {
      stream.subtitles.forEach((s, idx) => {
        if (s.url && !list.some(item => item.url === s.url)) {
          const norm = normalizeLangCode(s.lang);
          list.push({
            id: s.id || `stream-sub-${idx}`,
            label: s.label || s.lang || `Subtitle ${idx + 1}`,
            lang: norm,
            langLabel: getLanguageLabel(norm),
            url: s.url,
            origin: 'STREAM',
            source: 'Stream'
          });
        }
      });
    }
    if (torrentStatus?.subtitleFiles?.length) {
      torrentStatus.subtitleFiles.forEach((s, idx) => {
        if (s.url && !list.some(item => item.url === s.url)) {
          const norm = normalizeLangCode(s.lang);
          list.push({
            id: `tor-sub-${s.index ?? idx}`,
            label: s.name || s.lang || `Subtitle ${idx + 1}`,
            lang: norm,
            langLabel: getLanguageLabel(norm),
            url: s.url,
            origin: 'TORRENT',
            source: 'Torrent'
          });
        }
      });
    }
    for (const s of localSubtitles) {
      if (s.url && !list.some(item => item.url === s.url)) {
        list.push({
          id: s.id,
          label: s.label,
          lang: normalizeLangCode(s.lang),
          langLabel: 'Local File',
          url: s.url,
          origin: 'LOCAL',
          source: 'Uploaded'
        });
      }
    }
    for (const s of probedSubtitleTracks) {
      if (s.url && !list.some(item => item.url === s.url)) {
        const norm = normalizeLangCode(s.language);
        list.push({
          id: s.id,
          label: `${s.label}${s.codec ? ` (${s.codec.toUpperCase()})` : ''}`,
          lang: norm,
          langLabel: getLanguageLabel(norm),
          url: s.url,
          origin: 'EMBEDDED',
          source: 'Container'
        });
      }
    }
    return list;
  }, [hlsSubtitles, addonSubtitles, stream.subtitles, torrentStatus?.subtitleFiles, localSubtitles, probedSubtitleTracks]);

  // Auto-select preferred / English subtitle track when available
  useEffect(() => {
    if (activeSubtitleId !== 'off' || allSubtitles.length === 0) return;
    try {
      const pref = localStorage.getItem('nuvio_preferred_sub_lang');
      if (pref === 'off') return;
      const targetLang = (pref || (typeof navigator !== 'undefined' ? navigator.language?.split('-')[0] : '') || 'en').toLowerCase();
      const available = allSubtitles.filter(s => !failedSubIdsRef.current.has(s.id));
      if (available.length === 0) return;
      const match =
        available.find(s => s.lang.toLowerCase().startsWith(targetLang) || s.label.toLowerCase().includes(targetLang)) ||
        available.find(s => s.lang.toLowerCase().startsWith('en') || s.label.toLowerCase().includes('english')) ||
        available[0];
      if (match) setActiveSubtitleId(match.id);
    } catch {}
  }, [allSubtitles, activeSubtitleId]);

  const activeSubtitle = useMemo(() => {
    if (activeSubtitleId === 'off') return null;
    return allSubtitles.find(s => s.id === activeSubtitleId) || null;
  }, [allSubtitles, activeSubtitleId]);

  const audioTracks = useMemo<StremioAudioTrack[]>(() => {
    return buildAudioTracksFromSources({
      hlsTracks: hlsAudioTracks,
      nativeTracks: nativeAudioTracks,
      probedTracks: probedAudioTracks,
      stream
    });
  }, [hlsAudioTracks, nativeAudioTracks, probedAudioTracks, stream]);

  const effectiveSelectedAudioId = useMemo(() => {
    if (selectedAudioTrackId && audioTracks.some(t => t.id === selectedAudioTrackId)) {
      return selectedAudioTrackId;
    }
    return audioTracks[0]?.id || 'default-audio-0';
  }, [selectedAudioTrackId, audioTracks]);

  const handleSelectAudioTrack = useCallback((track: StremioAudioTrack) => {
    audioTrackControllerRef.current.setManual(true);
    setSelectedAudioTrackId(track.id);
    if (track.source === 'hls' && hlsRef.current) {
      setNuvioHlsAudioTrack(hlsRef.current, track.index);
      return;
    }
    if (track.source === 'native' && videoRef.current) {
      const nativeList = (videoRef.current as any).audioTracks;
      if (nativeList && typeof nativeList.length === 'number') {
        for (let i = 0; i < nativeList.length; i++) {
          nativeList[i].enabled = i === track.index;
        }
      }
      return;
    }
    if (track.source === 'metadata' && serverCanTransmux) {
      const livePos = resolveResumePositionSeconds({
        rawCurrentTime: videoRef.current?.currentTime || 0,
        transmuxStartOffset,
        isContinuousTransmux: effectiveMediaUrl.includes('/api/proxy/transmux?'),
        pendingSeekTargetSec: pendingSeekRef.current?.targetSec,
        pendingSeekAgeMs: pendingSeekRef.current ? Date.now() - pendingSeekRef.current.setAtMs : undefined,
        lastUiTimeSec: lastUiTickRef.current.time
      });
      if (livePos > 2) {
        resumeAtRef.current = livePos;
        if (!isServerlessBackend && !preferSegmentedHls) {
          setTransmuxStartOffset(Math.floor(livePos));
        }
      }
      setSelectedTransmuxAudioIndex(track.index);
      if (!usingTransmux) {
        setUsingTransmux(true);
      }
    }
  }, [serverCanTransmux, usingTransmux, effectiveMediaUrl, transmuxStartOffset, isServerlessBackend, preferSegmentedHls]);

  useEffect(() => {
    audioTrackControllerRef.current.setManual(false);
    setShowDiagnosticDetails(false);
  }, [stream.id]);

  // Auto-select preferred audio language using scored AudioTrackController (respects manual overrides)
  useEffect(() => {
    const pref = autoplayFilters.preferredAudioLang;
    if (!pref || pref === 'any' || audioTracks.length <= 1) return;
    const key = `${stream.id}:${pref}`;
    if (autoSelectedAudioKeyRef.current === key) return;
    const currentIdx = audioTracks.findIndex(t => t.id === effectiveSelectedAudioId);
    audioTrackControllerRef.current.update(
      audioTracks.map(t => ({ lang: t.lang, label: t.label, codec: t.codec })),
      pref,
      currentIdx,
      matchedIdx => {
        autoSelectedAudioKeyRef.current = key;
        const target = audioTracks[matchedIdx];
        if (target && target.id !== effectiveSelectedAudioId) {
          setSelectedAudioTrackId(target.id);
          if (target.source === 'hls' && hlsRef.current) {
            setNuvioHlsAudioTrack(hlsRef.current, target.index);
          } else if (target.source === 'native' && videoRef.current) {
            const nativeList = (videoRef.current as any).audioTracks;
            if (nativeList && typeof nativeList.length === 'number') {
              for (let i = 0; i < nativeList.length; i++) {
                nativeList[i].enabled = i === target.index;
              }
            }
          } else if (target.source === 'metadata' && serverCanTransmux) {
            const livePos = resolveResumePositionSeconds({
              rawCurrentTime: videoRef.current?.currentTime || 0,
              transmuxStartOffset,
              isContinuousTransmux: effectiveMediaUrl.includes('/api/proxy/transmux?'),
              pendingSeekTargetSec: pendingSeekRef.current?.targetSec,
              pendingSeekAgeMs: pendingSeekRef.current ? Date.now() - pendingSeekRef.current.setAtMs : undefined,
              lastUiTimeSec: lastUiTickRef.current.time
            });
            if (livePos > 2) {
              resumeAtRef.current = livePos;
              if (!isServerlessBackend && !preferSegmentedHls) {
                setTransmuxStartOffset(Math.floor(livePos));
              }
            }
            setSelectedTransmuxAudioIndex(target.index);
            if (!usingTransmux) setUsingTransmux(true);
          }
        }
      }
    );
  }, [audioTracks, autoplayFilters.preferredAudioLang, stream.id, effectiveSelectedAudioId, serverCanTransmux, usingTransmux, effectiveMediaUrl, transmuxStartOffset, isServerlessBackend, preferSegmentedHls]);

  // Fetch & parse WebVTT cues for the active track with automatic fallback on failure or empty cues
  useEffect(() => {
    if (!activeSubtitle?.url) {
      setParsedSubtitleCues([]);
      setIsLoadingSubtitleCues(false);
      setCurrentSubtitleText(null);
      return;
    }

    let cancelled = false;
    setIsLoadingSubtitleCues(true);
    const isEmbeddedTrack = activeSubtitle.origin === 'EMBEDDED';
    const knownDur = (Number.isFinite(duration) && duration > 0 ? duration : 0) || probedDuration;
    const baseSrc = activeSubtitle.url.startsWith('blob:')
      ? activeSubtitle.url
      : activeSubtitle.url.startsWith('/')
        ? resolveApiUrl(activeSubtitle.url)
        : resolveApiUrl(`/api/proxy/subtitle?url=${encodeURIComponent(activeSubtitle.url)}`);
    const src = isEmbeddedTrack && baseSrc.includes('/api/proxy/embedded-subtitle')
      ? `${baseSrc}${baseSrc.includes('?') ? '&' : '?'}manifest=1${knownDur > 0 ? `&duration=${Math.ceil(knownDur)}` : ''}`
      : baseSrc;

    const parseVtt = (text: string) =>
      parseWebVttCues(text, {
        videoPtsOriginSec: isEmbeddedTrack ? 0 : hlsPtsOriginRef.current
      });

    allSubtitlesRef.current = allSubtitles;

    const tryFallback = () => {
      failedSubIdsRef.current.add(activeSubtitle.id);
      if (subFallbackCountRef.current >= 6) return;
      const langPrefix = (activeSubtitle.lang || 'en').slice(0, 2).toLowerCase();
      const remaining = allSubtitlesRef.current.filter(s => s.id !== activeSubtitle.id && !failedSubIdsRef.current.has(s.id));
      const next =
        remaining.find(s => s.lang.toLowerCase().startsWith(langPrefix)) ||
        remaining.find(s => s.lang.toLowerCase().startsWith('en') || s.label.toLowerCase().includes('english')) ||
        remaining[0];
      if (next) {
        subFallbackCountRef.current += 1;
        setActiveSubtitleId(next.id);
      }
    };

    hlsSubManifestRef.current = null;

    const fetchAndParse = async () => {
      const res = await apiFetch(src);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      const trimmed = text.trim();
      if (trimmed.startsWith('#EXTM3U')) {
        const baseParsed = new URL(src, typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000');
        const segments: { url: string; start: number; end: number; fetched: boolean }[] = [];
        let cursorSec = 0;
        let pendingDur = 10;
        for (const rawLine of trimmed.split(/\r?\n/)) {
          const line = rawLine.trim();
          if (!line) continue;
          if (line.startsWith('#EXTINF:')) {
            const d = parseFloat(line.slice('#EXTINF:'.length).split(',')[0]);
            if (Number.isFinite(d) && d > 0) pendingDur = d;
            continue;
          }
          if (line.startsWith('#')) continue;
          try {
            const segUrl = line.startsWith('/')
              ? resolveApiUrl(line)
              : /^https?:\/\//i.test(line)
              ? resolveApiUrl(`/api/proxy/subtitle?url=${encodeURIComponent(line)}`)
              : new URL(line, baseParsed).toString();
            segments.push({ url: segUrl, start: cursorSec, end: cursorSec + pendingDur, fetched: false });
            cursorSec += pendingDur;
            pendingDur = 10;
          } catch {}
        }
        let toFetch = segments;
        if (segments.length > 6 || isEmbeddedTrack) {
          const isCont = effectiveMediaUrl.includes('/api/proxy/transmux?');
          const cur = (isCont ? transmuxStartOffset : 0) + (videoRef.current?.currentTime || 0);
          const windowed = segments.filter(s => s.end >= Math.max(0, cur - 15) && s.start <= cur + 240);
          toFetch = windowed.length > 0 ? windowed : segments.slice(0, isEmbeddedTrack ? 2 : 12);
          hlsSubManifestRef.current = { trackId: activeSubtitle.id, isEmbedded: isEmbeddedTrack, segments };
        }
        toFetch.forEach(s => {
          s.fetched = true;
        });
        const results = await Promise.allSettled(
          toFetch.map(async seg => {
            const sr = await apiFetch(seg.url);
            return sr.ok ? parseVtt(await sr.text()) : [];
          })
        );
        const allCues: Array<{ start: number; end: number; text: string }> = [];
        const seen = new Set<string>();
        for (const r of results) {
          if (r.status === 'fulfilled') {
            for (const cue of r.value) {
              const k = `${cue.start.toFixed(2)}|${cue.end.toFixed(2)}|${cue.text}`;
              if (!seen.has(k)) {
                seen.add(k);
                allCues.push(cue);
              }
            }
          }
        }
        allCues.sort((a, b) => a.start - b.start);
        return allCues;
      }
      return parseVtt(text);
    };

    fetchAndParse()
      .then(cues => {
        if (cancelled) return;
        setIsLoadingSubtitleCues(false);
        const manifest = hlsSubManifestRef.current;
        const hasPendingSegments = Boolean(manifest && manifest.trackId === activeSubtitle.id && manifest.segments.some(s => !s.fetched));
        if (cues.length === 0 && !hasPendingSegments) {
          setParsedSubtitleCues([]);
          tryFallback();
          return;
        }
        setParsedSubtitleCues(cues);
      })
      .catch(() => {
        if (cancelled) return;
        setIsLoadingSubtitleCues(false);
        setParsedSubtitleCues([]);
        tryFallback();
      });

    return () => {
      cancelled = true;
    };
  }, [activeSubtitle?.id, activeSubtitle?.url]);

  // Sync rendered subtitle cue directly against live video.currentTime + configurable delay without polling or effect churn
  useEffect(() => {
    if (activeSubtitleId === 'off' || parsedSubtitleCues.length === 0) {
      setCurrentSubtitleText(null);
      return;
    }

    const syncCue = () => {
      const ctx = latestPlayerContextRef.current;
      const video = videoRef.current;
      const isCont = ctx.effectiveMediaUrl.includes('/api/proxy/transmux?');
      const liveTime =
        video && Number.isFinite(video.currentTime)
          ? (isCont ? ctx.transmuxStartOffset : 0) + video.currentTime
          : ctx.currentTime;
      const nextText = findActiveSubtitleText(ctx.parsedSubtitleCues, liveTime, ctx.subtitleDelaySec);
      setCurrentSubtitleText(prev => (prev === nextText ? prev : nextText));
    };

    syncCue();
    const video = videoRef.current;
    video?.addEventListener('seeked', syncCue);
    video?.addEventListener('timeupdate', syncCue);
    return () => {
      video?.removeEventListener('seeked', syncCue);
      video?.removeEventListener('timeupdate', syncCue);
    };
  }, [parsedSubtitleCues, activeSubtitleId, subtitleDelaySec, effectiveMediaUrl, transmuxStartOffset]);

  const handleCopyLink = () => {
    const target = externalStreamUrl || playableUrl;
    if (!target) return;
    navigator.clipboard.writeText(target);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const activeEngineLabel = useMemo(() => {
    if (wasmBlobUrl) return describeNuvioEngineLabel('wasm');
    if (usingMpegts) return describeNuvioEngineLabel('mpegts');
    if (usingTransmux || effectiveMediaUrl.includes('/api/proxy/transmux')) {
      if (dolbyTransmuxReason) {
        return `Pineapple Nuvio Transmux (${dolbyTransmuxReason})`;
      }
      if (streamCodecHints.hasDolbyVision && !browserDolbySupport.dolbyVision) {
        return 'Pineapple Nuvio Transmux (Dolby Vision -> BT.709 H.264/AAC)';
      }
      if (streamCodecHints.hasDolbyAudio) {
        return 'Pineapple Nuvio Transmux (Dolby -> Stereo AAC)';
      }
      return effectiveMediaUrl.includes('/api/proxy/transmux?')
        ? describeNuvioEngineLabel('transmux-continuous')
        : describeNuvioEngineLabel('transmux-hls');
    }
    if (isDash) return describeNuvioEngineLabel('dash.js');
    if (engine === 'hls' || stream.isHls) return describeNuvioEngineLabel('hls.js');
    return describeNuvioEngineLabel('native-file');
  }, [
    wasmBlobUrl,
    usingMpegts,
    usingTransmux,
    effectiveMediaUrl,
    dolbyTransmuxReason,
    streamCodecHints,
    browserDolbySupport,
    isDash,
    engine,
    stream.isHls
  ]);

  const handleCopyPlaybackInfo = () => {
    const text = buildPlaybackInfoText({
      mediaTitle,
      episodeCode,
      engineLabel: activeEngineLabel,
      streamUrl: externalStreamUrl || playableUrl,
      resolution: stream.quality || stream.resolution,
      videoCodec: stream.videoCodec,
      audioCodec: stream.audioCodec,
      duration,
      currentTime
    });
    navigator.clipboard.writeText(text);
    setCopiedInfo(true);
    setTimeout(() => setCopiedInfo(false), 2500);
  };

  const handleDownloadActiveSubtitle = () => {
    if (parsedSubtitleCues.length === 0) return;
    const fmtTs = (sec: number) => {
      const h = Math.floor(sec / 3600);
      const m = Math.floor((sec % 3600) / 60);
      const s = (sec % 60).toFixed(3).padStart(6, '0');
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${s}`;
    };
    const vtt = [
      'WEBVTT\n',
      ...parsedSubtitleCues.map(
        (c, i) => `${i + 1}\n${fmtTs(Math.max(0, c.start + subtitleDelaySec))} --> ${fmtTs(Math.max(0, c.end + subtitleDelaySec))}\n${c.text}\n`
      )
    ].join('\n');
    const blob = new Blob([vtt], { type: 'text/vtt;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(mediaTitle || 'subtitles').replace(/[^a-z0-9-_]+/gi, '_')}.vtt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // Direct 1-click native VLC launcher using the raw upstream URL (never a proxied/resolved app URL)
  const handleOpenExternalPlayer = () => {
    if (!externalStreamUrl) return;
    openStreamInVlc(externalStreamUrl, mediaTitle, () => {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    });
  };

  // Native Android ExoPlayer launcher with bidirectional progress/seek synchronization
  const handleOpenInExoPlayer = async () => {
    const rawCandidate = externalStreamUrl || playableUrl;
    if (!rawCandidate || !canUseExoPlayer) return;
    const video = videoRef.current;
    const isCont = effectiveMediaUrl.includes('/api/proxy/transmux?');
    const resumeSec = Math.max(
      0,
      Math.floor((isCont ? transmuxStartOffset : 0) + (video?.currentTime || currentTime || 0))
    );
    if (video && !video.paused) {
      video.pause();
      setIsPlaying(false);
    }
    try {
      await exoSessionRef.current?.stop();
    } catch {}
    let sessionDur = (Number.isFinite(duration) && duration > 0 ? duration : 0) || probedDuration || 0;
    const reqHeaders = (stream.headers || stream.behaviorHints?.proxyHeaders?.request || {}) as Record<string, string>;
    try {
      exoSessionRef.current = await launchNativeExoPlayer(
        {
          streamUrl: rawCandidate,
          fallbackProxyUrl: effectiveMediaUrl,
          title: mediaTitle,
          smallTitle: episodeCode,
          artwork: mediaDetails?.backdropUrl || mediaDetails?.posterUrl,
          headers: reqHeaders,
          subtitles: allSubtitles,
          activeSubtitleId,
          playbackRate,
          startAtSeconds: resumeSec,
          mimeType: engineDecision.mimeType,
          isHdr: engineDecision.isHdr,
          isAnime: engineDecision.isAnime
        },
        {
          onReady: dur => {
            if (dur && dur > 0) {
              sessionDur = dur;
              setDuration(dur);
            }
          },
          onProgress: pos => {
            setCurrentTime(pos);
            if (sessionDur > 0) emitProgressIfAllowed(pos, sessionDur, false);
          },
          onPause: pos => {
            if (typeof pos === 'number') {
              setCurrentTime(pos);
              if (sessionDur > 0) emitProgressIfAllowed(pos, sessionDur, true);
            }
          },
          onEnded: pos => {
            exoSessionRef.current = null;
            if (typeof pos === 'number' && sessionDur > 0) {
              emitProgressIfAllowed(pos, sessionDur, true);
            }
            if (onEnded) onEnded();
          },
          onExit: pos => {
            exoSessionRef.current = null;
            if (pos > 0) {
              setCurrentTime(pos);
              if (videoRef.current && !isCont) {
                try {
                  videoRef.current.currentTime = pos;
                } catch {}
              } else if (isCont) {
                setTransmuxStartOffset(Math.floor(pos));
              }
              if (sessionDur > 0) emitProgressIfAllowed(pos, sessionDur, true);
            }
          },
          onError: errInfo => {
            exoSessionRef.current = null;
            if (!triggerCodecFailoverRef.current(errInfo.message)) {
              setPlayerError(errInfo.message);
            }
          },
          onFailover: failoverInfo => {
            exoSessionRef.current = null;
            if (failoverInfo.resumeSeconds > 0) {
              resumeAtRef.current = failoverInfo.resumeSeconds;
            }
            if (failoverInfo.action === 'switch_engine' && failoverInfo.nextEngine === 'LIBMPV' && serverCanTransmux && !isDash && !isEmbed) {
              setDolbyTransmuxReason('Native ExoPlayer Failover -> libmpv / FFmpeg');
              setUsingTransmux(true);
              startBuffering(true);
            } else {
              triggerCodecFailoverRef.current('Native ExoPlayer codec failover');
            }
          }
        }
      );
      setPlayerError(null);
    } catch (err: any) {
      if (!triggerCodecFailoverRef.current(err?.message || 'Unable to launch native ExoPlayer.')) {
        setPlayerError(err?.message || 'Unable to launch native ExoPlayer.');
      }
    }
  };

  triggerCodecFailoverRef.current = (reasonMsg: string) => {
    const isCodecErr = isCodecPlaybackError(reasonMsg);
    const result = playbackManagerRef.current.onPlaybackError(isCodecErr);
    setEngineFailoverState(result.state);
    const isCont = effectiveMediaUrl.includes('/api/proxy/transmux?');
    const livePos = resolveResumePositionSeconds({
      rawCurrentTime: videoRef.current?.currentTime || 0,
      transmuxStartOffset,
      isContinuousTransmux: isCont,
      pendingSeekTargetSec: pendingSeekRef.current?.targetSec,
      pendingSeekAgeMs: pendingSeekRef.current ? Date.now() - pendingSeekRef.current.setAtMs : undefined,
      lastUiTimeSec: lastUiTickRef.current.time
    });
    const streamKey = String(stream?.id || stream?.url || stream?.directUrl || '');
    const exoAlreadyTried = exoAutoFallbackTriedRef.current.key === streamKey && exoAutoFallbackTriedRef.current.tried;
    const target = decideWebViewFailoverTarget({
      failoverResult: result,
      serverCanTransmux,
      usingTransmux,
      hasPlayableUrl: Boolean(playableUrl),
      isDash,
      isEmbed,
      canUseExoPlayer,
      hasCandidateForExoPlayer: Boolean(externalStreamUrl || playableUrl),
      exoAutoFallbackAlreadyTried: exoAlreadyTried
    });

    if (target === 'transmux') {
      if (livePos > 2) {
        resumeAtRef.current = livePos;
        if (!isServerlessBackend && !preferSegmentedHls) {
          setTransmuxStartOffset(Math.floor(livePos));
        }
      }
      setDolbyTransmuxReason('Codec Failover -> libmpv / FFmpeg');
      setUsingTransmux(true);
      startBuffering(true);
      return true;
    }

    if (target === 'exoplayer') {
      exoAutoFallbackTriedRef.current = { key: streamKey, tried: true };
      if (livePos > 2) resumeAtRef.current = livePos;
      setTransmuxStartOffset(0);
      setUsingTransmux(false);
      setDolbyTransmuxReason(null);
      stopBuffering();
      void handleOpenInExoPlayer();
      return true;
    }

    if (target === 'progressive') {
      if (livePos > 2) resumeAtRef.current = livePos;
      setTransmuxStartOffset(0);
      setUsingTransmux(false);
      setDolbyTransmuxReason(null);
      setForceProgressive(true);
      startBuffering(true);
      return true;
    }

    if (target === 'next_source' && availableStreams.length > 1 && onSelectStream) {
      const currentKey = sourceFallbackKey(stream);
      if (currentKey) triedFallbackKeysRef.current.add(currentKey);
      const nextCandidate = nextNuvioSourceFallbackCandidate({
        streams: availableStreams,
        triedKeys: triedFallbackKeysRef.current,
        failedAddonName: stream.addonName,
        failedInfoHash: stream.infoHash
      });
      if (nextCandidate && nextCandidate !== stream) {
        triedFallbackKeysRef.current.add(sourceFallbackKey(nextCandidate));
        setPlayerError(null);
        onSelectStream(nextCandidate);
        return true;
      }
    }
    return false;
  };

  const handleSelectSubtitleTrack = (id: string) => {
    if (id === 'off') {
      if (activeSubtitleId !== 'off') {
        lastNonOffSubtitleIdRef.current = activeSubtitleId;
      }
      setActiveSubtitleId('off');
      try {
        localStorage.setItem('nuvio_preferred_sub_lang', 'off');
      } catch {}
      return;
    }
    lastNonOffSubtitleIdRef.current = id;
    failedSubIdsRef.current.delete(id);
    subFallbackCountRef.current = 0;
    setActiveSubtitleId(id);
    const picked = allSubtitles.find(s => s.id === id);
    if (picked) {
      try {
        localStorage.setItem('nuvio_preferred_sub_lang', normalizeLangCode(picked.lang));
      } catch {}
    }
  };

  const getLivePlaybackTimeSec = useCallback(() => {
    const video = videoRef.current;
    const isCont = effectiveMediaUrl.includes('/api/proxy/transmux?');
    if (video && Number.isFinite(video.currentTime)) {
      return (isCont ? transmuxStartOffset : 0) + video.currentTime;
    }
    return currentTime;
  }, [effectiveMediaUrl, transmuxStartOffset, currentTime]);

  const handleOpenManualSubtitleSync = useCallback(() => {
    const captured = Math.max(0, getLivePlaybackTimeSec());
    setSyncCapturedTimeSec(captured);
    const video = videoRef.current;
    if (video && !video.paused) {
      try {
        video.pause();
      } catch {}
    }
    setIsDrawerOpen(false);
    setShowStreamInfo(false);
    setActiveMenu('subtitleSync');
  }, [getLivePlaybackTimeSec]);

  const handleApplyManualSubtitleSync = useCallback((nextDelaySec: number, shouldResume: boolean) => {
    setSubtitleDelaySec(nextDelaySec);
    setActiveMenu(null);
    if (shouldResume) {
      const video = videoRef.current;
      if (video && video.paused) {
        void video.play().catch(() => {});
      }
    }
  }, []);

  const handleToggleLastSubtitle = useCallback(() => {
    if (activeSubtitleId !== 'off') {
      lastNonOffSubtitleIdRef.current = activeSubtitleId;
      setActiveSubtitleId('off');
      return;
    }
    const candidate =
      (lastNonOffSubtitleIdRef.current &&
        allSubtitles.find(s => s.id === lastNonOffSubtitleIdRef.current)?.id) ||
      allSubtitles[0]?.id;
    if (candidate) {
      setActiveSubtitleId(candidate);
    }
  }, [activeSubtitleId, allSubtitles]);

  const handleSelectHlsLevel = (levelIndex: number) => {
    setActiveHlsLevel(levelIndex);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelIndex;
    }
  };

  const clearLongPressTimer = () => {
    if (touchGestureRef.current.longPressTimer) {
      clearTimeout(touchGestureRef.current.longPressTimer);
      touchGestureRef.current.longPressTimer = null;
    }
  };

  const isInteractiveTarget = (target: EventTarget | null) =>
    Boolean(
      target &&
        typeof (target as HTMLElement).closest === 'function' &&
        (target as HTMLElement).closest('button, a, input, [role="slider"], [role="dialog"]')
    );

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDirectVideo) return;
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      lastTouchAtRef.current = Date.now();
    }
    if (isInteractiveTarget(e.target)) return;
    if (isScreenLocked) {
      showLockHudTemporarily();
      return;
    }
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const g = touchGestureRef.current;
    clearLongPressTimer();
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5;
    const zone: 'left' | 'right' | 'center' =
      relX < 0.35 ? 'left' : relX > 0.65 ? 'right' : 'center';

    g.active = true;
    g.pointerId = e.pointerId;
    g.pointerType = e.pointerType || 'touch';
    g.startX = e.clientX;
    g.startY = e.clientY;
    g.mode = 'pending';
    g.startBrightness = brightness;
    g.startVolume = volume;
    g.startTimeSec = currentTime;
    g.previewTimeSec = null;
    g.zone = zone;
    g.width = Math.max(1, rect.width);
    g.height = Math.max(1, rect.height);

    if (
      !activeMenu &&
      !isDrawerOpen &&
      !showExternalModal &&
      !showVlcModal &&
      isPlaying
    ) {
      g.longPressTimer = setTimeout(() => {
        if (!g.active || g.mode !== 'pending') return;
        g.mode = 'speed';
        holdTriggeredRef.current = true;
        rateBeforeHoldRef.current = playbackRate;
        if (videoRef.current) videoRef.current.playbackRate = 2;
        setIsSpeedBoostHeld(true);
        setActiveTouchGesture('speed');
      }, 420);
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = touchGestureRef.current;
    if (!g.active || g.pointerId !== e.pointerId) return;
    if (isScreenLocked || !nuvioPrefs.touchGesturesEnabled || activeMenu || isDrawerOpen) return;
    if (g.pointerType === 'mouse') return;

    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    const dist = Math.hypot(dx, dy);

    if (g.mode === 'pending' && dist > 14) {
      clearLongPressTimer();
      if (Math.abs(dx) > Math.abs(dy) * 1.25 && duration > 0) {
        g.mode = 'seek';
        setIsSeekingTimeline(true);
        setActiveTouchGesture('seek');
      } else if (Math.abs(dy) > Math.abs(dx) * 1.2) {
        if (g.zone === 'left') {
          g.mode = 'brightness';
          setActiveTouchGesture('brightness');
        } else if (g.zone === 'right') {
          g.mode = 'volume';
          setActiveTouchGesture('volume');
        }
      }
    }

    if (g.mode === 'brightness') {
      const deltaPct = (-dy / Math.max(180, g.height * 0.65)) * 100;
      const nextB = Math.max(10, Math.min(100, Math.round(g.startBrightness + deltaPct)));
      setBrightness(nextB);
      if (nuvioPrefs.rememberBrightness) {
        updateNuvioPrefs({ brightnessLevel: nextB });
      }
    } else if (g.mode === 'volume') {
      const deltaPct = (-dy / Math.max(180, g.height * 0.65)) * 100;
      const nextV = clampVolume(g.startVolume + deltaPct);
      handleVolumeChange(nextV);
    } else if (g.mode === 'seek' && duration > 0) {
      // NuvioMobile horizontal seek calibration: 60s (<30m), 90s (<60m), 120s (>=60m)
      const fullSpanSec = duration < 1800 ? 60 : duration < 3600 ? 90 : 120;
      const deltaSec = (dx / Math.max(200, g.width * 0.75)) * fullSpanSec;
      const target = clampSeekTargetSeconds(g.startTimeSec + deltaSec, duration);
      g.previewTimeSec = target;
      setGestureSeekPreviewSec(target);
      setGestureSeekDeltaSec(target - g.startTimeSec);
    }
  };

  const handleStagePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = touchGestureRef.current;
    clearLongPressTimer();
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      lastTouchAtRef.current = Date.now();
    }

    if (!g.active || g.pointerId !== e.pointerId) {
      stopSpeedHold();
      return;
    }

    if (g.mode === 'speed') {
      stopSpeedHold();
      setActiveTouchGesture(null);
      g.active = false;
      g.mode = 'pending';
      return;
    }

    if (g.mode === 'seek') {
      const target = g.previewTimeSec;
      g.active = false;
      g.mode = 'pending';
      setIsSeekingTimeline(false);
      setActiveTouchGesture(null);
      setGestureSeekPreviewSec(null);
      if (target !== null) {
        seekToSeconds(target);
      }
      resetHideControlsTimer();
      return;
    }

    if (g.mode === 'brightness' || g.mode === 'volume') {
      g.active = false;
      g.mode = 'pending';
      setActiveTouchGesture(null);
      return;
    }

    g.active = false;
    g.mode = 'pending';
    stopSpeedHold();

    if (isInteractiveTarget(e.target)) return;

    // Touch single-tap toggles controls overlay; double-tap edge seeks +-step
    if ((e.pointerType === 'touch' || e.pointerType === 'pen') && isDirectVideo && !isScreenLocked) {
      if (activeMenu) {
        setActiveMenu(null);
        return;
      }
      if (isDrawerOpen) {
        setIsDrawerOpen(false);
        return;
      }
      if (nuvioPrefs.touchGesturesEnabled) {
        const rect = e.currentTarget.getBoundingClientRect();
        const relX = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5;
        const side: 'left' | 'right' | 'center' =
          relX < 0.32 ? 'left' : relX > 0.68 ? 'right' : 'center';
        const now = Date.now();
        if (
          side !== 'center' &&
          lastTouchTapRef.current.side === side &&
          now - lastTouchTapRef.current.at < 300
        ) {
          if (clickDebounceRef.current) {
            clearTimeout(clickDebounceRef.current);
            clickDebounceRef.current = null;
          }
          lastTouchTapRef.current = { at: 0, side: 'center' };
          const step = nuvioPrefs.skipStepSeconds;
          const delta = side === 'left' ? -step : step;
          const target = clampSeekTargetSeconds(currentTime + delta, duration);
          seekToSeconds(target);
          triggerSeekOsd(delta, target);
          return;
        }
        lastTouchTapRef.current = { at: now, side };
      }

      if (clickDebounceRef.current) {
        clearTimeout(clickDebounceRef.current);
        clickDebounceRef.current = null;
      }
      clickDebounceRef.current = setTimeout(() => {
        clickDebounceRef.current = null;
        setShowPauseIdleOverlay(false);
        setShowControls(prev => {
          const next = !prev;
          if (next) resetHideControlsTimer();
          else if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
          return next;
        });
      }, 220);
    }
  };

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    // Touch clicks are already handled crisply in handleStagePointerEnd
    const nativeEv = e.nativeEvent as PointerEvent;
    if (
      nativeEv?.pointerType === 'touch' ||
      nativeEv?.pointerType === 'pen' ||
      Date.now() - lastTouchAtRef.current < 450
    ) {
      return;
    }
    if (isInteractiveTarget(e.target)) return;
    if (isScreenLocked) {
      showLockHudTemporarily();
      return;
    }
    if (activeMenu) {
      setActiveMenu(null);
      return;
    }
    if (isDrawerOpen) {
      setIsDrawerOpen(false);
      return;
    }
    if (holdTriggeredRef.current) {
      holdTriggeredRef.current = false;
      return;
    }
    if (clickDebounceRef.current) {
      clearTimeout(clickDebounceRef.current);
      clickDebounceRef.current = null;
      return;
    }
    clickDebounceRef.current = setTimeout(() => {
      clickDebounceRef.current = null;
      handleTogglePlay();
    }, 200);
  };

  const handleStageDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const nativeEv = e.nativeEvent as PointerEvent;
    if (
      nativeEv?.pointerType === 'touch' ||
      nativeEv?.pointerType === 'pen' ||
      Date.now() - lastTouchAtRef.current < 450
    ) {
      return;
    }
    if (isInteractiveTarget(e.target) || isScreenLocked) return;
    if (clickDebounceRef.current) {
      clearTimeout(clickDebounceRef.current);
      clickDebounceRef.current = null;
    }
    void handleToggleFullscreen();
  };

  const handleStageWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!isDirectVideo || isScreenLocked) return;
    if (Math.abs(e.deltaY) < 4) return;
    const step = e.deltaY < 0 ? 5 : -5;
    handleVolumeChange(volume + step);
    triggerVolumeOsd();
    resetHideControlsTimer();
  };

  const handleSkipBackward = useCallback(() => {
    const step = nuvioPrefs.skipStepSeconds;
    const target = clampSeekTargetSeconds(currentTime - step, duration);
    seekToSeconds(target);
    triggerSeekOsd(-step, target);
  }, [nuvioPrefs.skipStepSeconds, currentTime, duration, seekToSeconds, triggerSeekOsd]);

  const handleSkipForward = useCallback(() => {
    const step = nuvioPrefs.skipStepSeconds;
    const target = clampSeekTargetSeconds(currentTime + step, duration);
    seekToSeconds(target);
    triggerSeekOsd(step, target);
  }, [nuvioPrefs.skipStepSeconds, currentTime, duration, seekToSeconds, triggerSeekOsd]);

  // Nuvio Pause Overlay idle timer (shows smoothly after 2.5s while paused)
  useEffect(() => {
    const eligible =
      nuvioPrefs.showPauseOverlay &&
      isDirectVideo &&
      !isPlaying &&
      !isBuffering &&
      !playerError &&
      !activeMenu &&
      !isDrawerOpen &&
      !showExternalModal &&
      !showVlcModal &&
      !isScreenLocked &&
      !isSeekingTimeline &&
      currentTime > 1;
    if (!eligible) {
      setShowPauseIdleOverlay(false);
      return;
    }
    const timer = setTimeout(() => setShowPauseIdleOverlay(true), 2500);
    return () => clearTimeout(timer);
  }, [
    nuvioPrefs.showPauseOverlay,
    isDirectVideo,
    isPlaying,
    isBuffering,
    playerError,
    activeMenu,
    isDrawerOpen,
    showExternalModal,
    showVlcModal,
    isScreenLocked,
    isSeekingTimeline,
    currentTime
  ]);

  // Active Skip Segment & Auto-Skip countdown
  const activeSkipSegment = useMemo(
    () => findActiveSkipSegment(skipSegments, currentTime),
    [skipSegments, currentTime]
  );
  const activeSkipKey = activeSkipSegment
    ? `${activeSkipSegment.kind}:${Math.round(activeSkipSegment.startSec)}`
    : '';
  const shouldAutoSkipActive = Boolean(
    activeSkipSegment &&
      cancelledAutoSkipKey !== activeSkipKey &&
      isPlaying &&
      ((activeSkipSegment.kind === 'intro' && nuvioPrefs.autoSkipIntro) ||
        (activeSkipSegment.kind === 'recap' && nuvioPrefs.autoSkipRecap) ||
        (activeSkipSegment.kind === 'outro' && nuvioPrefs.autoSkipCredits))
  );

  useEffect(() => {
    if (!undoSkipState) return;
    const timer = setTimeout(() => setUndoSkipState(null), 8000);
    return () => clearTimeout(timer);
  }, [undoSkipState]);

  const executeSkipSegment = useCallback(
    (seg: SkipSegment) => {
      const fromSec = currentTime;
      setAutoSkipCountdown(null);
      setUndoSkipState({ fromSec, key: `${seg.kind}:${Math.round(seg.startSec)}` });
      seekToSeconds(clampSeekTargetSeconds(seg.endSec, duration));
    },
    [currentTime, duration, seekToSeconds]
  );

  useEffect(() => {
    if (!shouldAutoSkipActive || !activeSkipSegment) {
      setAutoSkipCountdown(null);
      return;
    }
    let remaining = 3;
    setAutoSkipCountdown(remaining);
    const id = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearInterval(id);
        executeSkipSegment(activeSkipSegment);
      } else {
        setAutoSkipCountdown(remaining);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [shouldAutoSkipActive, activeSkipKey, executeSkipSegment]);

  const chapters = useMemo<PlayerChapter[]>(
    () => buildChaptersFromSegments(skipSegments, duration),
    [skipSegments, duration]
  );

  const parentalAdvisoryItems = useMemo(() => {
    if (!mediaDetails?.genres?.length) return [];
    const genreNames = mediaDetails.genres
      .map(g => (typeof g === 'string' ? g : g?.name || ''))
      .filter(Boolean);
    const lines: string[] = [];
    if (genreNames.some(g => /horror|thriller|crime/i.test(g))) {
      lines.push('Intensity / Suspense');
    }
    if (genreNames.some(g => /action|war|western/i.test(g))) {
      lines.push('Action Violence');
    }
    return lines;
  }, [mediaDetails?.genres]);

  const currentEpisodeTitle = useMemo(() => {
    if (mediaType !== 'tv' || !episodes.length) return undefined;
    return episodes.find(
      e => e.seasonNumber === currentSeason && e.episodeNumber === currentEpisode
    )?.title;
  }, [mediaType, episodes, currentSeason, currentEpisode]);

  const activeAudioTrackObj = useMemo(
    () => audioTracks.find(t => t.id === effectiveSelectedAudioId) || audioTracks[0],
    [audioTracks, effectiveSelectedAudioId]
  );

  const showOpening =
    nuvioPrefs.showOpeningOverlay &&
    !hasPresentedFrame &&
    !playerError &&
    !visiblePlayerError &&
    (isDirectVideo || isMagnet);

  const openingStatusText = useMemo(() => {
    if (isMagnet && !torrentStatus?.ready) {
      return torrentStatus
        ? `Connecting to swarm (${torrentStatus.peers} peers)...`
        : 'Connecting to BitTorrent swarm...';
    }
    if (usingTransmux) return 'Preparing FFmpeg stream...';
    if (isBuffering) return 'Buffering stream...';
    return 'Starting playback...';
  }, [isMagnet, torrentStatus, usingTransmux, isBuffering]);

  const visibleSkipSegment =
    activeSkipSegment && dismissedSkipKey !== activeSkipKey ? activeSkipSegment : null;

  const upNextKey = nextEpisode ? `${nextEpisode.seasonNumber}-${nextEpisode.episodeNumber}` : '';
  const remainingSeconds = duration > 0 ? Math.max(0, duration - currentTime) : 0;
  const showUpNext =
    Boolean(nextEpisode && onSelectEpisode) &&
    upNextDismissedKey !== upNextKey &&
    duration > 60 &&
    remainingSeconds <= 30 &&
    remainingSeconds > 0.2;

  const hideDetailsForSkip = Boolean(
    !isScreenLocked &&
      !activeMenu &&
      !showUpNext &&
      (undoSkipState || visibleSkipSegment)
  );

  const renderedSubtitleText = useMemo(() => {
    if (!currentSubtitleText) return null;
    if (!nuvioPrefs.stripSdh) return currentSubtitleText;
    const stripped = stripSdhText(currentSubtitleText);
    return stripped || null;
  }, [currentSubtitleText, nuvioPrefs.stripSdh]);

  const overlayVisible =
    !isScreenLocked &&
    !showOpening &&
    !showPauseIdleOverlay &&
    (showControls || !isPlaying || Boolean(activeMenu) || isDrawerOpen || isSeekingTimeline || Boolean(playerError));
  const canPiP =
    typeof document !== 'undefined' && Boolean(document.pictureInPictureEnabled);
  const hasDrawerContent =
    availableStreams.length > 0 ||
    chapters.length > 0 ||
    Boolean(onSelectEpisode && (episodes.length > 0 || seasons.length > 0 || isLoadingEpisodes));

  const metaParts = [
    episodeCode,
    stream.serverName || stream.name,
    stream.quality || stream.resolution,
    usingProxy ? 'Proxy' : null,
    isMagnet && torrentStatus
      ? `P2P · ${torrentStatus.peers} ${torrentStatus.peers === 1 ? 'peer' : 'peers'}`
      : null
  ].filter(Boolean);

  const VolumeOsdIcon = isMuted || volume === 0 ? VolumeX : volume < 50 ? Volume1 : Volume2;

  return (
    <div
      ref={containerRef}
      onMouseMove={handleContainerMouseMove}
      onWheel={handleStageWheel}
      className={`relative w-full overflow-hidden bg-[#050507] flex flex-col select-none ${
        isFullscreen
          ? 'fixed inset-0 z-[100] w-full h-[100dvh] max-h-[100dvh] rounded-none border-0'
          : isTheaterMode
            ? 'w-full h-full rounded-none border-0'
            : 'rounded-2xl border border-white/12 shadow-2xl aspect-video'
      } ${!overlayVisible && isDirectVideo ? 'cursor-none' : ''} ${className}`}
      style={isFullscreen ? { height: '100dvh', maxHeight: '100dvh', width: '100%' } : undefined}
    >
      {/* Legacy Top Navigation Bar (rendered only when Legacy Layout is enabled) */}
      {nuvioPrefs.useLegacyLayout && (
        <div
          onClick={e => e.stopPropagation()}
          onDoubleClick={e => e.stopPropagation()}
          className={`absolute top-0 inset-x-0 z-30 px-3 sm:px-6 pt-3 sm:pt-4 pb-12 bg-gradient-to-b from-black/92 via-black/52 to-transparent flex items-center justify-between gap-3 transition-all duration-200 ${
            overlayVisible ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-2 pointer-events-none'
          }`}
        >
          <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
            {onClose && (
              <button
                type="button"
                data-testid="player-back-btn"
                onClick={e => {
                  e.stopPropagation();
                  handleBackClick();
                }}
                aria-label="Go back"
                className={`min-w-[40px] min-h-[40px] px-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                  overlayVisible ? 'backdrop-blur-md' : ''
                }`}
              >
                <ArrowLeft className="w-4 h-4" />
                <span className="hidden sm:inline">Back</span>
              </button>
            )}
            <div className="min-w-0">
              {mediaDetails?.logoUrl && !logoFailed ? (
                <img
                  src={mediaDetails.logoUrl}
                  alt={mediaTitle}
                  referrerPolicy="no-referrer"
                  onError={() => setLogoFailed(true)}
                  className="h-7 sm:h-9 w-auto max-w-[200px] object-contain object-left drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]"
                />
              ) : (
                <h1 className="text-sm sm:text-base font-bold text-white truncate">
                  {mediaTitle}
                </h1>
              )}
              {metaParts.length > 0 && (
                <p className="text-[11px] sm:text-xs font-mono text-zinc-300 truncate tabular-nums mt-0.5">
                  {metaParts.join(' · ')}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {resumedFromSec >= 10 && (
              <button
                type="button"
                onClick={() => {
                  setResumedFromSec(0);
                  resumeAtRef.current = 0;
                  seekToSeconds(0);
                }}
                style={{ borderColor: nuvioAccent.border }}
                className="min-h-[34px] px-2.5 rounded-lg bg-black/75 hover:bg-black/90 border text-[11px] font-mono text-zinc-100 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                title="Restart from beginning"
              >
                <span>Resumed {formatResumeTimestamp(resumedFromSec)}</span>
                <span style={{ color: nuvioAccent.hex }} className="font-semibold">Start Over</span>
              </button>
            )}
            {nuvioPrefs.showOsdClock && (
              <span className="hidden sm:inline text-xs font-mono font-medium text-zinc-200/90 tabular-nums px-2">
                {osdClockText}
              </span>
            )}
            {canUseExoPlayer && isDirectVideo && (externalStreamUrl || playableUrl) && (
              <button
                type="button"
                onClick={() => void handleOpenInExoPlayer()}
                aria-label="Play in ExoPlayer"
                title="Play in native Android ExoPlayer"
                style={{ backgroundColor: nuvioAccent.hex, color: nuvioAccent.contrastText }}
                className="min-h-[40px] px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-opacity hover:opacity-90 cursor-pointer"
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>ExoPlayer</span>
              </button>
            )}
            {hasDrawerContent && (
              <button
                type="button"
                onClick={() => {
                  setActiveMenu(null);
                  setDrawerTab('sources');
                  setIsDrawerOpen(prev => !prev);
                }}
                aria-label="Open sources and episodes"
                className={`min-h-[40px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  overlayVisible ? 'backdrop-blur-md' : ''
                }`}
              >
                <Layers className="w-3.5 h-3.5" style={{ color: nuvioAccent.hex }} />
                <span className="hidden sm:inline">Sources & Episodes</span>
                <span className="sm:hidden">Sources</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Locked Player Overlay (NuvioMobile LockedPlayerOverlay) */}
      <NuvioScreenLockOverlay
        visible={isScreenLocked && isLockHudVisible}
        currentTime={currentTime}
        duration={duration}
        accent={nuvioAccent}
        onUnlock={() => {
          if (lockHudTimerRef.current) clearTimeout(lockHudTimerRef.current);
          setIsLockHudVisible(false);
          setIsScreenLocked(false);
          resetHideControlsTimer();
        }}
      />

      {/* Main Player Stage */}
      <div
        className="relative flex-1 w-full h-full flex items-center justify-center overflow-hidden bg-black touch-none"
        onClick={isDirectVideo ? handleStageClick : undefined}
        onDoubleClick={isDirectVideo ? handleStageDoubleClick : undefined}
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerEnd}
        onPointerCancel={handleStagePointerEnd}
      >
        {isDirectVideo ? (
          <>
            <video
              ref={videoRef}
              playsInline
              preload="auto"
              {...({ referrerPolicy: 'no-referrer' } as Record<string, string>)}
              crossOrigin={
                !effectiveMediaUrl ||
                effectiveMediaUrl.startsWith('/') ||
                effectiveMediaUrl.startsWith('blob:') ||
                effectiveMediaUrl.startsWith('data:') ||
                effectiveMediaUrl.startsWith('https://pixeldrain.com/api/file/') ||
                (getLocalServerBaseUrl() && effectiveMediaUrl.startsWith(getLocalServerBaseUrl())) ||
                (typeof window !== 'undefined' && effectiveMediaUrl.startsWith(window.location.origin))
                  ? 'anonymous'
                  : undefined
              }
              className={`w-full h-full ${
                videoScale === 'cover'
                  ? 'object-cover'
                  : videoScale === 'fill'
                    ? 'object-fill'
                    : 'object-contain'
              }`}
              style={{
                filter: buildVlcVideoFilterCss(vlcVideoFilters),
                ...(vlcVideoFilters.aspectMode !== 'contain'
                  ? getVlcAspectStyle(vlcVideoFilters.aspectMode)
                  : {})
              }}
              onTimeUpdate={handleTimeUpdate}
              onDurationChange={handleTimeUpdate}
              onLoadedMetadata={() => {
                stopBuffering();
                const video = videoRef.current;
                if (video) {
                  video.volume = volume / 100;
                  video.playbackRate = playbackRate;
                  const isContinuous = effectiveMediaUrl.includes('/api/proxy/transmux?');
                  const isHlsActive =
                    Boolean(hlsRef.current) ||
                    effectiveMediaUrl.includes('.m3u8') ||
                    effectiveMediaUrl.includes('/api/proxy/transmux-hls');
                  const rawBuf =
                    video.buffered.length > 0
                      ? (() => {
                          try {
                            return video.buffered.end(video.buffered.length - 1);
                          } catch {
                            return 0;
                          }
                        })()
                      : 0;
                  const metrics = resolveEffectivePlaybackMetrics({
                    rawCurrentTime: video.currentTime,
                    rawDuration: video.duration,
                    rawBufferedEnd: rawBuf,
                    transmuxStartOffset,
                    probedDuration,
                    knownDuration: Math.max(
                      knownDurationRef.current,
                      hlsTotalDurationRef.current
                    ),
                    expectedDuration: expectedDurationSec,
                    isContinuousTransmux: isContinuous,
                    isHls: isHlsActive,
                    readyState: video.readyState
                  });
                  if (metrics.isAuthoritativeDuration && metrics.duration > 0) {
                    knownDurationRef.current = Math.max(knownDurationRef.current, metrics.duration);
                  }
                  if (metrics.duration > 0) {
                    setDuration(metrics.duration);
                  }
                  const nativeList = (video as any).audioTracks;
                  if (nativeList && typeof nativeList.length === 'number' && nativeList.length > 0) {
                    const extracted: Array<{ id?: string; label?: string; language?: string }> = [];
                    for (let i = 0; i < nativeList.length; i++) {
                      const t = nativeList[i];
                      extracted.push({ id: t.id, label: t.label, language: t.language });
                    }
                    setNativeAudioTracks(extracted);
                  }
                }
                if (resumeAtRef.current > 2 && video && !effectiveMediaUrl.includes('/api/proxy/transmux?')) {
                  if (Math.abs(video.currentTime - resumeAtRef.current) > 1.5) {
                    try {
                      video.currentTime = resumeAtRef.current;
                    } catch {}
                  }
                  resumeAtRef.current = 0;
                }
              }}
              onLoadedData={() => {
                hasPresentedFrameRef.current = true;
                setHasPresentedFrame(true);
                stopBuffering();
              }}
              onCanPlay={stopBuffering}
              onCanPlayThrough={stopBuffering}
              onSeeked={() => {
                const v = videoRef.current;
                if (v) {
                  if (v.readyState >= 3) stopBuffering();
                  const isCont = effectiveMediaUrl.includes('/api/proxy/transmux?');
                  const isHlsActive =
                    Boolean(hlsRef.current) ||
                    effectiveMediaUrl.includes('.m3u8') ||
                    effectiveMediaUrl.includes('/api/proxy/transmux-hls');
                  const rawBuf = v.buffered.length > 0 ? (() => { try { return v.buffered.end(v.buffered.length - 1); } catch { return 0; } })() : 0;
                  const metrics = resolveEffectivePlaybackMetrics({
                    rawCurrentTime: v.currentTime,
                    rawDuration: v.duration,
                    rawBufferedEnd: rawBuf,
                    transmuxStartOffset,
                    probedDuration,
                    knownDuration: Math.max(
                      knownDurationRef.current,
                      hlsTotalDurationRef.current
                    ),
                    expectedDuration: expectedDurationSec,
                    isContinuousTransmux: isCont,
                    isHls: isHlsActive,
                    readyState: v.readyState
                  });
                  if (metrics.isAuthoritativeDuration && metrics.duration > 0) {
                    knownDurationRef.current = Math.max(knownDurationRef.current, metrics.duration);
                  }
                  if (
                    pendingSeekRef.current &&
                    Math.abs(metrics.currentTime - pendingSeekRef.current.targetSec) <= 4
                  ) {
                    pendingSeekRef.current = null;
                  }
                  lastUiTickRef.current = {
                    time: metrics.currentTime,
                    buffered: metrics.bufferedEnd,
                    duration: metrics.duration
                  };
                  setCurrentTime(metrics.currentTime);
                  if (metrics.duration > 0) setDuration(metrics.duration);
                  if (rawBuf > 0 || isCont) setBufferedEnd(metrics.bufferedEnd);
                  if (hlsSubManifestRef.current) loadSegmentedHlsSubtitlesAround(metrics.currentTime);
                }
              }}
              onWaiting={() => startBuffering(false)}
              onPlaying={() => {
                hasPresentedFrameRef.current = true;
                setHasPresentedFrame(true);
                stopBuffering();
                resumeAtRef.current = 0;
                pendingSeekRef.current = null;
                setIsPlaying(true);
                setPlayerError(null);
                setVisiblePlayerError(null);
              }}
              onPause={() => {
                setIsPlaying(false);
                const v = videoRef.current;
                if (v) {
                  if (v.readyState >= 3 && !v.seeking) stopBuffering();
                  const isCont = effectiveMediaUrl.includes('/api/proxy/transmux?');
                  const isHlsActive =
                    Boolean(hlsRef.current) ||
                    effectiveMediaUrl.includes('.m3u8') ||
                    effectiveMediaUrl.includes('/api/proxy/transmux-hls');
                  const metrics = resolveEffectivePlaybackMetrics({
                    rawCurrentTime: v.currentTime,
                    rawDuration: v.duration,
                    rawBufferedEnd: 0,
                    transmuxStartOffset,
                    probedDuration,
                    knownDuration: Math.max(
                      knownDurationRef.current,
                      hlsTotalDurationRef.current
                    ),
                    expectedDuration: expectedDurationSec,
                    isContinuousTransmux: isCont,
                    isHls: isHlsActive,
                    readyState: v.readyState
                  });
                  if (metrics.isAuthoritativeDuration && metrics.duration > 0 && metrics.currentTime > 2) {
                    emitProgressIfAllowed(metrics.currentTime, metrics.duration, true);
                  }
                }
              }}
              onEnded={() => {
                const v = videoRef.current;
                const isCont = effectiveMediaUrl.includes('/api/proxy/transmux?');
                const isHlsActive =
                  Boolean(hlsRef.current) ||
                  effectiveMediaUrl.includes('.m3u8') ||
                  effectiveMediaUrl.includes('/api/proxy/transmux-hls');
                const metrics = resolveEffectivePlaybackMetrics({
                  rawCurrentTime: v?.currentTime || 0,
                  rawDuration: v?.duration || 0,
                  rawBufferedEnd: 0,
                  transmuxStartOffset,
                  probedDuration,
                  knownDuration: Math.max(
                    knownDurationRef.current,
                    hlsTotalDurationRef.current
                  ),
                  expectedDuration: expectedDurationSec,
                  isContinuousTransmux: isCont,
                  isHls: isHlsActive,
                  readyState: v?.readyState || 0
                });
                const dur = metrics.duration;
                const pos = metrics.currentTime;
                const streamKey = String(stream?.id || stream?.url || stream?.directUrl || '');
                if (prematureEndRetryRef.current.key !== streamKey) {
                  prematureEndRetryRef.current = { key: streamKey, count: 0 };
                }
                if (dur > 60 && pos > 1 && pos < dur - 20 && prematureEndRetryRef.current.count < 3) {
                  prematureEndRetryRef.current.count += 1;
                  resumeAtRef.current = pos;
                  if (serverCanTransmux && effectiveMediaUrl.includes('/api/proxy/transmux?')) {
                    if (!isServerlessBackend && !transmuxModeFallbackTriedRef.current.toHls) {
                      transmuxModeFallbackTriedRef.current.toHls = true;
                      setForceContinuousTransmux(false);
                      setPreferSegmentedHls(true);
                    } else {
                      setTransmuxStartOffset(Math.floor(pos));
                    }
                    startBuffering(true);
                    return;
                  }
                  try {
                    if (v) {
                      v.currentTime = pos + 0.5;
                      v.play().catch(() => {});
                      return;
                    }
                  } catch {}
                }
                setIsPlaying(false);
                stopBuffering();
                if (onEnded) onEnded();
                if (
                  autoplayFilters.autoplayNextEpisode &&
                  nextEpisode &&
                  onSelectEpisode &&
                  upNextDismissedKey !== upNextKey
                ) {
                  onSelectEpisode(nextEpisode.seasonNumber, nextEpisode.episodeNumber);
                }
              }}
              onError={handleVideoError}
            >
              {stream.subtitles?.map((sub, i) => (
                <track
                  key={sub.id || i}
                  kind="subtitles"
                  src={sub.url ? (sub.url.startsWith('blob:') ? sub.url : sub.url.startsWith('/') ? resolveApiUrl(sub.url) : resolveApiUrl(`/api/proxy/subtitle?url=${encodeURIComponent(sub.url)}`)) : ''}
                  srcLang={sub.lang}
                  label={sub.label || sub.lang}
                />
              ))}
              {torrentStatus?.subtitleFiles?.map((sub, i) => (
                <track
                  key={`tor-sub-${sub.index ?? i}`}
                  kind="subtitles"
                  src={sub.url ? (sub.url.startsWith('blob:') ? sub.url : sub.url.startsWith('/') ? resolveApiUrl(sub.url) : resolveApiUrl(`/api/proxy/subtitle?url=${encodeURIComponent(sub.url)}`)) : ''}
                  srcLang={sub.lang}
                  label={sub.name}
                />
              ))}
            </video>

            {/* Software Brightness Dimming Scrim (swipe left vertical gesture) */}
            {brightness < 100 && (
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-black pointer-events-none z-[12] transition-opacity duration-75"
                style={{ opacity: Math.max(0, Math.min(0.78, ((100 - brightness) / 100) * 0.78)) }}
              />
            )}

            {/* Touch Gesture Indicators (Modern side bars / top-center seek / 2x speed, or Legacy pill) */}
            <NuvioGestureOverlay
              useLegacyLayout={nuvioPrefs.useLegacyLayout}
              activeGesture={activeTouchGesture}
              brightnessPercent={brightness}
              volumePercent={volume}
              isMuted={isMuted}
              seekPreviewTime={gestureSeekPreviewSec}
              seekDeltaSec={gestureSeekDeltaSec}
              accent={nuvioAccent}
            />

            {/* Keyboard 2x Hold Speed Indicator (when not already driven by touch gesture) */}
            {isSpeedBoostHeld && activeTouchGesture !== 'speed' && (
              <div className="absolute top-10 left-1/2 -translate-x-1/2 z-30 text-sm sm:text-base font-bold text-white [text-shadow:0_2px_10px_rgba(0,0,0,0.95)] flex items-center gap-1.5 pointer-events-none">
                <span>2x</span>
                <FastForward className="w-4 h-4 fill-current" style={{ color: nuvioAccent.hex }} />
              </div>
            )}

            {/* Floating Autoplay Unmute Button */}
            {(autoplayMuted || (isMuted && isPlaying && !isSpeedBoostHeld && !isScreenLocked)) && (
              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  if (videoRef.current) {
                    videoRef.current.muted = false;
                    setIsMuted(false);
                    setAutoplayMuted(false);
                  }
                }}
                onDoubleClick={e => e.stopPropagation()}
                style={{ backgroundColor: nuvioAccent.hex, color: nuvioAccent.contrastText }}
                className="absolute top-16 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-4 min-h-[40px] rounded-xl text-xs sm:text-sm font-bold shadow-2xl transition-transform hover:scale-105 active:scale-95 cursor-pointer whitespace-nowrap"
              >
                <VolumeX className="w-4 h-4 shrink-0" />
                <span className="sm:hidden">Muted · Tap to unmute</span>
                <span className="hidden sm:inline">Audio Muted by Browser · Tap to unmute</span>
              </button>
            )}

            {/* Keyboard/Wheel Volume OSD Indicator */}
            {showVolumeOsd && !activeTouchGesture && (
              <div className="absolute top-1/2 left-6 -translate-y-1/2 z-30 px-3.5 py-2.5 rounded-2xl bg-[#0d0e14]/90 backdrop-blur-xl border border-white/12 shadow-2xl flex items-center gap-3 pointer-events-none">
                <VolumeOsdIcon className="w-5 h-5 shrink-0" style={{ color: nuvioAccent.hex }} />
                <div className="w-24 h-1.5 rounded-full bg-white/20 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-[width] duration-75"
                    style={{ width: `${isMuted ? 0 : volume}%`, backgroundColor: nuvioAccent.hex }}
                  />
                </div>
                <span className="text-xs font-mono text-white tabular-nums w-9 text-right">
                  {isMuted ? '0%' : `${volume}%`}
                </span>
              </div>
            )}

            {/* Double-tap / Keyboard Seek OSD Indicator */}
            {seekOsd && !activeTouchGesture && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-25">
                <div className="px-5 py-3 rounded-2xl bg-[#0d0e14]/90 backdrop-blur-xl border border-white/12 shadow-2xl flex items-center gap-2.5 text-white">
                  {seekOsd.deltaSec >= 0 ? (
                    <RotateCw className="w-5 h-5" style={{ color: nuvioAccent.hex }} />
                  ) : (
                    <RotateCcw className="w-5 h-5" style={{ color: nuvioAccent.hex }} />
                  )}
                  <span className="text-sm font-mono font-bold tabular-nums">
                    {seekOsd.deltaSec >= 0 ? `+${seekOsd.deltaSec}s` : `${seekOsd.deltaSec}s`}
                  </span>
                  <span className="text-xs font-mono text-zinc-400 tabular-nums">
                    ({formatPlayerTime(seekOsd.targetSec)})
                  </span>
                </div>
              </div>
            )}

            {/* Custom Subtitle Overlay with Nuvio Styling (Font, Shadow, SDH Strip) */}
            {renderedSubtitleText && !showPauseIdleOverlay && (
              <div
                className="absolute inset-x-4 flex justify-center pointer-events-none z-20 transition-all duration-200"
                style={{
                  bottom: overlayVisible
                    ? `calc(${subtitleVerticalOffsetPercent}% + 108px)`
                    : `${subtitleVerticalOffsetPercent + 3}%`
                }}
              >
                <div
                  className={`max-w-[90%] px-3.5 py-1.5 rounded-lg text-center leading-snug whitespace-pre-line ${
                    nuvioPrefs.subtitleBg === 'box'
                      ? 'bg-black/92 shadow-xl'
                      : nuvioPrefs.subtitleBg === 'none'
                        ? 'bg-transparent'
                        : 'bg-black/68 shadow-lg'
                  } ${nuvioPrefs.subtitleBold ? 'font-bold' : 'font-medium'}`}
                  style={{
                    fontSize: `${Math.max(12, Math.min(60, Math.round((nuvioPrefs.subtitleFontSizePx || 16) * (subtitleSizePercent / 100))))}px`,
                    color: getSubtitleColorHex(nuvioPrefs.subtitleColor),
                    fontFamily: getSubtitleFontCss(nuvioPrefs.subtitleFont),
                    textShadow: buildSubtitleTextShadowCss(
                      nuvioPrefs.subtitleOutlineWidthPx,
                      nuvioPrefs.subtitleShadow
                    )
                  }}
                >
                  {renderedSubtitleText}
                </div>
              </div>
            )}

            {/* Opening Artwork Overlay (shown smoothly until first video frame renders) */}
            <NuvioOpeningOverlay
              visible={showOpening}
              mediaTitle={mediaTitle}
              logoUrl={mediaDetails?.logoUrl}
              backdropUrl={mediaDetails?.backdropUrl || mediaDetails?.posterUrl}
              statusMessage={openingStatusText}
              torrentProgressPct={torrentStatus?.progress ?? null}
              accent={nuvioAccent}
              onBack={onClose ? handleBackClick : undefined}
            />

            {/* Parental Guide Overlay (brief 5s accent-bar advisory on playback start) */}
            <NuvioParentalGuideOverlay
              visible={showParentalGuide && hasPresentedFrame && !overlayVisible}
              items={parentalAdvisoryItems}
              accent={nuvioAccent}
            />

            {/* Nuvio Pause Metadata Overlay */}
            <NuvioPauseOverlay
              visible={showPauseIdleOverlay}
              mediaTitle={mediaTitle}
              logoUrl={mediaDetails?.logoUrl}
              episodeCode={episodeCode}
              episodeTitle={currentEpisodeTitle}
              year={mediaDetails?.year}
              quality={stream.quality || stream.resolution}
              overview={mediaDetails?.overview}
              currentTime={currentTime}
              duration={duration}
              accent={nuvioAccent}
              onResume={handleTogglePlay}
            />

            {/* Stream Info Overlay (NuvioMobile StreamInfoOverlay) */}
            <NuvioStreamInfoOverlay
              visible={showStreamInfo && !isScreenLocked}
              onClose={() => setShowStreamInfo(false)}
              sourceName={stream.serverName || stream.name}
              addonName={stream.addonName}
              filename={stream.title}
              engineLabel={activeEngineLabel}
              resolution={stream.quality || stream.resolution}
              videoCodec={stream.videoCodec}
              audioCodec={stream.audioCodec || activeAudioTrackObj?.codec}
              audioTrackLabel={activeAudioTrackObj?.label}
              subtitleLabel={activeSubtitle?.label}
              subtitleSource={activeSubtitle?.source || activeSubtitle?.origin}
              bufferedAheadSec={Math.max(0, bufferedEnd - currentTime)}
              accent={nuvioAccent}
            />

            {/* Legacy Buffering Spinner & Legacy Center Play Button */}
            {nuvioPrefs.useLegacyLayout && isBuffering && !playerError && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
                <div className="w-14 h-14 rounded-full bg-black/65 backdrop-blur-md border border-white/15 shadow-2xl flex items-center justify-center">
                  <div
                    className="w-8 h-8 rounded-full border-[3px] border-white/15 animate-spin"
                    style={{ borderTopColor: nuvioAccent.hex }}
                  />
                </div>
              </div>
            )}

            {nuvioPrefs.useLegacyLayout && !isPlaying && !isBuffering && !playerError && !activeMenu && !isDrawerOpen && !showPauseIdleOverlay && !isScreenLocked && (
              <button
                type="button"
                aria-label="Play video"
                onClick={e => {
                  e.stopPropagation();
                  handleTogglePlay();
                }}
                onDoubleClick={e => e.stopPropagation()}
                style={{
                  backgroundColor: nuvioAccent.hex,
                  color: nuvioAccent.contrastText,
                  boxShadow: `0 0 42px ${nuvioAccent.glow}`
                }}
                className="absolute w-16 h-16 rounded-full flex items-center justify-center hover:scale-105 active:scale-95 transition-all cursor-pointer z-20"
              >
                <Play className="w-7 h-7 fill-current ml-1" />
              </button>
            )}

            {/* Modern Buffering Spinner when controls are hidden */}
            {!nuvioPrefs.useLegacyLayout && !overlayVisible && isBuffering && !showOpening && !playerError && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
                <div
                  className="w-10 h-10 rounded-full border-[3px] border-white/20 animate-spin"
                  style={{ borderTopColor: nuvioAccent.hex }}
                />
              </div>
            )}

            {/* Nuvio Modals Layer (Subtitles, Audio, Speed, Options, Statistics, Engine) */}
            {activeMenu && !isScreenLocked && (
              <div
                onClick={e => {
                  e.stopPropagation();
                  setActiveMenu(null);
                }}
                className="absolute inset-0 z-40 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
              >
                {activeMenu === 'subtitles' && (
                  <StremioSubtitlesMenu
                    subtitles={allSubtitles}
                    activeSubtitleId={activeSubtitleId}
                    onSelectSubtitle={handleSelectSubtitleTrack}
                    subtitleDelaySec={subtitleDelaySec}
                    onChangeSubtitleDelay={setSubtitleDelaySec}
                    subtitleSizePercent={subtitleSizePercent}
                    onChangeSubtitleSize={next => {
                      setSubtitleSizePercent(next);
                      try {
                        localStorage.setItem('stremio_sub_size', String(next));
                      } catch {}
                    }}
                    subtitleVerticalOffsetPercent={subtitleVerticalOffsetPercent}
                    onChangeSubtitleVerticalOffset={next => {
                      setSubtitleVerticalOffsetPercent(next);
                      try {
                        localStorage.setItem('stremio_sub_offset', String(next));
                      } catch {}
                    }}
                    subtitleColor={nuvioPrefs.subtitleColor}
                    onChangeSubtitleColor={color => updateNuvioPrefs({ subtitleColor: color })}
                    subtitleBg={nuvioPrefs.subtitleBg}
                    onChangeSubtitleBg={bg => updateNuvioPrefs({ subtitleBg: bg })}
                    subtitleBold={nuvioPrefs.subtitleBold}
                    onChangeSubtitleBold={bold => updateNuvioPrefs({ subtitleBold: bold })}
                    subtitleFont={nuvioPrefs.subtitleFont}
                    onChangeSubtitleFont={font => updateNuvioPrefs({ subtitleFont: font })}
                    subtitleShadow={nuvioPrefs.subtitleShadow}
                    onChangeSubtitleShadow={shadow => updateNuvioPrefs({ subtitleShadow: shadow })}
                    stripSdh={nuvioPrefs.stripSdh}
                    onChangeStripSdh={strip => updateNuvioPrefs({ stripSdh: strip })}
                    onResetSubtitleAppearance={() => {
                      setSubtitleDelaySec(0);
                      setSubtitleSizePercent(100);
                      setSubtitleVerticalOffsetPercent(5);
                      try {
                        localStorage.setItem('stremio_sub_size', '100');
                        localStorage.setItem('stremio_sub_offset', '5');
                      } catch {}
                      updateNuvioPrefs({
                        subtitleColor: DEFAULT_NUVIO_PLAYER_PREFS.subtitleColor,
                        subtitleBg: DEFAULT_NUVIO_PLAYER_PREFS.subtitleBg,
                        subtitleBold: DEFAULT_NUVIO_PLAYER_PREFS.subtitleBold,
                        subtitleFont: DEFAULT_NUVIO_PLAYER_PREFS.subtitleFont,
                        subtitleShadow: DEFAULT_NUVIO_PLAYER_PREFS.subtitleShadow,
                        stripSdh: DEFAULT_NUVIO_PLAYER_PREFS.stripSdh
                      });
                    }}
                    accent={nuvioAccent}
                    canDownloadSubtitle={parsedSubtitleCues.length > 0}
                    onDownloadActiveSubtitle={handleDownloadActiveSubtitle}
                    onUploadSubtitleFile={handleUploadSubtitleFile}
                    onRefreshSubtitles={handleRefreshSubtitles}
                    isRefreshingSubtitles={isRefreshingSubtitles}
                    onOpenManualSync={handleOpenManualSubtitleSync}
                    onClose={() => setActiveMenu(null)}
                  />
                )}

                {activeMenu === 'subtitleSync' && (
                  <ManualSubtitleSyncModal
                    cues={parsedSubtitleCues}
                    trackLabel={activeSubtitle?.label}
                    hasActiveTrack={activeSubtitleId !== 'off' && Boolean(activeSubtitle)}
                    isLoadingCues={isLoadingSubtitleCues}
                    capturedTimeSec={syncCapturedTimeSec}
                    currentDelaySec={subtitleDelaySec}
                    onCaptureCurrentTime={() => setSyncCapturedTimeSec(Math.max(0, getLivePlaybackTimeSec()))}
                    onChangeCapturedTime={setSyncCapturedTimeSec}
                    onApplyDelay={handleApplyManualSubtitleSync}
                    onOpenSubtitlesMenu={() => setActiveMenu('subtitles')}
                    onClose={() => setActiveMenu(null)}
                    accent={nuvioAccent}
                  />
                )}

                {activeMenu === 'audio' && (
                  <StremioAudioMenu
                    tracks={audioTracks}
                    selectedTrackId={effectiveSelectedAudioId}
                    onSelectTrack={handleSelectAudioTrack}
                    audioDelaySec={audioDelaySec}
                    onChangeAudioDelay={setAudioDelaySec}
                    amplificationDb={nuvioPrefs.audioAmplificationDb}
                    onChangeAmplificationDb={db => {
                      updateNuvioPrefs({ audioAmplificationDb: db });
                      setVolumeBoost(Math.round(100 + (db / 6) * 100));
                    }}
                    keepAmplification={nuvioPrefs.keepAudioAmplification}
                    onChangeKeepAmplification={keep =>
                      updateNuvioPrefs({ keepAudioAmplification: keep })
                    }
                    nightModeLevel={nuvioPrefs.nightModeLevel}
                    onChangeNightModeLevel={lvl => {
                      updateNuvioPrefs({ nightModeLevel: lvl });
                      setNightModeDrc(lvl !== 'off');
                    }}
                    isTransmuxing={usingTransmux}
                    accent={nuvioAccent}
                    onOpenVlcHub={() => {
                      setActiveMenu(null);
                      setShowVlcModal(true);
                    }}
                    onClose={() => setActiveMenu(null)}
                  />
                )}

                {activeMenu === 'speed' && (
                  <StremioSpeedMenu
                    playbackRate={playbackRate}
                    onChangePlaybackRate={handlePlaybackRateChange}
                    accent={nuvioAccent}
                  />
                )}

                {activeMenu === 'options' && (
                  <StremioOptionsMenu
                    streamUrl={playableUrl}
                    externalStreamUrl={externalStreamUrl}
                    isMagnet={isMagnet}
                    copiedLink={copiedLink}
                    copiedInfo={copiedInfo}
                    onCopyLink={handleCopyLink}
                    onCopyPlaybackInfo={handleCopyPlaybackInfo}
                    onOpenInVlc={() => {
                      setActiveMenu(null);
                      handleOpenExternalPlayer();
                    }}
                    onOpenExternalModal={() => {
                      setActiveMenu(null);
                      setShowExternalModal(true);
                    }}
                    onOpenVlcModal={() => {
                      setActiveMenu(null);
                      setShowVlcModal(true);
                    }}
                    onOpenStatistics={() => setActiveMenu('statistics')}
                    canPiP={canPiP}
                    onTogglePiP={() => {
                      setActiveMenu(null);
                      void handleTogglePiP();
                    }}
                    videoScale={videoScale}
                    onCycleVideoScale={handleCycleVideoScale}
                    canDownloadSubtitle={parsedSubtitleCues.length > 0}
                    onDownloadSubtitle={handleDownloadActiveSubtitle}
                    canUseExoPlayer={canUseExoPlayer && Boolean(externalStreamUrl || playableUrl)}
                    onOpenInExoPlayer={() => {
                      setActiveMenu(null);
                      void handleOpenInExoPlayer();
                    }}
                    nuvioPrefs={nuvioPrefs}
                    onUpdateNuvioPrefs={updateNuvioPrefs}
                    autoplayFilters={autoplayFilters}
                    onUpdateAutoplayFilters={updateAutoplayFilters}
                    accent={nuvioAccent}
                  />
                )}

                {activeMenu === 'statistics' && (
                  <StremioStatisticsMenu
                    activeEngineLabel={activeEngineLabel}
                    resolvedEngine={engineFailoverState.activeEngine}
                    resolvedRule={engineFailoverState.resolvedRule}
                    manualEngineOverride={manualEngineOverride}
                    onChangeEngineOverride={handleChangeEngineOverride}
                    failoverUsed={engineFailoverState.failoverUsed}
                    resolution={stream.quality || stream.resolution}
                    videoCodec={stream.videoCodec}
                    audioCodec={stream.audioCodec}
                    bufferedAheadSeconds={Math.max(0, bufferedEnd - currentTime)}
                    usingProxy={usingProxy}
                    usingTransmux={usingTransmux}
                    onToggleProxy={() => setUsingProxy(prev => !prev)}
                    onTriggerTransmux={() => {
                      setPlayerError(null);
                      setUsingTransmux(prev => !prev);
                      startBuffering(true);
                    }}
                    canTransmux={serverCanTransmux && !pixeldrainResolved?.isNotFound}
                    hlsLevels={hlsLevels}
                    activeHlsLevel={activeHlsLevel}
                    onSelectHlsLevel={handleSelectHlsLevel}
                    torrentStatus={torrentStatus}
                    accent={nuvioAccent}
                  />
                )}

                {activeMenu === 'engine' && (
                  <NuvioEngineModal
                    activeEngineLabel={activeEngineLabel}
                    resolvedEngine={engineFailoverState.activeEngine}
                    manualEngineOverride={manualEngineOverride}
                    onChangeEngineOverride={handleChangeEngineOverride}
                    canUseExoPlayer={canUseExoPlayer && Boolean(externalStreamUrl || playableUrl)}
                    onOpenInExoPlayer={() => {
                      setActiveMenu(null);
                      void handleOpenInExoPlayer();
                    }}
                    usingProxy={usingProxy}
                    onToggleProxy={() => setUsingProxy(prev => !prev)}
                    usingTransmux={usingTransmux}
                    canTransmux={serverCanTransmux && !pixeldrainResolved?.isNotFound}
                    onTriggerTransmux={() => {
                      setPlayerError(null);
                      setUsingTransmux(prev => !prev);
                      startBuffering(true);
                    }}
                    onOpenStreamStats={() => {
                      setActiveMenu(null);
                      setShowStreamInfo(true);
                    }}
                    onClose={() => setActiveMenu(null)}
                    accent={nuvioAccent}
                  />
                )}
              </div>
            )}

            {/* Skip Intro / Recap / Credits Action & 8s Undo Skip Button (bottom-left NuvioMobile placement) */}
            {undoSkipState && !isScreenLocked && !activeMenu && !showUpNext ? (
              <NuvioUndoSkipButton
                controlsVisible={overlayVisible}
                accent={nuvioAccent}
                onUndo={() => {
                  const target = undoSkipState.fromSec;
                  setUndoSkipState(null);
                  seekToSeconds(clampSeekTargetSeconds(target, duration));
                }}
              />
            ) : (
              visibleSkipSegment &&
              !isScreenLocked &&
              !activeMenu &&
              !showUpNext && (
                <NuvioSkipSegmentButton
                  segment={visibleSkipSegment}
                  currentTime={currentTime}
                  controlsVisible={overlayVisible}
                  autoSkipCountdown={autoSkipCountdown}
                  accent={nuvioAccent}
                  onSkip={() => executeSkipSegment(visibleSkipSegment)}
                  onCancelAutoSkip={() => {
                    setAutoSkipCountdown(null);
                    setCancelledAutoSkipKey(activeSkipKey);
                  }}
                  onDismiss={() => setDismissedSkipKey(activeSkipKey)}
                />
              )
            )}

            {/* Next Episode Card (NuvioMobile NextEpisodeCard) */}
            {showUpNext && nextEpisode && onSelectEpisode && !isScreenLocked && (
              <NuvioNextEpisodeCard
                nextEpisode={nextEpisode}
                countdownSeconds={Math.max(0, Math.ceil(remainingSeconds))}
                controlsVisible={overlayVisible}
                accent={nuvioAccent}
                onPlayNext={() =>
                  onSelectEpisode(nextEpisode.seasonNumber, nextEpisode.episodeNumber)
                }
                onDismiss={() => setUpNextDismissedKey(upNextKey)}
              />
            )}

            {/* Primary Controls: NuvioMobile Modern Layout (default) OR Legacy Layout */}
            {nuvioPrefs.useLegacyLayout ? (
              <StremioControlBar
                visible={overlayVisible}
                isPlaying={isPlaying}
                onTogglePlay={handleTogglePlay}
                skipStepSeconds={nuvioPrefs.skipStepSeconds}
                onSkipBackward={handleSkipBackward}
                onSkipForward={handleSkipForward}
                hasNextEpisode={Boolean(nextEpisode && onSelectEpisode)}
                onNextEpisode={
                  nextEpisode && onSelectEpisode
                    ? () => onSelectEpisode(nextEpisode.seasonNumber, nextEpisode.episodeNumber)
                    : undefined
                }
                volume={volume}
                isMuted={isMuted}
                onToggleMute={handleToggleMute}
                onVolumeChange={handleVolumeChange}
                currentTime={currentTime}
                duration={duration}
                bufferedEnd={bufferedEnd}
                playbackRate={playbackRate}
                loopA={loopA}
                loopB={loopB}
                skipSegments={skipSegments}
                accent={nuvioAccent}
                onSeek={seekToSeconds}
                onSeekStart={() => setIsSeekingTimeline(true)}
                onSeekEnd={() => setIsSeekingTimeline(false)}
                activeMenu={activeMenu}
                onToggleMenu={menu => {
                  setIsDrawerOpen(false);
                  setActiveMenu(prev => (prev === menu ? null : menu));
                }}
                hasActiveSubtitles={activeSubtitleId !== 'off'}
                subtitlesCount={allSubtitles.length}
                videoScale={videoScale}
                onCycleVideoScale={handleCycleVideoScale}
                canPiP={canPiP}
                onTogglePiP={() => void handleTogglePiP()}
                isFullscreen={isFullscreen}
                onToggleFullscreen={() => void handleToggleFullscreen()}
                hasDrawerContent={hasDrawerContent}
                isDrawerOpen={isDrawerOpen}
                onToggleDrawer={() => {
                  setActiveMenu(null);
                  setDrawerTab('sources');
                  setIsDrawerOpen(prev => !prev);
                }}
                onLockScreen={() => {
                  setActiveMenu(null);
                  setIsDrawerOpen(false);
                  setIsScreenLocked(true);
                }}
                onOpenManualSubtitleSync={handleOpenManualSubtitleSync}
              />
            ) : (
              <NuvioModernControls
                visible={overlayVisible}
                isPlaying={isPlaying}
                isBuffering={isBuffering}
                mediaTitle={mediaTitle}
                episodeCode={episodeCode}
                episodeTitle={currentEpisodeTitle}
                stream={stream}
                currentTime={currentTime}
                duration={duration}
                bufferedEnd={bufferedEnd}
                playbackRate={playbackRate}
                skipStepSeconds={nuvioPrefs.skipStepSeconds}
                skipSegments={skipSegments}
                chapters={chapters}
                showChapterTitle={nuvioPrefs.showChapterTitle}
                hideDetailsForSkip={hideDetailsForSkip}
                accent={nuvioAccent}
                activeMenu={activeMenu}
                hasActiveSubtitles={activeSubtitleId !== 'off'}
                hasNextEpisode={Boolean(nextEpisode && onSelectEpisode)}
                hasEpisodesTab={Boolean(
                  onSelectEpisode && (episodes.length > 0 || seasons.length > 0 || isLoadingEpisodes)
                )}
                hasSourcesTab={availableStreams.length > 0}
                videoScale={videoScale}
                canPiP={canPiP}
                showStreamInfo={showStreamInfo}
                showOsdClock={nuvioPrefs.showOsdClock}
                osdClockText={osdClockText}
                resumedFromSec={resumedFromSec}
                onResetResume={() => {
                  setResumedFromSec(0);
                  resumeAtRef.current = 0;
                  seekToSeconds(0);
                }}
                onClose={onClose ? handleBackClick : undefined}
                onTogglePlay={handleTogglePlay}
                onSkipBackward={handleSkipBackward}
                onSkipForward={handleSkipForward}
                onNextEpisode={
                  nextEpisode && onSelectEpisode
                    ? () => onSelectEpisode(nextEpisode.seasonNumber, nextEpisode.episodeNumber)
                    : undefined
                }
                onSeek={seekToSeconds}
                onSeekStart={() => setIsSeekingTimeline(true)}
                onSeekEnd={() => setIsSeekingTimeline(false)}
                onToggleMenu={menu => {
                  setIsDrawerOpen(false);
                  setActiveMenu(prev => (prev === menu ? null : menu));
                }}
                onLongPressSubtitles={handleToggleLastSubtitle}
                onOpenSidePanel={tab => {
                  setActiveMenu(null);
                  setDrawerTab(tab);
                  setIsDrawerOpen(true);
                }}
                onCycleVideoScale={handleCycleVideoScale}
                onOpenExternalPlayers={() => {
                  setActiveMenu(null);
                  setShowExternalModal(true);
                }}
                onToggleStreamInfo={() => setShowStreamInfo(prev => !prev)}
                onTogglePiP={() => void handleTogglePiP()}
                onLockScreen={() => {
                  setActiveMenu(null);
                  setIsDrawerOpen(false);
                  setShowStreamInfo(false);
                  setIsScreenLocked(true);
                  showLockHudTemporarily(true);
                }}
                onOpenEngineSwitcher={() => {
                  setIsDrawerOpen(false);
                  setActiveMenu(prev => (prev === 'engine' ? null : 'engine'));
                }}
                onOpenManualSubtitleSync={handleOpenManualSubtitleSync}
                onInteract={resetHideControlsTimer}
              />
            )}
          </>
        ) : isEmbed ? (
          /* Scenario 2: Verified Safe HTML Embed Player (Never navigates parent window) */
          <iframe
            key={effectiveMediaUrl}
            src={effectiveMediaUrl}
            title={`${mediaTitle} - Stream`}
            className="w-full h-full border-0"
            /* STRICT SANDBOX: allow-forms allow-scripts allow-same-origin allow-presentation.
               CRITICAL FIX: NO allow-top-navigation or allow-top-navigation-by-user-activation,
               which eliminates redirecting back to home page on click! */
            sandbox="allow-forms allow-scripts allow-same-origin allow-presentation"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
            referrerPolicy="no-referrer-when-downgrade"
            allowFullScreen
            onError={() => setPlayerError('Embed player failed to load in sandbox.')}
          />
        ) : isMagnet ? (
          /* Scenario 3: P2P / Torrent Stream Connecting */
          <div className="p-6 max-w-md w-full text-center flex flex-col items-center gap-3.5 bg-[#0e0f16]/90 rounded-2xl border border-white/12 shadow-2xl">
            <div className="w-12 h-12 rounded-2xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
              {torrentError ? (
                <AlertCircle className="w-6 h-6 text-amber-400" />
              ) : (
                <RefreshCw className="w-6 h-6 animate-spin" />
              )}
            </div>
            <div className="flex flex-col gap-1">
              <h3 className="text-sm font-bold text-white font-display">
                {torrentError ? 'Torrent Connection Issue' : 'Connecting to BitTorrent Swarm...'}
              </h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                {torrentError
                  ? torrentError
                  : `Fetching torrent metadata${torrentStatus ? ` (${torrentStatus.peers} peers connected)` : ''} for in-browser playback.`}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 w-full pt-1">
              <button
                type="button"
                onClick={() => setTorrentRetryTick(t => t + 1)}
                className="flex items-center gap-1.5 px-4 min-h-[40px] rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-bold transition-all shadow-md cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>

              <button
                type="button"
                onClick={handleCopyLink}
                className="flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold transition-all cursor-pointer"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5 text-amber-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedLink ? 'Copied' : 'Copy Magnet'}</span>
              </button>

              {onLaunchNuvio && (
                <button
                  type="button"
                  onClick={onLaunchNuvio}
                  className="flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 text-xs font-bold transition-all cursor-pointer"
                >
                  <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Nuvio</span>
                </button>
              )}
            </div>
          </div>
        ) : isMkv ? (
          /* Scenario 4: MKV Container Format */
          <div className="p-6 max-w-md w-full text-center flex flex-col items-center gap-3.5 bg-[#0e0f16]/90 rounded-2xl border border-white/12 shadow-2xl">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <Film className="w-6 h-6" />
            </div>
            <div className="flex flex-col gap-1">
              <h3 className="text-sm font-bold text-white font-display">
                MKV Container Requires External Player
              </h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Standard web browsers only decode MP4/WebM. Play this stream in VLC, MPV, Kodi, or Nuvio Mobile.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 w-full pt-1">
              {canUseExoPlayer && (
                <button
                  type="button"
                  onClick={() => void handleOpenInExoPlayer()}
                  className="flex items-center gap-1.5 px-4 min-h-[40px] rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-bold transition-all shadow-md cursor-pointer"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Play in ExoPlayer</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleCopyLink}
                className="flex items-center gap-1.5 px-4 min-h-[40px] rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition-all shadow-md cursor-pointer"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedLink ? 'Stream URL Copied' : 'Copy Stream URL'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const configs = buildExternalPlayerConfigs(externalStreamUrl, mediaTitle);
                  const kodi = configs.find(c => c.id === 'kodi');
                  if (kodi) launchExternalPlayer(kodi, handleCopyLink);
                }}
                className="flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-xl bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border border-sky-500/30 text-xs font-semibold transition-all cursor-pointer"
              >
                <Tv className="w-3.5 h-3.5 text-sky-400" />
                <span>Play in Kodi</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const configs = buildExternalPlayerConfigs(externalStreamUrl, mediaTitle);
                  const vlc = configs.find(c => c.id === 'vlc');
                  if (vlc) launchExternalPlayer(vlc, handleCopyLink);
                  else handleOpenExternalPlayer();
                }}
                className="flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold border border-white/10 transition-all cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open in VLC</span>
              </button>
            </div>
          </div>
        ) : (
          /* Scenario 5: External Download Mirror or Unsupported format */
          <div className="p-6 max-w-md w-full text-center flex flex-col items-center gap-3.5 bg-[#0e0f16]/90 rounded-2xl border border-white/12 shadow-2xl">
            <div className="w-12 h-12 rounded-2xl bg-blue-500/20 border border-blue-500/30 flex items-center justify-center text-blue-400">
              <ExternalLink className="w-6 h-6" />
            </div>
            <div className="flex flex-col gap-1">
              <h3 className="text-sm font-bold text-white font-display">
                External Download Mirror
              </h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                This link points to an external file host ({stream.serverName || 'Mirror'}). Opening in a direct tab avoids iframe download prompts.
              </p>
            </div>

            <div className="flex items-center justify-center gap-2 w-full pt-1">
              <a
                href={playableUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 px-4 min-h-[40px] rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-bold transition-all shadow-md"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Mirror in New Tab</span>
              </a>
              <button
                type="button"
                onClick={handleCopyLink}
                className="min-w-[40px] min-h-[40px] rounded-xl bg-white/10 hover:bg-white/15 text-zinc-300 flex items-center justify-center cursor-pointer"
                title="Copy URL"
              >
                {copiedLink ? <Check className="w-4 h-4 text-amber-400" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
          </div>
        )}
        {!isDirectVideo && !nuvioPrefs.useLegacyLayout && onClose && (
          <button
            type="button"
            data-testid="player-back-btn"
            onClick={e => {
              e.stopPropagation();
              handleBackClick();
            }}
            aria-label="Go back"
            title="Back"
            className="absolute top-4 right-5 z-[35] w-11 h-11 rounded-full bg-black/55 hover:bg-black/75 border border-white/15 text-white flex items-center justify-center transition-colors cursor-pointer shadow-lg"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Right-Edge Side Panel (Sources, Episodes, Chapters) */}
      <StremioSideDrawer
        isOpen={isDrawerOpen}
        initialTab={drawerTab}
        onClose={() => setIsDrawerOpen(false)}
        onToggle={() => {
          setActiveMenu(null);
          setIsDrawerOpen(prev => !prev);
        }}
        showEdgeHandle={overlayVisible && !isScreenLocked}
        mediaTitle={mediaTitle}
        logoUrl={mediaDetails?.logoUrl}
        mediaType={mediaType}
        year={mediaDetails?.year}
        overview={mediaDetails?.overview}
        posterUrl={mediaDetails?.posterUrl}
        episodeCode={episodeCode}
        accent={nuvioAccent}
        availableStreams={availableStreams}
        activeStream={stream}
        onSelectStream={onSelectStream}
        seasons={seasons}
        selectedSeason={selectedSeason}
        onSelectSeason={onSelectSeason}
        episodes={episodes}
        isLoadingEpisodes={isLoadingEpisodes}
        currentSeason={currentSeason}
        currentEpisode={currentEpisode}
        onSelectEpisode={onSelectEpisode}
        chapters={chapters}
        currentTime={currentTime}
        onJumpToChapter={sec => seekToSeconds(sec)}
        autoplayFilters={autoplayFilters}
      />

      {/* External Players Modal */}
      <PlayerExternalModal
        isOpen={showExternalModal}
        onClose={() => setShowExternalModal(false)}
        title={mediaTitle}
        targets={buildExternalPlayerConfigs(externalStreamUrl, mediaTitle)}
        streamUrl={externalStreamUrl || playableUrl}
        copiedLink={copiedLink}
        onCopyLink={handleCopyLink}
      />

      {/* Error Modal Overlay (delayed 6s, strictly hidden whenever video is actively playing) */}
      {visiblePlayerError && !isPlaying && (
        <NuvioErrorModal
          message={visiblePlayerError}
          accent={nuvioAccent}
          canGoBack={Boolean(onClose)}
          onGoBack={onClose ? handleBackClick : undefined}
          onDismiss={() => {
            setPlayerError(null);
            setVisiblePlayerError(null);
          }}
          hasNextSource={Boolean(onSelectStream && availableStreams.length > 1)}
          onTryNextSource={() => {
            if (!onSelectStream) return;
            const currentKey = sourceFallbackKey(stream);
            if (currentKey) triedFallbackKeysRef.current.add(currentKey);
            const nextCandidate = nextNuvioSourceFallbackCandidate({
              streams: availableStreams,
              triedKeys: triedFallbackKeysRef.current,
              failedAddonName: stream.addonName,
              failedInfoHash: stream.infoHash
            });
            if (nextCandidate) {
              setPlayerError(null);
              triedFallbackKeysRef.current.add(sourceFallbackKey(nextCandidate));
              onSelectStream(nextCandidate);
            }
          }}
          canTransmux={serverCanTransmux && isDirectVideo && !pixeldrainResolved?.isNotFound}
          transmuxLabel={
            usingTransmux && !forceContinuousTransmux
              ? 'Try MP4 Transmux'
              : usingTransmux && forceContinuousTransmux && !isServerlessBackend
                ? 'Try HLS Transmux'
                : 'Transmux'
          }
          onTriggerTransmux={() => {
            setPlayerError(null);
            if (usingTransmux && !forceContinuousTransmux) {
              setForceContinuousTransmux(true);
            } else if (usingTransmux && forceContinuousTransmux && !isServerlessBackend) {
              setForceContinuousTransmux(false);
            } else {
              setForceContinuousTransmux(!isServerlessBackend);
              setUsingTransmux(true);
            }
            startBuffering(true);
          }}
          canUseProxy={!usingProxy && isDirectVideo && !pixeldrainResolved?.isNotFound}
          onUseProxy={() => {
            setPlayerError(null);
            setUsingProxy(true);
          }}
          canUseExoPlayer={canUseExoPlayer && Boolean(externalStreamUrl || playableUrl)}
          onOpenInExoPlayer={() => void handleOpenInExoPlayer()}
          externalStreamUrl={externalStreamUrl}
          onOpenInVlc={handleOpenExternalPlayer}
          pixeldrainFileId={pixeldrainResolved?.fileId}
          directTabUrl={externalStreamUrl || playableUrl}
          diagnosticText={formatPlaybackDiagnostic({
            kind: engine === 'hls' || stream.isHls ? 'hls' : isDash ? 'dash' : usingMpegts ? 'mpegts' : 'file',
            isRelay: usingProxy || usingTransmux || effectiveMediaUrl.includes('/api/proxy'),
            engine: describeNuvioEngineLabel(engineFailoverState.activeEngine),
            video: videoRef.current
          })}
        />
      )}

      {/* Full VLC Open-Source Codec Hub (Audio EQ/200% Boost, Video FX, Client-Side WASM FFmpeg, Full GitHub Codec Suite) */}
      <VlcCodecHubModal
        isOpen={showVlcModal}
        onClose={() => setShowVlcModal(false)}
        mediaTitle={mediaTitle}
        playableUrl={playableUrl}
        activeEngineLabel={activeEngineLabel}
        isServerlessBackend={isServerlessBackend}
        volumeBoost={volumeBoost}
        onVolumeBoostChange={setVolumeBoost}
        eqPreset={eqPreset}
        eqBands={eqBands}
        onSelectEqPreset={handleSelectEqPreset}
        onChangeEqBand={handleChangeEqBand}
        nightModeDrc={nightModeDrc}
        onToggleNightModeDrc={setNightModeDrc}
        videoFilters={vlcVideoFilters}
        onChangeVideoFilters={setVlcVideoFilters}
        onCaptureSnapshot={handleCaptureSnapshot}
        onFrameStep={handleFrameStep}
        loopA={loopA}
        loopB={loopB}
        onSetLoopA={() => setLoopA(currentTime)}
        onSetLoopB={() => setLoopB(currentTime)}
        onClearLoop={() => {
          setLoopA(null);
          setLoopB(null);
        }}
        wasmProgress={wasmProgress}
        onRunWasmDecode={handleRunWasmDecode}
        externalPlayers={buildExternalPlayerConfigs(externalStreamUrl, mediaTitle)}
        copiedLink={copiedLink}
        onCopyLink={handleCopyLink}
      />
    </div>
  );
};
