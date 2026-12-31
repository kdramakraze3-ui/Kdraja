import React, { useEffect, useState } from 'react';
import {
  X,
  Cpu,
  Sliders,
  Volume2,
  Camera,
  RotateCcw,
  Check,
  ExternalLink,
  RefreshCw,
  Repeat,
  SkipBack,
  SkipForward,
  Sparkles,
  Layers,
  Tv,
  Copy,
  Download
} from 'lucide-react';
import {
  VlcFullCodecReport,
  VlcVideoFilterState,
  DEFAULT_VLC_VIDEO_FILTERS,
  VLC_EQ_BANDS,
  VLC_EQ_PRESETS,
  WasmTransmuxProgress,
  probeVlcFullCodecSuite,
  vlcWasmEngine
} from '../../utils/vlcCodecEngine.js';
import {
  DeviceCodecCapabilities,
  initDeviceCodecCache
} from '../../services/codecCapabilities.js';
import { ExternalPlayerTarget, launchExternalPlayer } from '../../utils/externalPlayers.js';

export interface VlcCodecHubModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'fx' | 'wasm' | 'codecs';
  mediaTitle: string;
  playableUrl: string;
  activeEngineLabel: string;
  isServerlessBackend: boolean;
  // Audio DSP props
  volumeBoost: number; // 100 - 200
  onVolumeBoostChange: (pct: number) => void;
  eqPreset: string;
  eqBands: number[];
  onSelectEqPreset: (presetKey: string) => void;
  onChangeEqBand: (index: number, db: number) => void;
  nightModeDrc: boolean;
  onToggleNightModeDrc: (enabled: boolean) => void;
  // Video FX props
  videoFilters: VlcVideoFilterState;
  onChangeVideoFilters: (next: VlcVideoFilterState) => void;
  onCaptureSnapshot?: () => void;
  onFrameStep?: (deltaSeconds: number) => void;
  // A-B Loop props
  loopA?: number | null;
  loopB?: number | null;
  onSetLoopA?: () => void;
  onSetLoopB?: () => void;
  onClearLoop?: () => void;
  // WASM client-side transmux props
  wasmProgress: WasmTransmuxProgress | null;
  onRunWasmDecode?: (forceVideoTranscode: boolean) => void;
  // External players
  externalPlayers: ExternalPlayerTarget[];
  copiedLink: boolean;
  onCopyLink: () => void;
}

function formatBandFreq(hz: number): string {
  return hz >= 1000 ? `${hz / 1000}k` : `${hz}`;
}

