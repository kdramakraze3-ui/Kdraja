import React, { useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Cpu,
  Download,
  GitFork,
  Shield,
  Sliders,
  Upload,
  Users
} from 'lucide-react';
import {
  NuvioPlayerPreferences,
  loadNuvioPlayerPreferences,
  saveNuvioPlayerPreferences
} from '../../utils/nuvioPlayerSettings.js';
import {
  NUVIO_APK_ABIS,
  NUVIO_MIRRORED_RELEASES,
  NUVIO_NATIVE_ONLY_FEATURES,
  NUVIO_UPDATE_CHANNEL_LIST,
  NuvioUpdateChannel,
  detectRecommendedAbi,
  loadNuvioUpdateChannel,
  saveNuvioUpdateChannel
} from '../../utils/nuvioReleaseArchitecture.js';
import { NuvioNativeModulesPanel } from './NuvioNativeModulesPanel.js';
import { api } from '../../services/api.js';

interface NuvioPreferencesCardProps {
  onOpenProfileManager?: () => void;
  onShowToast?: (message: string) => void;
}

export const NuvioPreferencesCard: React.FC<NuvioPreferencesCardProps> = ({
  onOpenProfileManager,
  onShowToast
}) => {
  const [prefs, setPrefs] = useState<NuvioPlayerPreferences>(() => loadNuvioPlayerPreferences());
  const [updateChannel, setUpdateChannel] = useState<NuvioUpdateChannel>(() =>
    loadNuvioUpdateChannel()
  );
  const [showReleaseNotes, setShowReleaseNotes] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const recommendedAbi = useMemo(() => {
    if (typeof navigator === 'undefined') return 'arm64-v8a';
    return detectRecommendedAbi(navigator.userAgent, navigator.platform);
  }, []);

  const updatePref = <K extends keyof NuvioPlayerPreferences>(
    key: K,
    value: NuvioPlayerPreferences[K]
  ) => {
    setPrefs(prev => {
      const next = { ...prev, [key]: value };
      saveNuvioPlayerPreferences(next);
      return next;
    });
    if (onShowToast) onShowToast('Nuvio preference saved');
  };

  const handleSelectChannel = (channel: NuvioUpdateChannel) => {
    setUpdateChannel(channel);
    saveNuvioUpdateChannel(channel);
    onShowToast?.(`Update channel set to ${channel === 'beta' ? 'Beta' : 'Stable'}`);
  };

  const handleExport = async () => {
    setIsExporting(true);
    try {
      const data = await api.exportForkBackup();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pineapple-nuvio-fork-backup-${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onShowToast?.('Backup exported cleanly');
    } catch (err: any) {
      onShowToast?.(err?.message || 'Could not export backup');
    } finally {
      setIsExporting(false);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsImporting(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await api.importForkBackup(parsed);
      if (res.success) {
        onShowToast?.(`Imported ${res.importedTracking || 0} library titles`);
      } else {
        onShowToast?.(res.error || 'Import failed');
      }
    } catch {
      onShowToast?.('Invalid JSON backup file');
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-white/10 flex flex-col gap-5 mt-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-sky-300" />
            <h2 className="text-base font-bold font-display text-white">
              Nuvio Fork Playback, Subtitles &amp; Release Channel
            </h2>
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            Aligned with NuvioMobile 1.1.0 &amp; NuvioTV 1.2.0 for binge limits, subtitle styling, update channel, and APK architecture.
          </p>
        </div>
        {onOpenProfileManager && (
          <button
            type="button"
            onClick={onOpenProfileManager}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white hover:bg-zinc-200 text-zinc-950 font-semibold text-xs transition-colors cursor-pointer self-start sm:self-auto shrink-0"
          >
            <Users className="w-3.5 h-3.5" />
            <span>Manage Profiles &amp; PINs</span>
          </button>
        )}
      </div>

      {/* Playback, Binge & Subtitle Controls */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-4 rounded-xl bg-black/35 border border-white/5 flex flex-col gap-2">
          <label htmlFor="still-watching-limit" className="text-xs font-bold text-zinc-200">
            Are you still watching? (Auto-play limit)
          </label>
          <p className="text-[11px] text-zinc-400">
            Pause playback after consecutive auto-played episodes.
          </p>
          <select
            id="still-watching-limit"
            value={prefs.stillWatchingLimit}
            onChange={e =>
              updatePref('stillWatchingLimit', Number(e.target.value) as 0 | 2 | 3 | 4 | 5 | 6)
            }
            className="mt-1 px-3 py-2 rounded-lg bg-black/60 border border-white/10 text-xs text-white focus:outline-none focus:border-sky-300 cursor-pointer"
          >
            <option value={0}>Off (Never pause)</option>
            <option value={2}>Pause after 2 episodes</option>
            <option value={3}>Pause after 3 episodes</option>
            <option value={4}>Pause after 4 episodes</option>
            <option value={5}>Pause after 5 episodes</option>
            <option value={6}>Pause after 6 episodes</option>
          </select>
        </div>

        <div className="p-4 rounded-xl bg-black/35 border border-white/5 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <label htmlFor="watched-threshold-slider" className="text-xs font-bold text-zinc-200">
              Watched Threshold
            </label>
            <span className="text-xs font-mono font-bold text-sky-300 tabular-nums">
              {prefs.watchedThresholdPercent}%
            </span>
          </div>
          <p className="text-[11px] text-zinc-400">
            Mark titles watched automatically once playback passes this point.
          </p>
          <input
            id="watched-threshold-slider"
            type="range"
            min={50}
            max={98}
            step={1}
            value={prefs.watchedThresholdPercent}
            onChange={e => updatePref('watchedThresholdPercent', Number(e.target.value))}
            className="mt-2 accent-sky-300 cursor-pointer"
          />
        </div>

        <div className="p-4 rounded-xl bg-black/35 border border-white/5 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <label htmlFor="subtitle-font-size-slider" className="text-xs font-bold text-zinc-200">
              Subtitle Base Size
            </label>
            <span className="text-xs font-mono font-bold text-sky-300 tabular-nums">
              {prefs.subtitleFontSizePx}px
            </span>
          </div>
          <p className="text-[11px] text-zinc-400">
            Scales up to 60px/sp (matching NuvioMobile 1.1.0 subtitle sizing).
          </p>
          <input
            id="subtitle-font-size-slider"
            type="range"
            min={12}
            max={60}
            step={1}
            value={prefs.subtitleFontSizePx}
            onChange={e => updatePref('subtitleFontSizePx', Number(e.target.value))}
            className="mt-2 accent-sky-300 cursor-pointer"
          />
        </div>

        <div className="p-4 rounded-xl bg-black/35 border border-white/5 flex flex-col gap-2">
          <label htmlFor="subtitle-outline-select" className="text-xs font-bold text-zinc-200">
            Subtitle Outline Width
          </label>
          <p className="text-[11px] text-zinc-400">
            Crisp dark stroke outline around subtitle text over bright scenes.
          </p>
          <select
            id="subtitle-outline-select"
            value={prefs.subtitleOutlineWidthPx}
            onChange={e =>
              updatePref('subtitleOutlineWidthPx', Number(e.target.value) as 0 | 1 | 2 | 3)
            }
            className="mt-1 px-3 py-2 rounded-lg bg-black/60 border border-white/10 text-xs text-white focus:outline-none focus:border-sky-300 cursor-pointer"
          >
            <option value={0}>None (Shadow only)</option>
            <option value={1}>Thin (1px)</option>
            <option value={2}>Medium (2px)</option>
            <option value={3}>Thick (3px)</option>
          </select>
        </div>

        <label className="p-4 rounded-xl bg-black/35 border border-white/5 flex items-center justify-between gap-3 cursor-pointer">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-bold text-zinc-200">Prefer Binge Group</span>
            <span className="text-[11px] text-zinc-400">
              Check the current add-on and release group first for the next episode.
            </span>
          </div>
          <input
            type="checkbox"
            checked={prefs.preferBingeGroup}
            onChange={e => updatePref('preferBingeGroup', e.target.checked)}
            className="w-4 h-4 accent-sky-300 cursor-pointer shrink-0"
          />
        </label>

        <label className="p-4 rounded-xl bg-black/35 border border-white/5 flex items-center justify-between gap-3 cursor-pointer">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-bold text-zinc-200">Show &ldquo;In Library&rdquo; Badge</span>
            <span className="text-[11px] text-zinc-400">
              Highlight titles already saved in your library across discovery views.
            </span>
          </div>
          <input
            type="checkbox"
            checked={prefs.showInLibraryBadge}
            onChange={e => updatePref('showInLibraryBadge', e.target.checked)}
            className="w-4 h-4 accent-sky-300 cursor-pointer shrink-0"
          />
        </label>

        <label className="p-4 rounded-xl bg-black/35 border border-white/5 flex items-center justify-between gap-3 cursor-pointer md:col-span-2">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-bold text-zinc-200">Separate ASS/SSA Subtitle Style</span>
            <span className="text-[11px] text-zinc-400">
              Preference flag for native libmpv/Android builds so styled anime subtitles keep distinct formatting rules.
            </span>
          </div>
          <input
            type="checkbox"
            checked={prefs.assUseCustomStyle}
            onChange={e => updatePref('assUseCustomStyle', e.target.checked)}
            className="w-4 h-4 accent-sky-300 cursor-pointer shrink-0"
          />
        </label>
      </div>

      {/* Update Channel (Stable / Beta) — Nuvio Settings → About → Update channel */}
      <div className="pt-4 border-t border-white/10 flex flex-col gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-200">
              Update Channel
            </h3>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              Choose the release stream mirrored in GitHub APK workflow dispatches.
            </p>
          </div>
          <div
            className="inline-flex rounded-lg bg-black/50 border border-white/10 p-0.5 self-start sm:self-auto"
            role="radiogroup"
            aria-label="Update channel"
          >
            {NUVIO_UPDATE_CHANNEL_LIST.map(ch => {
              const active = updateChannel === ch.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => handleSelectChannel(ch.id)}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-sky-400/20 text-sky-200 border border-sky-400/40'
                      : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                  }`}
                >
                  {ch.label}
                </button>
              );
            })}
          </div>
        </div>
        <p className="text-[11px] text-zinc-400">
          {updateChannel === 'beta'
            ? NUVIO_UPDATE_CHANNEL_LIST[1].description
            : NUVIO_UPDATE_CHANNEL_LIST[0].description}
        </p>
      </div>

      {/* Multi-ABI Android APK Architecture Matrix */}
      <div className="pt-4 border-t border-white/10 flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <Cpu className="w-4 h-4 text-sky-300" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-200">
            Android APK Architecture Matrix
          </h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {NUVIO_APK_ABIS.map(abi => {
            const isDetected = abi.id === recommendedAbi;
            return (
              <div
                key={abi.id}
                className={`p-3 rounded-xl border flex flex-col gap-1 ${
                  isDetected
                    ? 'bg-sky-400/10 border-sky-400/35'
                    : 'bg-black/30 border-white/5'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-white">{abi.label}</span>
                  <span className="text-[10px] font-medium text-zinc-400">
                    {isDetected ? 'Detected' : abi.recommended ? 'Recommended' : abi.bitness}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400 leading-snug">{abi.devices}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Expandable Mirrored Release Notes */}
      <div className="pt-4 border-t border-white/10 flex flex-col gap-3">
        <button
          type="button"
          onClick={() => setShowReleaseNotes(prev => !prev)}
          aria-expanded={showReleaseNotes}
          className="flex items-center justify-between w-full text-left cursor-pointer group"
        >
          <span className="text-xs font-bold uppercase tracking-wider text-zinc-200 group-hover:text-white transition-colors">
            Mirrored Upstream Release Notes (NuvioMobile 1.1.0 &amp; NuvioTV 1.2.0)
          </span>
          {showReleaseNotes ? (
            <ChevronUp className="w-4 h-4 text-zinc-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-zinc-400" />
          )}
        </button>

        {showReleaseNotes && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            {NUVIO_MIRRORED_RELEASES.map(rel => (
              <div
                key={`${rel.source}-${rel.version}`}
                className="p-3.5 rounded-xl bg-black/30 border border-white/5 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white">{rel.source}</span>
                  <span className="font-mono text-[11px] text-sky-300">v{rel.version}</span>
                </div>
                <ul className="space-y-1 text-[11px] text-zinc-400 list-disc list-inside">
                  {rel.highlights.map(item => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            ))}
            <div className="p-3.5 rounded-xl bg-black/25 border border-white/5 md:col-span-2 space-y-1">
              <span className="text-[11px] font-semibold text-zinc-300">
                Android APK native modules wired into this build:
              </span>
              <p className="text-[11px] text-zinc-500">
                {NUVIO_NATIVE_ONLY_FEATURES.join(' · ')}
              </p>
            </div>
          </div>
        )}
      </div>

      <NuvioNativeModulesPanel onShowToast={onShowToast} />

      {/* Fork Attribution & Portable Backup */}
      <div className="pt-4 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-2.5 text-xs text-zinc-400">
          <GitFork className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="text-zinc-200 font-semibold">
              Pineapple · Unofficial Nuvio Fork (v1.2-compat)
            </p>
            <p className="text-[11px] text-zinc-500">
              Aligned with NuvioMobile 1.1.0 &amp; NuvioTV 1.2.0 (GPL-3.0). Independent community fork; backups exclude PIN hashes and API secrets.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={handleExport}
            disabled={isExporting}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-medium text-zinc-200 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5 text-sky-300" />
            <span>{isExporting ? 'Exporting…' : 'Export Backup'}</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isImporting}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-zinc-200 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5 text-emerald-400" />
            <span>{isImporting ? 'Importing…' : 'Import Backup'}</span>
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2 text-[11px] text-zinc-500">
        <Shield className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <span>Preferences save instantly on this device and sync cleanly with your active profile.</span>
      </div>
    </div>
  );
};