function formatSec(sec?: number | null): string {
  if (sec === undefined || sec === null || !Number.isFinite(sec)) return '--:--';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const VlcCodecHubModal: React.FC<VlcCodecHubModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'fx',
  mediaTitle,
  playableUrl,
  activeEngineLabel,
  isServerlessBackend,
  volumeBoost,
  onVolumeBoostChange,
  eqPreset,
  eqBands,
  onSelectEqPreset,
  onChangeEqBand,
  nightModeDrc,
  onToggleNightModeDrc,
  videoFilters,
  onChangeVideoFilters,
  onCaptureSnapshot,
  onFrameStep,
  loopA,
  loopB,
  onSetLoopA,
  onSetLoopB,
  onClearLoop,
  wasmProgress,
  onRunWasmDecode,
  externalPlayers,
  copiedLink,
  onCopyLink
}) => {
  const [tab, setTab] = useState<'fx' | 'wasm' | 'codecs'>(initialTab);
  const [report, setReport] = useState<VlcFullCodecReport | null>(null);
  const [deviceCaps, setDeviceCaps] = useState<DeviceCodecCapabilities | null>(null);
  const [isProbing, setIsProbing] = useState(false);
  const [coreStatus, setCoreStatus] = useState<WasmTransmuxProgress | null>(null);
  const [snapshotToast, setSnapshotToast] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
      if (!report) {
        setIsProbing(true);
        Promise.all([probeVlcFullCodecSuite(), initDeviceCodecCache()])
          .then(([suiteReport, devCaps]) => {
            setReport(suiteReport);
            setDeviceCaps(devCaps);
          })
          .finally(() => setIsProbing(false));
      }
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  const activeProgress = wasmProgress || coreStatus;

  const handleLoadWasmCore = async () => {
    await vlcWasmEngine.loadCore(p => setCoreStatus(p));
    const refreshed = await probeVlcFullCodecSuite();
    setReport(refreshed);
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-md"
      onClick={onClose}
      onDoubleClick={e => e.stopPropagation()}
    >
      <div
        className="bg-[#0c0d11]/98 border border-amber-400/25 rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl shadow-black/90 text-left"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-white/10 flex items-center justify-between gap-3 bg-gradient-to-r from-orange-500/10 via-amber-500/5 to-transparent shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-orange-500/20 border border-orange-500/40 flex items-center justify-center text-orange-400 font-extrabold text-xs tracking-wider shrink-0">
              VLC
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-bold font-display text-white">
                  VLC Open-Source Codec &amp; Playback Engine
                </h2>
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-orange-500/15 text-orange-300 border border-orange-500/30">
                  {activeEngineLabel}
                </span>
              </div>
              <p className="text-[11px] text-stone-400 truncate mt-0.5">
                VideoLAN / FFmpeg libavcodec · mpegts.js · hls.js · dash.js · Web Audio DSP
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close VLC Engine Hub"
            className="p-2 rounded-xl bg-white/5 hover:bg-white/15 text-stone-400 hover:text-white transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-4 sm:px-6 pt-3 pb-2 border-b border-white/10 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0 bg-black/30">
          <button
            type="button"
            onClick={() => setTab('fx')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'fx'
                ? 'bg-amber-400 text-zinc-950 font-bold'
                : 'bg-white/5 text-stone-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Audio EQ &amp; Video FX</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('wasm')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'wasm'
                ? 'bg-orange-500 text-black font-bold'
                : 'bg-white/5 text-stone-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>WASM Codec Engine</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('codecs')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'codecs'
                ? 'bg-amber-400 text-zinc-950 font-bold'
                : 'bg-white/5 text-stone-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            <span>All Open-Source Codecs</span>
            {report && (
              <span className="px-1.5 py-0.5 rounded bg-black/25 text-[10px] font-mono">
                {report.summary.total}
              </span>
            )}
          </button>
        </div>

        {/* Tab Content */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5 flex-1 no-scrollbar">
          {/* TAB 1: VLC AUDIO DSP & VIDEO FX */}
          {tab === 'fx' && (
            <div className="space-y-5">
              {/* 200% VLC Preamp Volume Boost + Night Mode DRC */}
              <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Volume2 className="w-4 h-4 text-orange-400" />
                    <span className="text-xs font-bold text-white uppercase tracking-wider font-mono">
                      VLC Preamp Volume Boost
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-xs font-mono font-bold tabular-nums px-2 py-0.5 rounded ${
                        volumeBoost > 100
                          ? 'bg-orange-500/20 text-orange-300 border border-orange-500/30'
                          : 'bg-white/10 text-stone-200'
                      }`}
                    >
                      {volumeBoost}%
                    </span>
                    <button
                      type="button"
                      onClick={() => onToggleNightModeDrc(!nightModeDrc)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer border ${
                        nightModeDrc
                          ? 'bg-amber-400/20 text-amber-300 border-amber-400/40'
                          : 'bg-white/5 text-stone-400 border-white/10 hover:text-white'
                      }`}
                    >
                      Night Compressor: {nightModeDrc ? 'ON' : 'OFF'}
                    </button>
                  </div>
                </div>

                <input
                  type="range"
                  min={0}
                  max={200}
                  step={5}
                  value={volumeBoost}
                  onChange={e => onVolumeBoostChange(Number(e.target.value))}
                  className="w-full accent-orange-400 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] font-mono text-stone-500">
                  <span>0%</span>
                  <span>100% (Standard)</span>
                  <span className="text-orange-400">150% Boost</span>
                  <span className="text-orange-400">200% Max VLC</span>
                </div>
              </div>

              {/* 10-Band VLC Equalizer */}
              <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-bold text-white uppercase tracking-wider font-mono">
                    VLC 10-Band Graphic Equalizer
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {Object.entries(VLC_EQ_PRESETS).map(([key, preset]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => onSelectEqPreset(key)}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold transition-colors cursor-pointer ${
                          eqPreset === key
                            ? 'bg-orange-500 text-black font-bold'
                            : 'bg-white/5 hover:bg-white/15 text-stone-300'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-5 sm:grid-cols-10 gap-2 pt-2">
                  {VLC_EQ_BANDS.map((freq, idx) => {
                    const val = eqBands[idx] ?? 0;
                    return (
                      <div key={freq} className="flex flex-col items-center gap-1.5">
                        <span className="text-[10px] font-mono text-amber-300 tabular-nums">
                          {val > 0 ? `+${val}` : val}dB
                        </span>
                        <input
                          type="range"
                          min={-12}
                          max={12}
                          step={1}
                          value={val}
                          onChange={e => onChangeEqBand(idx, Number(e.target.value))}
                          className="w-16 sm:w-full accent-amber-400 cursor-pointer"
                          title={`${freq} Hz`}
                        />
                        <span className="text-[10px] font-mono text-stone-400">{formatBandFreq(freq)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* VLC Video Adjustments & Aspect Ratio */}
              <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white uppercase tracking-wider font-mono">
                    Video Color &amp; Aspect Controls
                  </span>
                  <button
                    type="button"
                    onClick={() => onChangeVideoFilters({ ...DEFAULT_VLC_VIDEO_FILTERS })}
                    className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/15 text-[11px] text-stone-300 flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset Video</span>
                  </button>
                </div>

                {/* Aspect Ratio Presets */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  {(['contain', 'cover', 'fill', '16:9', '21:9', '4:3', '16:10'] as const).map(mode => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => onChangeVideoFilters({ ...videoFilters, aspectMode: mode })}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold uppercase transition-colors cursor-pointer ${
                        videoFilters.aspectMode === mode
                          ? 'bg-amber-400 text-zinc-950 font-bold'
                          : 'bg-white/5 hover:bg-white/15 text-stone-300'
                      }`}
                    >
                      {mode === 'contain' ? 'Fit' : mode === 'cover' ? 'Zoom/Crop' : mode === 'fill' ? 'Stretch' : mode}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1">
                    <div className="flex justify-between font-mono text-[11px] text-stone-300">
                      <span>Brightness</span>
                      <span>{videoFilters.brightness}%</span>
                    </div>
                    <input
                      type="range"
                      min={50}
                      max={180}
                      value={videoFilters.brightness}
                      onChange={e => onChangeVideoFilters({ ...videoFilters, brightness: Number(e.target.value) })}
                      className="w-full accent-amber-400 cursor-pointer"
                    />
                  </label>

                  <label className="space-y-1">
                    <div className="flex justify-between font-mono text-[11px] text-stone-300">
                      <span>Contrast</span>
                      <span>{videoFilters.contrast}%</span>
                    </div>
                    <input
                      type="range"
                      min={50}
                      max={180}
                      value={videoFilters.contrast}
                      onChange={e => onChangeVideoFilters({ ...videoFilters, contrast: Number(e.target.value) })}
                      className="w-full accent-amber-400 cursor-pointer"
                    />
                  </label>

                  <label className="space-y-1">
                    <div className="flex justify-between font-mono text-[11px] text-stone-300">
                      <span>Saturation</span>
                      <span>{videoFilters.saturation}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={200}
                      value={videoFilters.saturation}
                      onChange={e => onChangeVideoFilters({ ...videoFilters, saturation: Number(e.target.value) })}
                      className="w-full accent-amber-400 cursor-pointer"
                    />
                  </label>

                  <label className="space-y-1">
                    <div className="flex justify-between font-mono text-[11px] text-stone-300">
                      <span>Hue Rotate</span>
                      <span>{videoFilters.hue}°</span>
                    </div>
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      value={videoFilters.hue}
                      onChange={e => onChangeVideoFilters({ ...videoFilters, hue: Number(e.target.value) })}
                      className="w-full accent-amber-400 cursor-pointer"
                    />
                  </label>
                </div>
              </div>

              {/* VLC Playback Tools: A-B Loop, Frame Step, Snapshot */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(onSetLoopA || onSetLoopB) && (
                  <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-mono font-bold uppercase text-stone-300 flex items-center gap-1.5">
                        <Repeat className="w-3.5 h-3.5 text-amber-400" />
                        <span>A-B Loop</span>
                      </span>
                      <span className="text-[11px] font-mono text-amber-300 tabular-nums">
                        {formatSec(loopA)} → {formatSec(loopB)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={onSetLoopA}
                        className="flex-1 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white cursor-pointer"
                      >
                        Set A
                      </button>
                      <button
                        type="button"
                        onClick={onSetLoopB}
                        className="flex-1 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white cursor-pointer"
                      >
                        Set B
                      </button>
                      <button
                        type="button"
                        onClick={onClearLoop}
                        className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-xs font-semibold text-rose-300 cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                )}

                <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2.5">
                  <span className="text-[11px] font-mono font-bold uppercase text-stone-300">
                    Frame Tools &amp; Snapshot
                  </span>
                  <div className="flex items-center gap-1.5">
                    {onFrameStep && (
                      <>
                        <button
                          type="button"
                          onClick={() => onFrameStep(-1 / 24)}
                          className="flex-1 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white flex items-center justify-center gap-1 cursor-pointer"
                          title="Step backward 1 frame (,)"
                        >
                          <SkipBack className="w-3.5 h-3.5" />
                          <span>-1f</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onFrameStep(1 / 24)}
                          className="flex-1 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white flex items-center justify-center gap-1 cursor-pointer"
                          title="Step forward 1 frame (.)"
                        >
                          <span>+1f</span>
                          <SkipForward className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    {onCaptureSnapshot && (
                      <button
                        type="button"
                        onClick={() => {
                          onCaptureSnapshot();
                          setSnapshotToast(true);
                          setTimeout(() => setSnapshotToast(false), 2000);
                        }}
                        className="flex-1 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        <span>{snapshotToast ? 'Saved!' : 'Snapshot'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: CLIENT-SIDE VLC / FFMPEG WEBASSEMBLY CODEC ENGINE */}
          {tab === 'wasm' && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-gradient-to-br from-orange-500/12 via-zinc-900/80 to-zinc-950 border border-orange-500/30 space-y-3">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div>
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <span>In-Browser VLC / FFmpeg WebAssembly Decoder</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono ${
                          vlcWasmEngine.isLoaded()
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : 'bg-white/10 text-stone-300'
                        }`}
                      >
                        {vlcWasmEngine.isLoaded() ? 'Core Loaded' : 'On-Demand WASM'}
                      </span>
                    </h3>
                    <p className="text-xs text-stone-300 mt-1 leading-relaxed">
                      Runs the exact same open-source <code className="text-orange-300">libavcodec</code> &amp;{' '}
                      <code className="text-orange-300">libavformat</code> engine used inside VLC directly inside your
                      browser via WebAssembly — ideal for MKV, AVI, AC-3, E-AC-3, and DTS streams on Vercel or when
                      native browser decoding fails.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono">
                  <div className="p-2.5 rounded-xl bg-black/40 border border-white/10">
                    <div className="text-stone-500 text-[10px]">Active Engine</div>
                    <div className="text-white font-semibold truncate mt-0.5">{activeEngineLabel}</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-black/40 border border-white/10">
                    <div className="text-stone-500 text-[10px]">Runtime</div>
                    <div className="text-amber-300 font-semibold mt-0.5">
                      {isServerlessBackend ? 'Vercel Serverless' : 'Node Dedicated'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-black/40 border border-white/10">
                    <div className="text-stone-500 text-[10px]">Server FFmpeg</div>
                    <div
                      className={`font-semibold mt-0.5 ${
                        report?.serverInventory.ffmpegAvailable ? 'text-emerald-400' : 'text-amber-400'
                      }`}
                    >
                      {report?.serverInventory.ffmpegAvailable ? 'Available' : 'WASM / Direct Mode'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-black/40 border border-white/10">
                    <div className="text-stone-500 text-[10px]">MPEG-TS / FLV</div>
                    <div className="text-emerald-400 font-semibold mt-0.5">
                      {report?.mpegtsSupported !== false ? 'mpegts.js Ready' : 'Fallback'}
                    </div>
                  </div>
                </div>

                {activeProgress && (
                  <div className="p-3 rounded-xl bg-black/50 border border-white/10 space-y-2">
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span className={activeProgress.stage === 'error' ? 'text-rose-300' : 'text-orange-300'}>
                        {activeProgress.message}
                      </span>
                      <span className="text-stone-300 tabular-nums">{activeProgress.percent}%</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          activeProgress.stage === 'error'
                            ? 'bg-rose-500'
                            : activeProgress.stage === 'ready'
                            ? 'bg-emerald-400'
                            : 'bg-orange-400'
                        }`}
                        style={{ width: `${Math.max(4, activeProgress.percent)}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleLoadWasmCore}
                    className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-orange-400" />
                    <span>{vlcWasmEngine.isLoaded() ? 'WASM Core Ready' : 'Preload VLC WASM Core'}</span>
                  </button>

                  {onRunWasmDecode && playableUrl && (
                    <>
                      <button
                        type="button"
                        onClick={() => onRunWasmDecode(false)}
                        className="px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-400 text-black text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Decode Stream in Browser (Fast Remux + AAC)</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onRunWasmDecode(true)}
                        className="px-3.5 py-2 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 text-amber-300 border border-amber-400/35 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        <span>Full HEVC→H.264 WASM Decode</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Native External VLC / Kodi / MPV Handoff */}
              <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white uppercase tracking-wider font-mono">
                    Native LibVLC / Kodi / MPV Hardware Handoff
                  </span>
                  <button
                    type="button"
                    onClick={onCopyLink}
                    className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-semibold text-white flex items-center gap-1 cursor-pointer"
                  >
                    {copiedLink ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedLink ? 'Copied URL' : 'Copy Stream URL'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {externalPlayers.map(player => (
                    <button
                      key={player.id}
                      type="button"
                      onClick={() => launchExternalPlayer(player, onCopyLink)}
                      className="flex items-center justify-between p-3 rounded-xl bg-black/40 hover:bg-white/10 border border-white/10 hover:border-orange-400/40 text-left transition-all cursor-pointer group"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white group-hover:text-orange-300 flex items-center gap-1.5">
                          <Tv className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                          <span className="truncate">{player.name}</span>
                        </div>
                        <div className="text-[10px] text-stone-400 truncate mt-0.5">{player.recommendedFor}</div>
                      </div>
                      <span className="text-[9px] font-mono text-stone-400 shrink-0 ml-2">{player.badge}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: FULL OPEN-SOURCE CODEC MATRIX */}
          {tab === 'codecs' && (
            <div className="space-y-4">
              {isProbing && !report ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2 text-stone-400 text-xs">
                  <RefreshCw className="w-5 h-5 animate-spin text-amber-400" />
                  <span>Probing WebCodecs, MediaCapabilities, MSE, WASM &amp; Server libavcodec...</span>
                </div>
              ) : report ? (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                    <div className="p-3 rounded-xl bg-white/5 border border-white/10">
                      <div className="text-[10px] font-mono uppercase text-stone-400">Browser Native</div>
                      <div className="text-sm font-bold text-emerald-400 mt-0.5 tabular-nums">
                        {report.summary.browserNativeCount} / {report.summary.total}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-white/5 border border-white/10">
                      <div className="text-[10px] font-mono uppercase text-stone-400">WASM / MSE Pack</div>
                      <div className="text-sm font-bold text-orange-400 mt-0.5 tabular-nums">
                        {report.summary.wasmCount} / {report.summary.total}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-white/5 border border-white/10">
                      <div className="text-[10px] font-mono uppercase text-stone-400">Server Libavcodec</div>
                      <div className="text-sm font-bold text-amber-300 mt-0.5 tabular-nums">
                        {report.serverInventory.ffmpegAvailable
                          ? `${report.summary.serverCount} / ${report.summary.total}`
                          : 'Browser WASM Active'}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-white/5 border border-white/10">
                      <div className="text-[10px] font-mono uppercase text-stone-400">WebCodecs API</div>
                      <div className="text-sm font-bold text-white mt-0.5">
                        {report.webCodecsAvailable ? 'Enabled' : 'MSE Fallback'}
                      </div>
                    </div>
                  </div>

                  {deviceCaps && (
                    <div className="p-3.5 rounded-2xl border border-white/10 bg-black/50 space-y-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="font-bold text-white flex items-center gap-1.5">
                          <Cpu className="w-3.5 h-3.5 text-amber-400" />
                          <span>
                            {deviceCaps.platform === 'android-native'
                              ? 'Android MediaCodec Hardware Cache'
                              : 'Device Decoder & Engine Routing Cache'}
                          </span>
                        </span>
                        <span className="text-[10px] font-mono text-zinc-400">
                          {deviceCaps.hardwareMimeTypes.length} HW · {deviceCaps.softwareMimeTypes.length} SW
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 text-[10px] font-mono">
                        {[
                          { label: 'H.264', ok: deviceCaps.hasH264Hardware },
                          { label: 'HEVC', ok: deviceCaps.hasHevcHardware },
                          { label: 'VP9', ok: deviceCaps.hasVp9Hardware },
                          { label: 'AV1', ok: deviceCaps.hasAv1Hardware },
                          { label: 'DoVi', ok: deviceCaps.hasDolbyVisionHardware },
                          { label: 'AC-3', ok: deviceCaps.hasAc3Decoder },
                          { label: 'E-AC-3', ok: deviceCaps.hasEac3Decoder }
                        ].map(item => (
                          <span
                            key={item.label}
                            className={`px-2 py-0.5 rounded-md border ${
                              item.ok
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                : 'bg-white/5 text-zinc-400 border-white/10'
                            }`}
                          >
                            {item.label}: {item.ok ? 'HW/Native' : 'libmpv SW'}
                          </span>
                        ))}
                      </div>
                      {deviceCaps.blacklistedCodecs.length > 0 && (
                        <div className="text-[10px] font-mono text-amber-300">
                          Blacklisted decoders: {deviceCaps.blacklistedCodecs.join(', ')}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="divide-y divide-white/5 rounded-2xl border border-white/10 bg-black/40 overflow-hidden">
                    {report.codecs.map(codec => (
                      <div
                        key={codec.id}
                        className="p-3 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-white">{codec.name}</span>
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-mono uppercase bg-white/10 text-stone-400">
                              {codec.category}
                            </span>
                            <a
                              href={codec.githubRepo}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[10px] font-mono text-sky-400 hover:text-sky-300"
                            >
                              <span>GitHub</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          </div>
                          <p className="text-[11px] text-stone-400">{codec.description}</p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                          {codec.browserNative && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                              {codec.browserHardware ? 'HW Native' : 'Browser'}
                            </span>
                          )}
                          {codec.inBrowserWasm && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-500/15 text-orange-300 border border-orange-500/30">
                              VLC WASM
                            </span>
                          )}
                          {codec.serverLibav && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-400/15 text-amber-300 border border-amber-400/30">
                              Server FFmpeg
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              ) : null}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3.5 border-t border-white/10 bg-black/40 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setIsProbing(true);
              Promise.all([probeVlcFullCodecSuite(), initDeviceCodecCache()])
                .then(([suiteReport, devCaps]) => {
                  setReport(suiteReport);
                  setDeviceCaps(devCaps);
                })
                .finally(() => setIsProbing(false));
            }}
            className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-stone-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isProbing ? 'animate-spin' : ''}`} />
            <span>Re-Scan Codecs</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-bold cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
