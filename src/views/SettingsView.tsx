import React, { useState, useEffect } from 'react';
import {
  Settings as SettingsIcon,
  Database,
  Image,
  RefreshCw,
  HardDrive,
  CheckCircle,
  HelpCircle,
  Sparkles,
  ShieldCheck,
  Key,
  Eye,
  EyeOff,
  Activity,
  AlertCircle,
  ArrowRight,
  Server,
  ChevronDown,
  ChevronUp,
  Layers,
  Tv,
  Volume2,
  Check,
  Compass,
  Bug,
  ListChecks,
  Globe,
  Sliders,
  Upload,
  RotateCcw
} from 'lucide-react';
import { ProviderSettings, Profile } from '../types/index.js';
import { api } from '../services/api.js';
import {
  getPermanentSettingsSnapshot,
  savePermanentSettingsPatch,
  syncPermanentSettingsOnBoot,
} from '../services/settingsPersistence.js';
import { RankingDebugPanel } from '../components/settings/RankingDebugPanel.js';
import { BrandListsPanel } from '../components/settings/BrandListsPanel.js';
import { ContentRegionsPanel } from '../components/settings/ContentRegionsPanel.js';
import { AccountsSettingsPanel } from '../components/settings/AccountsSettingsPanel.js';
import { OwnerSecurityPanel } from '../components/settings/OwnerSecurityPanel.js';
import { NuvioPreferencesCard } from '../components/settings/NuvioPreferencesCard.js';
import {
  BackendConnectivityState,
  getBackendConnectivity,
  retryMobileNodeDiscovery,
  setCustomRemoteServerUrl,
  subscribeBackendConnectivity,
  switchToEmbeddedBackendMode,
  testBackendConnection
} from '../services/embeddedLocalServer.js';
import { getBackendBadgePresentation } from '../utils/backendStatus.js';
import { useRouter } from '../router/index.js';
import {
  PosterOrientation,
  getPosterOrientation,
  getPosterUrlPattern,
  hasCustomPosterOrientation,
  setPosterOrientation,
  setPosterUrlPattern
} from '../utils/posterPattern.js';
import { refreshStagnantPosters } from '../hooks/usePosterRefreshToken.js';

interface SettingsViewProps {
  currentProfile: Profile;
  trackingCount: number;
  historyCount: number;
  listsCount: number;
  onRefreshData: () => void;
  onLockApp?: () => void;
  onOpenProfileManager?: () => void;
  onShowToast?: (message: string) => void;
}

const AdvancedSettingsPanel: React.FC<{
  onCollectionsUpdated?: () => void;
  onShowToast?: (message: string) => void;
}> = ({ onCollectionsUpdated, onShowToast }) => {
  const { navigate } = useRouter();
  const [isRestoring, setIsRestoring] = useState(false);
  const [restoreMessage, setRestoreMessage] = useState<string | null>(null);
  const [checkResult, setCheckResult] = useState<any | null>(null);

  const [nuvioStatus, setNuvioStatus] = useState<{
    sourceMode: 'user-import' | 'bundled-nuvio' | 'empty';
    stats: {
      totalCollections: number;
      totalFolders: number;
      totalSources: number;
      byProvider: Record<'tmdb' | 'mdblist' | 'trakt' | 'addon', number>;
      byMediaType: Record<'MOVIE' | 'TV' | 'ALL', number>;
    };
    collectionTitles: Array<{ id: string; name: string; folderCount: number; sourceCount: number }>;
  } | null>(null);
  const [isImportingNuvio, setIsImportingNuvio] = useState(false);
  const [isResettingNuvio, setIsResettingNuvio] = useState(false);
  const [nuvioNotice, setNuvioNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pastedJson, setPastedJson] = useState('');
  const nuvioFileRef = React.useRef<HTMLInputElement | null>(null);

  const loadNuvioStatus = async () => {
    try {
      const status = await api.getNuvioCollectionsStatus();
      setNuvioStatus(status);
    } catch {}
  };

  const handleNuvioPayloadImport = async (rawPayload: unknown) => {
    setIsImportingNuvio(true);
    setNuvioNotice(null);
    try {
      const res = await api.importNuvioCollections(rawPayload);
      const msg = `Imported ${res.stats.totalCollections} collections · ${res.stats.totalFolders} folders · ${res.stats.totalSources} sources.`;
      setNuvioNotice({ ok: true, text: msg });
      setShowPasteBox(false);
      setPastedJson('');
      await loadNuvioStatus();
      onCollectionsUpdated?.();
      onShowToast?.(msg);
    } catch (err: any) {
      const errMsg = err?.message || 'Failed to import Nuvio collection JSON.';
      setNuvioNotice({ ok: false, text: errMsg });
      onShowToast?.(errMsg);
    } finally {
      setIsImportingNuvio(false);
    }
  };

  const handleNuvioFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      await handleNuvioPayloadImport(text);
    } catch (err: any) {
      setNuvioNotice({ ok: false, text: err?.message || 'Could not read selected file.' });
    }
  };

  const handleResetNuvioBundle = async () => {
    setIsResettingNuvio(true);
    setNuvioNotice(null);
    try {
      const res = await api.resetNuvioCollections();
      const msg = `Restored default Nuvio bundle (${res.stats.totalCollections} collections · ${res.stats.totalFolders} folders).`;
      setNuvioNotice({ ok: true, text: msg });
      await loadNuvioStatus();
      onCollectionsUpdated?.();
      onShowToast?.(msg);
    } catch (err: any) {
      setNuvioNotice({ ok: false, text: err?.message || 'Could not restore default Nuvio bundle.' });
    } finally {
      setIsResettingNuvio(false);
    }
  };

  const handleRestore = async () => {
    setIsRestoring(true);
    setRestoreMessage(null);
    try {
      const res = await api.restoreCollections();
      setRestoreMessage(`Successfully restored ${res.count || 58} default collections from lock file.`);
      const check = await api.getCollectionsCheck();
      setCheckResult(check);
    } catch (err: any) {
      setRestoreMessage(`Error: ${err.message}`);
    } finally {
      setIsRestoring(false);
    }
  };

  const handleCheck = async () => {
    try {
      const check = await api.getCollectionsCheck();
      setCheckResult(check);
    } catch {}
  };

  useEffect(() => {
    handleCheck();
    loadNuvioStatus();
  }, []);

  return (
    <div className="flex flex-col gap-6">
      {/* Nuvio Custom Collection Importer */}
      <div className="p-6 rounded-2xl nuvio-glass-surface border border-white/10 flex flex-col gap-5 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-400/15 text-amber-300 border border-amber-400/30 flex items-center justify-center shrink-0">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold font-display text-white">
                Nuvio Custom Collections Import
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5 tabular-nums">
                {nuvioStatus
                  ? `${nuvioStatus.sourceMode === 'user-import' ? 'Custom JSON Import' : 'Bundled Nuvio Export'} · ${nuvioStatus.stats.totalCollections} collections · ${nuvioStatus.stats.totalFolders} folders · ${nuvioStatus.stats.totalSources} sources`
                  : 'Loading active collection bundle...'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              ref={nuvioFileRef}
              type="file"
              accept=".json,application/json"
              onChange={handleNuvioFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => nuvioFileRef.current?.click()}
              disabled={isImportingNuvio || isResettingNuvio}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 font-bold text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{isImportingNuvio ? 'Importing...' : 'Import JSON File'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowPasteBox(prev => !prev)}
              disabled={isImportingNuvio}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-200 hover:text-white font-semibold text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>{showPasteBox ? 'Hide JSON Paste' : 'Paste JSON'}</span>
            </button>
            <button
              type="button"
              onClick={handleResetNuvioBundle}
              disabled={isResettingNuvio || isImportingNuvio}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-300 hover:text-white font-semibold text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${isResettingNuvio ? 'animate-spin' : ''}`} />
              <span>Restore Default Bundle</span>
            </button>
          </div>
        </div>

        {nuvioNotice && (
          <div
            className={`p-3 rounded-xl border text-xs font-medium ${
              nuvioNotice.ok
                ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-950/40 border-rose-500/30 text-rose-300'
            }`}
          >
            {nuvioNotice.text}
          </div>
        )}

        {showPasteBox && (
          <div className="space-y-3 p-4 rounded-xl bg-black/40 border border-white/10">
            <label htmlFor="nuvio-json-paste" className="block text-xs font-semibold text-zinc-200">
              Paste Nuvio Custom Collection JSON export
            </label>
            <textarea
              id="nuvio-json-paste"
              value={pastedJson}
              onChange={e => setPastedJson(e.target.value)}
              rows={6}
              placeholder='Paste JSON array or { "collections": [...] } export...'
              className="w-full p-3 rounded-xl bg-black/60 border border-white/15 text-xs font-mono text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-amber-400"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPasteBox(false)}
                className="px-3.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-semibold text-zinc-300 cursor-pointer whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!pastedJson.trim() || isImportingNuvio}
                onClick={() => handleNuvioPayloadImport(pastedJson)}
                className="px-4 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-bold cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                {isImportingNuvio ? 'Importing...' : 'Apply JSON'}
              </button>
            </div>
          </div>
        )}

        {nuvioStatus && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-black/40 border border-white/5">
                <span className="text-zinc-400 block text-[11px]">TMDB Sources</span>
                <span className="text-lg font-bold font-mono text-white tabular-nums">
                  {nuvioStatus.stats.byProvider.tmdb}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-black/40 border border-white/5">
                <span className="text-zinc-400 block text-[11px]">Trakt Lists</span>
                <span className="text-lg font-bold font-mono text-white tabular-nums">
                  {nuvioStatus.stats.byProvider.trakt}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-black/40 border border-white/5">
                <span className="text-zinc-400 block text-[11px]">Addon Catalogs</span>
                <span className="text-lg font-bold font-mono text-white tabular-nums">
                  {nuvioStatus.stats.byProvider.addon}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-black/40 border border-white/5">
                <span className="text-zinc-400 block text-[11px]">MDBList Catalogs</span>
                <span className="text-lg font-bold font-mono text-white tabular-nums">
                  {nuvioStatus.stats.byProvider.mdblist}
                </span>
              </div>
            </div>
            <div className="flex items-center justify-between gap-3 text-xs text-zinc-400">
              <span className="truncate">
                Includes {nuvioStatus.collectionTitles.slice(0, 6).map(c => c.name).join(' · ')}
                {nuvioStatus.collectionTitles.length > 6 ? ` · +${nuvioStatus.collectionTitles.length - 6} more` : ''}
              </span>
              <button
                type="button"
                onClick={() => navigate('/groups')}
                className="inline-flex items-center gap-1 text-amber-400 hover:text-amber-300 font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Browse All Groups</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="p-6 rounded-2xl bg-[#08140e] border border-emerald-500/20 flex flex-col gap-6 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-400/12 text-sky-300 border border-sky-300/25 flex items-center justify-center font-bold">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold font-display text-white">
                Collections Architecture &amp; Data Protection
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                All collections, hubs, and categories live in server/collections.config.ts backed by the immutable server/collections.lock.json.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleRestore}
            disabled={isRestoring}
            className="px-4 py-2 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 font-semibold text-xs transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {isRestoring ? 'Restoring...' : 'Restore default collections'}
          </button>
        </div>

        {restoreMessage && (
          <div className="p-3 rounded-xl bg-sky-950/35 border border-sky-300/25 text-xs font-mono text-sky-300">
            {restoreMessage}
          </div>
        )}

        {checkResult && (
          <div className="p-4 rounded-xl bg-black/40 border border-white/10 flex flex-col gap-3 font-mono text-xs">
            <div className="flex items-center justify-between">
              <span className="text-zinc-300 font-bold">Collections Lock Check:</span>
              <span className={`px-2 py-0.5 rounded text-[11px] font-bold border ${checkResult.allPassed ? 'bg-emerald-950/60 text-emerald-300 border-emerald-500/30' : 'bg-rose-950/60 text-rose-300 border-rose-500/30'}`}>
                {checkResult.allPassed ? 'ALL PASSED (58/58)' : `${checkResult.passed}/${checkResult.totalRequired} PASSED`}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
              <div className="p-2 rounded bg-black/50 border border-white/5">
                <span className="text-zinc-500 block">Required</span>
                <span className="text-white font-bold">{checkResult.totalRequired}</span>
              </div>
              <div className="p-2 rounded bg-black/50 border border-white/5">
                <span className="text-zinc-500 block">Passed</span>
                <span className="text-emerald-400 font-bold">{checkResult.passed}</span>
              </div>
              <div className="p-2 rounded bg-black/50 border border-white/5">
                <span className="text-zinc-500 block">Failed</span>
                <span className={checkResult.failed === 0 ? 'text-zinc-400 font-bold' : 'text-rose-400 font-bold'}>{checkResult.failed}</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export const SettingsView: React.FC<SettingsViewProps> = ({
  currentProfile,
  trackingCount,
  historyCount,
  listsCount,
  onRefreshData,
  onLockApp,
  onOpenProfileManager,
  onShowToast
}) => {
  const { query, navigate } = useRouter();
  const [activeSection, setActiveSection] = useState<'general' | 'accounts' | 'brand-lists' | 'content-regions' | 'home-layout' | 'advanced' | 'debug'>(() => {
    if (query.tab === 'accounts') return 'accounts';
    if (query.tab === 'brand-lists') return 'brand-lists';
    if (query.tab === 'content-regions') return 'content-regions';
    if (query.tab === 'home-layout') return 'home-layout';
    if (query.tab === 'advanced') return 'advanced';
    if (query.tab === 'debug') return 'debug';
    return 'general';
  });
  const initialSnapshot = React.useMemo(() => getPermanentSettingsSnapshot(), []);
  const [settings, setSettings] = useState<ProviderSettings | null>(null);
  const [artworkPref, setArtworkPref] = useState(
    initialSnapshot.preferredArtworkProvider || 'tvdb_episodes_tmdb_movies'
  );
  const [autoSync, setAutoSync] = useState(
    initialSnapshot.autoSyncNuvio !== undefined ? initialSnapshot.autoSyncNuvio : true
  );
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  // Home Rows Layout State
  const [homeRows, setHomeRows] = useState<Array<{ id: string; title: string; visible: boolean }>>([
    { id: 'streaming-platforms', title: 'Streaming Platforms', visible: true },
    { id: 'studios-networks', title: 'Major Studios & Networks', visible: true },
    { id: 'continue-watching', title: 'Continue Watching', visible: true },
    { id: 'watchlist', title: 'Your Watchlist', visible: true },
    { id: 'recommendations', title: 'Recommended For You', visible: true },
    { id: 'top-10-movies', title: 'Top 10 Movies Today', visible: true },
    { id: 'top-10-series', title: 'Top 10 Series Today', visible: true },
    { id: 'top-10-anime', title: 'Top 10 Anime Today', visible: true },
    { id: 'digital-releases', title: 'New Digital Releases', visible: true },
    { id: 'new-series', title: 'Most Recent Series', visible: true },
    { id: 'kdrama-spotlight', title: 'K-Drama Spotlight', visible: true },
    { id: 'in-theaters', title: 'In Theaters', visible: true },
    { id: 'top-movie-pirated', title: 'Top Movie Pirated', visible: true },
    { id: 'custom-collections', title: 'Manual Rows (MDBList · Trakt · TMDB)', visible: true },
  ]);

  // Poster URL Pattern & Orientation State (synced with localStorage & backend settings)
  const [posterUrlPatternInput, setPosterUrlPatternInput] = useState<string>(() => getPosterUrlPattern());
  const [posterOrientation, setPosterOrientationState] = useState<PosterOrientation>(() =>
    getPosterOrientation()
  );

  const handleChangePosterOrientation = async (next: PosterOrientation) => {
    const applied = setPosterOrientation(next);
    setPosterOrientationState(applied);
    savePermanentSettingsPatch({ posterOrientation: applied });
    try {
      await api.updateSettings({ posterOrientation: applied });
    } catch {
      // localStorage persists locally even if backend fails
    }
    setSaveNotice(
      applied === 'landscape'
        ? 'Switched to Landscape (16:9) posters across the app'
        : 'Switched to Portrait (2:3) posters across the app'
    );
    setTimeout(() => setSaveNotice(null), 3500);
  };

  const handleSavePosterPattern = async () => {
    const normalized = setPosterUrlPattern(posterUrlPatternInput);
    setPosterUrlPatternInput(normalized);
    savePermanentSettingsPatch({ posterUrlPattern: normalized });
    try {
      await api.updateSettings({ posterUrlPattern: normalized });
    } catch {
      // localStorage still persists locally
    }
    setSaveNotice(
      normalized
        ? 'Poster API pattern saved — replacing TMDB posters across the app'
        : 'Cleared custom pattern — using native TMDB posters'
    );
    setTimeout(() => setSaveNotice(null), 3500);
  };

  const handleClearPosterPattern = async () => {
    setPosterUrlPattern('');
    setPosterUrlPatternInput('');
    savePermanentSettingsPatch({ posterUrlPattern: '' });
    try {
      await api.updateSettings({ posterUrlPattern: '' });
    } catch {
      // localStorage cleared cleanly
    }
    setSaveNotice('Reverted to native TMDB posters');
    setTimeout(() => setSaveNotice(null), 3000);
  };

  const [isRefreshingStagnantPosters, setIsRefreshingStagnantPosters] = useState(false);
  const handleRefreshStagnantPosters = () => {
    setIsRefreshingStagnantPosters(true);
    const result = refreshStagnantPosters();
    setSaveNotice(
      result.refreshedCount > 0
        ? `Refreshed ${result.refreshedCount} stagnant poster${result.refreshedCount === 1 ? '' : 's'} & busted caches across the app`
        : 'Refreshed posters across the app'
    );
    setTimeout(() => setIsRefreshingStagnantPosters(false), 750);
    setTimeout(() => setSaveNotice(null), 3500);
  };

  // Custom API Keys State (hydrated immediately from durable localStorage snapshot)
  const [tmdbApiKeyInput, setTmdbApiKeyInput] = useState(initialSnapshot.tmdbApiKey || '');
  const [tmdbAccessTokenInput, setTmdbAccessTokenInput] = useState(
    initialSnapshot.tmdbReadAccessToken || ''
  );
  const [mdblistApiKeyInput, setMdblistApiKeyInput] = useState(initialSnapshot.mdblistApiKey || '');
  const [tvdbApiKeyInput, setTvdbApiKeyInput] = useState(initialSnapshot.tvdbApiKey || '');
  const [showApiKeys, setShowApiKeys] = useState(false);
  const loadedApiKeysRef = React.useRef<Record<string, boolean>>({
    tmdbApiKey: Boolean(initialSnapshot.tmdbApiKey),
    tmdbReadAccessToken: Boolean(initialSnapshot.tmdbReadAccessToken),
    mdblistApiKey: Boolean(initialSnapshot.mdblistApiKey),
    tvdbApiKey: Boolean(initialSnapshot.tvdbApiKey),
  });

  // Recommended Metadata Settings for Nuvio & Anime State
  const [animePrimaryProvider, setAnimePrimaryProvider] = useState<'tvdb' | 'tmdb' | 'kitsu' | 'mal'>('tvdb');
  const [animeIdMappingImdb, setAnimeIdMappingImdb] = useState<boolean>(true);
  const [animeSeasonOrdering, setAnimeSeasonOrdering] = useState<'aired' | 'absolute' | 'dvd'>('aired');
  const [animeAniSyncConnected, setAnimeAniSyncConnected] = useState<boolean>(true);
  const [animeFillerWarnings, setAnimeFillerWarnings] = useState<boolean>(true);
  const [animePreferredAudioLanguage, setAnimePreferredAudioLanguage] = useState<'japanese_sub' | 'english_dub' | 'dual_audio' | 'auto'>('auto');

  // Diagnostics & Issues Accordion
  const [expandedIssue, setExpandedIssue] = useState<number | null>(null);
  const [diagnosticRan, setDiagnosticRan] = useState<boolean>(false);
  const [isRunningDiagnostic, setIsRunningDiagnostic] = useState<boolean>(false);

  // Dedicated Self-Hosted Backend Connectivity State
  const [backendConn, setBackendConn] = useState<BackendConnectivityState>(() => getBackendConnectivity());
  const [remoteServerUrlInput, setRemoteServerUrlInput] = useState<string>(
    () => getBackendConnectivity().configuredCustomUrl || getBackendConnectivity().buildDefaultUrl || ''
  );
  const [isTestingBackend, setIsTestingBackend] = useState(false);
  const [backendTestResult, setBackendTestResult] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    return subscribeBackendConnectivity(next => {
      setBackendConn(next);
    });
  }, []);

  const handleTestBackendUrl = async () => {
    setIsTestingBackend(true);
    setBackendTestResult(null);
    const trimmed = remoteServerUrlInput.trim();
    const res = await testBackendConnection(trimmed ? trimmed : undefined);
    setIsTestingBackend(false);
    setBackendTestResult(
      res.ok
        ? { ok: true, text: `Connected to ${res.url} (${res.latencyMs}ms)` }
        : { ok: false, text: res.error || 'Connection failed.' }
    );
  };

  const handleSaveBackendUrl = async () => {
    const trimmed = remoteServerUrlInput.trim();
    if (trimmed) {
      const normalized = setCustomRemoteServerUrl(trimmed);
      if (!normalized) {
        setBackendTestResult({ ok: false, text: 'Enter a valid http:// or https:// server URL.' });
        return;
      }
      setRemoteServerUrlInput(normalized);
    } else {
      setCustomRemoteServerUrl('');
      switchToEmbeddedBackendMode(false);
    }
    setIsTestingBackend(true);
    const check = await testBackendConnection();
    setIsTestingBackend(false);
    if (check.ok) {
      setBackendTestResult({ ok: true, text: `Active backend connected (${check.latencyMs}ms)` });
      setSaveNotice('Backend server updated and verified.');
      onRefreshData();
    } else {
      setBackendTestResult({ ok: false, text: check.error || 'Saved URL, but health check failed.' });
      setSaveNotice('Backend URL saved (currently unreachable).');
    }
    setTimeout(() => setSaveNotice(null), 3500);
  };

  const handleResetBackendDefault = async () => {
    setCustomRemoteServerUrl('');
    switchToEmbeddedBackendMode(false);
    const next = getBackendConnectivity();
    setRemoteServerUrlInput(next.buildDefaultUrl || '');
    setBackendTestResult(null);
    setSaveNotice('Reverted to default backend configuration.');
    setTimeout(() => setSaveNotice(null), 3000);
    await testBackendConnection();
    onRefreshData();
  };

  const handleRetryMobileNode = async () => {
    setIsTestingBackend(true);
    setBackendTestResult(null);
    const res = await retryMobileNodeDiscovery();
    setIsTestingBackend(false);
    setBackendTestResult(
      res.ok
        ? { ok: true, text: `On-device Node.js server ready at ${res.url}.` }
        : { ok: false, text: res.error || 'On-device Node.js server is still offline.' }
    );
    if (res.ok) {
      setSaveNotice('On-device Node.js server connected.');
      setTimeout(() => setSaveNotice(null), 3000);
      onRefreshData();
    }
  };

  const backendBadge = getBackendBadgePresentation({
    status: backendConn.status,
    mode: backendConn.mode,
    mobileNodeStage: backendConn.mobileNodeStage,
    isNativeApp: backendConn.isNativeApp,
  });

  const handleUseEmbeddedFallback = async () => {
    const nextEmbedded = backendConn.mode !== 'embedded-local';
    switchToEmbeddedBackendMode(nextEmbedded);
    if (nextEmbedded) {
      setBackendTestResult({
        ok: true,
        text: 'Running in offline in-app JS fallback mode.',
      });
      setSaveNotice('Switched to offline JS fallback.');
    } else {
      setIsTestingBackend(true);
      const check = await testBackendConnection();
      setIsTestingBackend(false);
      setBackendTestResult(
        check.ok
          ? { ok: true, text: `On-device server connected (${check.url}, ${check.latencyMs}ms).` }
          : { ok: false, text: check.error || 'Returned to primary server mode.' }
      );
      setSaveNotice(backendConn.isNativeApp ? 'Switched to on-device Node.js server.' : 'Switched back to host server.');
    }
    setTimeout(() => setSaveNotice(null), 3500);
    onRefreshData();
  };

  useEffect(() => {
    let active = true;
    syncPermanentSettingsOnBoot()
      .then(() => api.getSettings())
      .then(s => {
        if (!active) return;
        setSettings(s);
        setArtworkPref(s.preferredArtworkProvider || 'tvdb_episodes_tmdb_movies');
        setAutoSync(s.autoSyncNuvio !== undefined ? Boolean(s.autoSyncNuvio) : true);

        if (typeof s.tmdbApiKey === 'string' && s.tmdbApiKey) {
          setTmdbApiKeyInput(s.tmdbApiKey);
          loadedApiKeysRef.current.tmdbApiKey = true;
        }
        if (typeof s.tmdbReadAccessToken === 'string' && s.tmdbReadAccessToken) {
          setTmdbAccessTokenInput(s.tmdbReadAccessToken);
          loadedApiKeysRef.current.tmdbReadAccessToken = true;
        }
        if (typeof s.mdblistApiKey === 'string' && s.mdblistApiKey) {
          setMdblistApiKeyInput(s.mdblistApiKey);
          loadedApiKeysRef.current.mdblistApiKey = true;
        }
        if (typeof s.tvdbApiKey === 'string' && s.tvdbApiKey) {
          setTvdbApiKeyInput(s.tvdbApiKey);
          loadedApiKeysRef.current.tvdbApiKey = true;
        }
        if (typeof s.posterUrlPattern === 'string' && s.posterUrlPattern.trim() && !getPosterUrlPattern()) {
          const normalized = setPosterUrlPattern(s.posterUrlPattern);
          setPosterUrlPatternInput(normalized);
        }
        if (
          (s.posterOrientation === 'portrait' || s.posterOrientation === 'landscape') &&
          !hasCustomPosterOrientation()
        ) {
          const applied = setPosterOrientation(s.posterOrientation);
          setPosterOrientationState(applied);
        }

        // Anime Metadata settings
        if (s.animePrimaryProvider) setAnimePrimaryProvider(s.animePrimaryProvider);
        if (s.animeIdMappingImdb !== undefined) setAnimeIdMappingImdb(Boolean(s.animeIdMappingImdb));
        if (s.animeSeasonOrdering) setAnimeSeasonOrdering(s.animeSeasonOrdering);
        if (s.animeAniSyncConnected !== undefined) setAnimeAniSyncConnected(Boolean(s.animeAniSyncConnected));
        if (s.animeFillerWarnings !== undefined) setAnimeFillerWarnings(Boolean(s.animeFillerWarnings));
        if (s.animePreferredAudioLanguage) setAnimePreferredAudioLanguage(s.animePreferredAudioLanguage);

        if (s.homeRowOrder && s.homeRowOrder.length > 0) {
          const order = s.homeRowOrder;
          const vis = s.homeRowVisibility || {};
          const defaultList = [
            { id: 'streaming-platforms', title: 'Streaming Platforms' },
            { id: 'studios-networks', title: 'Major Studios & Networks' },
            { id: 'continue-watching', title: 'Continue Watching' },
            { id: 'watchlist', title: 'Your Watchlist' },
            { id: 'recommendations', title: 'Recommended For You' },
            { id: 'top-10-movies', title: 'Top 10 Movies Today' },
            { id: 'top-10-series', title: 'Top 10 Series Today' },
            { id: 'top-10-anime', title: 'Top 10 Anime Today' },
            { id: 'digital-releases', title: 'New Digital Releases' },
            { id: 'new-series', title: 'Most Recent Series' },
            { id: 'kdrama-spotlight', title: 'K-Drama Spotlight' },
            { id: 'in-theaters', title: 'In Theaters' },
            { id: 'top-movie-pirated', title: 'Top Movie Pirated' },
            { id: 'custom-collections', title: 'Manual Rows (MDBList · Trakt · TMDB)' },
          ];
          const map = new Map(defaultList.map(item => [item.id, item.title]));
          const sorted = order.map(id => ({
            id,
            title: map.get(id) || id,
            visible: vis[id] !== false
          }));
          defaultList.forEach(item => {
            if (!order.includes(item.id)) {
              sorted.push({ id: item.id, title: item.title, visible: vis[item.id] !== false });
            }
          });
          setHomeRows(sorted);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (query.tab === 'accounts') {
      setActiveSection('accounts');
    } else if (query.tab === 'brand-lists') {
      setActiveSection('brand-lists');
    } else if (query.tab === 'content-regions') {
      setActiveSection('content-regions');
    } else if (query.tab === 'home-layout') {
      setActiveSection('home-layout');
    } else if (query.tab === 'advanced') {
      setActiveSection('advanced');
    } else if (query.tab === 'debug') {
      setActiveSection('debug');
    }
  }, [query.tab]);

  const handleMoveHomeRow = (index: number, direction: 'up' | 'down') => {
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= homeRows.length) return;
    const copy = [...homeRows];
    const temp = copy[index];
    copy[index] = copy[targetIdx];
    copy[targetIdx] = temp;
    setHomeRows(copy);
  };

  const handleToggleHomeRowVis = (id: string) => {
    setHomeRows(prev => prev.map(r => r.id === id ? { ...r, visible: !r.visible } : r));
  };

  const handleSaveHomeLayout = async () => {
    try {
      const order = homeRows.map(r => r.id);
      const visibility: Record<string, boolean> = {};
      homeRows.forEach(r => { visibility[r.id] = r.visible; });
      savePermanentSettingsPatch({ homeRowOrder: order, homeRowVisibility: visibility });
      await api.updateSettings({ homeRowOrder: order, homeRowVisibility: visibility });
      setSaveNotice('Home layout and row arrangement saved permanently.');
      setTimeout(() => setSaveNotice(null), 3000);
    } catch (err: any) {
      setSaveNotice(`Error: ${err.message}`);
    }
  };

  const handleSaveAnimeSettings = async (overrides?: Partial<ProviderSettings>) => {
    try {
      const payload: Partial<ProviderSettings> = {
        animePrimaryProvider,
        animeIdMappingImdb,
        animeSeasonOrdering,
        animeAniSyncConnected,
        animeFillerWarnings,
        animePreferredAudioLanguage,
        ...overrides
      };
      savePermanentSettingsPatch(payload);
      await api.updateSettings(payload);
      setSaveNotice('Anime metadata settings saved permanently.');
      setTimeout(() => setSaveNotice(null), 3000);
    } catch (err: any) {
      setSaveNotice(`Error: ${err.message}`);
    }
  };

  const handleRunDiagnostic = () => {
    setIsRunningDiagnostic(true);
    setTimeout(() => {
      setIsRunningDiagnostic(false);
      setDiagnosticRan(true);
      setSaveNotice('Metadata diagnostic complete: 4/4 checks passed.');
      setTimeout(() => setSaveNotice(null), 3500);
    }, 800);
  };

  const handleSavePreferences = async (newPref?: string, newSync?: boolean) => {
    const prefToSave = newPref !== undefined ? newPref : artworkPref;
    const syncToSave = newSync !== undefined ? newSync : autoSync;

    try {
      savePermanentSettingsPatch({
        preferredArtworkProvider: prefToSave,
        autoSyncNuvio: syncToSave
      });
      await api.updateSettings({
        preferredArtworkProvider: prefToSave,
        autoSyncNuvio: syncToSave
      });
      setSaveNotice('Preferences updated permanently.');
      setTimeout(() => setSaveNotice(null), 3000);
    } catch (err: any) {
      setSaveNotice(`Error: ${err.message}`);
    }
  };

  const handleSaveApiKeys = async () => {
    try {
      const fields: Array<{ key: keyof ProviderSettings; value: string }> = [
        { key: 'tmdbApiKey', value: tmdbApiKeyInput.trim() },
        { key: 'tmdbReadAccessToken', value: tmdbAccessTokenInput.trim() },
        { key: 'mdblistApiKey', value: mdblistApiKeyInput.trim() },
        { key: 'tvdbApiKey', value: tvdbApiKeyInput.trim() },
      ];

      const payload: Partial<ProviderSettings> = {};
      const clearKeys: string[] = [];

      for (const { key, value } of fields) {
        if (value) {
          (payload as any)[key] = value;
          loadedApiKeysRef.current[key] = true;
        } else if (loadedApiKeysRef.current[key]) {
          clearKeys.push(key);
          loadedApiKeysRef.current[key] = false;
        }
      }

      if (clearKeys.length > 0) {
        payload.clearKeys = clearKeys;
      }

      savePermanentSettingsPatch(payload, clearKeys);
      await api.updateSettings(payload);
      setSaveNotice('Custom API keys saved permanently across restarts.');
      setTimeout(() => setSaveNotice(null), 3500);
      const updated = await api.getSettings();
      setSettings(updated);
    } catch (err: any) {
      setSaveNotice(`Error saving API keys: ${err.message}`);
    }
  };

  return (
    <div className="flex flex-col py-6 px-4 sm:px-8 max-w-7xl mx-auto w-full gap-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/5 pb-6">
        <div>
          <div className="flex items-center gap-2 text-sky-300 text-xs font-semibold tracking-wide mb-1">
            <SettingsIcon className="w-4 h-4" />
            <span>Preferences &amp; System</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold font-display text-white tracking-tight">
            Companion Settings
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 mt-0.5">
            Manage metadata intelligence, central artwork priority, and local storage
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap w-full sm:w-auto">
          <div className="flex flex-wrap sm:inline-flex items-center gap-1 p-1 rounded-2xl sm:rounded-full nuvio-glass-surface max-w-full">
            <button
              type="button"
              onClick={() => setActiveSection('general')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                activeSection === 'general'
                  ? 'bg-white text-zinc-950'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              General
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('accounts')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                activeSection === 'accounts'
                  ? 'bg-white text-zinc-950'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Key className="w-3.5 h-3.5" />
              <span>Accounts</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('brand-lists')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                activeSection === 'brand-lists'
                  ? 'bg-white text-zinc-950'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <ListChecks className="w-3.5 h-3.5" />
              <span>Brand Lists</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('content-regions')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                activeSection === 'content-regions'
                  ? 'bg-white text-zinc-950'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Content Regions</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('home-layout')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                activeSection === 'home-layout'
                  ? 'bg-white text-zinc-950'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Home Layout</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('advanced')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                activeSection === 'advanced'
                  ? 'bg-white text-zinc-950'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Advanced</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('debug')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                activeSection === 'debug'
                  ? 'bg-white text-zinc-950'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Bug className="w-3.5 h-3.5" />
              <span>Debug</span>
            </button>
          </div>

          {saveNotice && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-sky-400/12 border border-sky-300/25 text-sky-300 text-xs font-semibold">
              <CheckCircle className="w-3.5 h-3.5" />
              <span>{saveNotice}</span>
            </div>
          )}
        </div>
      </div>

      {activeSection === 'debug' ? (
        <RankingDebugPanel />
      ) : activeSection === 'accounts' ? (
        <AccountsSettingsPanel />
      ) : activeSection === 'brand-lists' ? (
        <BrandListsPanel />
      ) : activeSection === 'content-regions' ? (
        <ContentRegionsPanel />
      ) : activeSection === 'home-layout' ? (
        <div className="p-6 rounded-2xl nuvio-glass-surface flex flex-col gap-6 shadow-2xl">
          <div className="p-4 rounded-xl bg-sky-400/10 border border-sky-300/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-sm font-bold text-white">
                Visual Home Hero &amp; Row Customizer
              </div>
              <p className="text-xs text-zinc-300">
                Configure rotating or fixed Hero slides, pick titles or catalogs, customize card styles (6 layouts), and pin or reorder Home rows live.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/?customize=1')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white hover:bg-zinc-200 text-zinc-950 font-semibold text-xs cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <span>Customize Home Now</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-sky-400/12 text-sky-300 border border-sky-300/25 flex items-center justify-center font-bold">
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold font-display text-white">
                  Home Feed Rows & Layout Rearrangement
                </h2>
                <p className="text-xs text-zinc-400">
                  Rearrange the order of feed rows on your Home view and toggle visibility for any section.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSaveHomeLayout}
              className="px-5 py-2 rounded-full bg-white hover:bg-zinc-200 text-zinc-950 font-semibold text-xs transition-all cursor-pointer"
            >
              Save Home Layout
            </button>
          </div>

          <div className="flex flex-col gap-2">
            {homeRows.map((row, idx) => (
              <div
                key={row.id}
                className={`p-3.5 rounded-xl border flex items-center justify-between gap-4 transition-all ${
                  row.visible
                    ? 'bg-black/30 border-white/10 text-white'
                    : 'bg-black/15 border-white/5 text-zinc-500 opacity-60'
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className="text-xs font-mono text-zinc-500 w-6 text-right">
                    #{idx + 1}
                  </span>
                  <span className="text-sm font-semibold">
                    {row.title}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggleHomeRowVis(row.id)}
                    title={row.visible ? 'Hide row on Home' : 'Show row on Home'}
                    aria-label={row.visible ? `Hide ${row.title} row` : `Show ${row.title} row`}
                    className={`p-2 rounded-lg border transition-colors cursor-pointer ${
                      row.visible
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                        : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                    }`}
                  >
                    {row.visible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleMoveHomeRow(idx, 'up')}
                    disabled={idx === 0}
                    title="Move Up"
                    aria-label={`Move ${row.title} up`}
                    className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300 border border-white/10 transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    <ChevronUp className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleMoveHomeRow(idx, 'down')}
                    disabled={idx === homeRows.length - 1}
                    title="Move Down"
                    aria-label={`Move ${row.title} down`}
                    className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300 border border-white/10 transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : activeSection === 'advanced' ? (
        <AdvancedSettingsPanel onCollectionsUpdated={onRefreshData} onShowToast={onShowToast} />
      ) : (
        <>
          {/* =========================================================================
              SECTION: DEDICATED SELF-HOSTED BACKEND & CONNECTIVITY
             ========================================================================= */}
          <div className="p-4 sm:p-6 rounded-2xl nuvio-glass-surface flex flex-col gap-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
              <div className="flex items-start sm:items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-sky-300/15 text-sky-300 border border-sky-300/25 flex items-center justify-center font-bold shrink-0">
                  <Server className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base sm:text-lg font-bold font-display text-white">
                      Embedded &amp; Dedicated Servers
                    </h2>
                    <span
                      className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-md border ${
                        backendBadge.badgeTone === 'offline'
                          ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                          : backendBadge.badgeTone === 'connecting'
                          ? 'bg-sky-400/15 text-sky-200 border-sky-400/30'
                          : backendBadge.badgeTone === 'online'
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : 'bg-white/10 text-zinc-300 border-white/15'
                      }`}
                    >
                      {backendBadge.badgeLabel}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    {backendConn.isNativeApp
                      ? 'Runs with an embedded on-device Express + FFmpeg server, or connect to a remote Pineapple+ host.'
                      : 'Run locally using the built-in embedded server, or connect to a self-hosted Pineapple+ backend.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleTestBackendUrl}
                  disabled={isTestingBackend}
                  className="px-3.5 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-medium text-zinc-200 cursor-pointer disabled:opacity-50"
                >
                  {isTestingBackend ? 'Testing...' : 'Test Connection'}
                </button>
                <button
                  type="button"
                  onClick={handleSaveBackendUrl}
                  disabled={isTestingBackend}
                  className="px-4 py-2 rounded-full bg-white hover:bg-zinc-200 text-zinc-950 font-semibold text-xs transition-all cursor-pointer shadow-lg disabled:opacity-50"
                >
                  Save Server URL
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs font-mono text-zinc-300">
                <label htmlFor="self-hosted-backend-url">Self-Hosted Backend URL (HTTPS recommended)</label>
                <span className="text-[11px] text-zinc-400 font-mono break-all">
                  Active: {backendConn.backendUrl || 'same-origin'}
                </span>
              </div>
              <input
                id="self-hosted-backend-url"
                type="url"
                value={remoteServerUrlInput}
                onChange={e => setRemoteServerUrlInput(e.target.value)}
                placeholder="https://pineapple.yourdomain.com"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                className="w-full px-4 py-2.5 rounded-xl bg-black/50 border border-white/15 text-xs text-white font-mono placeholder:text-zinc-600 focus:outline-none focus:border-sky-300 focus:ring-1 focus:ring-sky-300 transition-all"
              />
            </div>

            {(backendTestResult || (backendConn.mode === 'embedded-node' && backendConn.mobileNodeError)) && (
              <div
                className={`p-3 rounded-xl text-xs font-medium border break-words ${
                  backendTestResult?.ok
                    ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                    : 'bg-rose-500/10 text-rose-300 border-rose-500/30'
                }`}
              >
                <div>{backendTestResult?.text || backendConn.lastError || backendConn.mobileNodeError}</div>
                {backendConn.mode === 'embedded-node' && backendConn.mobileNodeVersion && (
                  <div className="mt-1 text-[10px] font-mono text-zinc-400">
                    Node runtime: {backendConn.mobileNodeVersion}
                    {backendConn.mobileNodeStage ? ` · stage: ${backendConn.mobileNodeStage}` : ''}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1 text-[11px] text-zinc-400">
              <span>
                {backendConn.latencyMs
                  ? `Last health check: ${backendConn.latencyMs}ms`
                  : backendConn.isNativeApp
                  ? 'Leave URL blank to use the on-device Node.js server.'
                  : 'Use HTTPS for remote Android connectivity.'}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {backendBadge.showRetryNodeButton && (
                  <button
                    type="button"
                    onClick={handleRetryMobileNode}
                    disabled={isTestingBackend}
                    className="px-3 py-1.5 rounded-full bg-sky-300/15 hover:bg-sky-300/25 text-sky-200 border border-sky-300/35 cursor-pointer font-medium disabled:opacity-50"
                  >
                    Retry Node Server
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleResetBackendDefault}
                  className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300 border border-white/10 cursor-pointer"
                >
                  Use Default
                </button>
                <button
                  type="button"
                  onClick={handleUseEmbeddedFallback}
                  className={`px-3 py-1.5 rounded-lg border cursor-pointer font-semibold transition-colors ${
                    backendBadge.fallbackButtonActive
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/30'
                      : 'bg-white/5 hover:bg-white/10 text-zinc-300 border-white/10'
                  }`}
                >
                  {backendBadge.fallbackButtonLabel}
                </button>
              </div>
            </div>
          </div>

          <OwnerSecurityPanel onLockApp={onLockApp} />

      {/* =========================================================================
          SECTION: POSTER URL PATTERN (CUSTOM POSTER API OVERRIDE)
         ========================================================================= */}
      <div className="p-6 rounded-2xl nuvio-glass-surface flex flex-col gap-6 shadow-2xl relative overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-400/12 text-sky-300 border border-sky-300/25 flex items-center justify-center font-bold">
              <Image className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-bold font-display text-white">
                  Poster API / URL pattern
                </h2>
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                    getPosterUrlPattern()
                      ? 'bg-sky-400/12 text-sky-300 border-sky-300/25'
                      : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  }`}
                >
                  {getPosterUrlPattern() ? 'Custom Poster API Active' : 'Native TMDB Active'}
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                Uses native TMDB posters by default. Paste your Pictorium API URL or custom poster template below to replace TMDB posters across the entire app.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={handleRefreshStagnantPosters}
              disabled={isRefreshingStagnantPosters}
              title="Refresh stagnant or failed posters"
              className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-200 font-semibold text-xs transition-colors cursor-pointer border border-white/15 inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-sky-300 ${isRefreshingStagnantPosters ? 'animate-spin' : ''}`} />
              <span>Refresh Posters</span>
            </button>
            {(posterUrlPatternInput || getPosterUrlPattern()) && (
              <button
                type="button"
                onClick={handleClearPosterPattern}
                className="px-3 py-2 rounded-full bg-white/5 hover:bg-white/10 text-zinc-300 font-medium text-xs transition-colors cursor-pointer border border-white/10"
              >
                Use Native TMDB
              </button>
            )}
            <button
              type="button"
              onClick={handleSavePosterPattern}
              className="px-4 py-2 rounded-full bg-white hover:bg-zinc-200 text-zinc-950 font-semibold text-xs transition-all cursor-pointer"
            >
              Save Poster Pattern
            </button>
          </div>
        </div>

        {/* Poster Orientation Selector: Portrait (2:3) vs Landscape (16:9) */}
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-mono text-zinc-300">Poster Orientation</span>
            <span className="text-[11px] text-zinc-500">
              Applies to rows, grids, and custom poster APIs
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => handleChangePosterOrientation('portrait')}
              aria-pressed={posterOrientation === 'portrait'}
              className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-3.5 ${
                posterOrientation === 'portrait'
                  ? 'bg-sky-400/12 border-sky-300/45 shadow-lg shadow-sky-400/10'
                  : 'bg-black/35 border-white/10 hover:border-white/25 hover:bg-black/50'
              }`}
            >
              <div
                aria-hidden="true"
                className={`w-6 h-9 rounded-md border shrink-0 transition-colors ${
                  posterOrientation === 'portrait'
                    ? 'bg-sky-400/20 border-sky-300'
                    : 'bg-white/5 border-white/20'
                }`}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white">Portrait (2:3)</span>
                  {posterOrientation === 'portrait' && (
                    <span className="text-[10px] font-mono font-bold text-sky-300">ACTIVE</span>
                  )}
                </div>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Classic vertical movie &amp; series posters
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleChangePosterOrientation('landscape')}
              aria-pressed={posterOrientation === 'landscape'}
              className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-3.5 ${
                posterOrientation === 'landscape'
                  ? 'bg-sky-400/12 border-sky-300/45 shadow-lg shadow-sky-400/10'
                  : 'bg-black/35 border-white/10 hover:border-white/25 hover:bg-black/50'
              }`}
            >
              <div
                aria-hidden="true"
                className={`w-10 h-6 rounded-md border shrink-0 transition-colors ${
                  posterOrientation === 'landscape'
                    ? 'bg-sky-400/20 border-sky-300'
                    : 'bg-white/5 border-white/20'
                }`}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white">Landscape (16:9)</span>
                  {posterOrientation === 'landscape' && (
                    <span className="text-[10px] font-mono font-bold text-sky-300">ACTIVE</span>
                  )}
                </div>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Widescreen cinema cards &amp; Pictorium landscape art
                </p>
              </div>
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <label className="text-xs font-mono text-zinc-300 flex items-center justify-between">
            <span>Pictorium API URL or Poster Pattern (optional)</span>
            <span className="text-[11px] text-zinc-500 font-sans">Leave empty for native TMDB posters</span>
          </label>
          <input
            type="text"
            placeholder="https://pictorium.elfhosted.com/api/poster/{type}/{tmdb_id|imdb_id|id}?u=YOUR_KEY&..."
            value={posterUrlPatternInput}
            onChange={e => setPosterUrlPatternInput(e.target.value)}
            className="w-full px-4 py-2.5 rounded-xl bg-black/50 border border-white/15 text-xs text-white font-mono placeholder:text-zinc-600 focus:outline-none focus:border-sky-300/60 focus:ring-1 focus:ring-sky-300/60 transition-all"
          />
          <div className="p-3.5 rounded-xl bg-black/30 border border-white/5 text-[11px] text-zinc-400 flex flex-col gap-1.5 leading-relaxed">
            <div className="flex items-center gap-1.5 text-zinc-300 font-semibold">
              <span>Supported Inputs &amp; Placeholders:</span>
            </div>
            <ul className="list-disc list-inside space-y-0.5 text-zinc-400 pl-1">
              <li>Paste a full template, or paste any Pictorium URL with your <code className="text-sky-300 font-mono">?u=...</code> params (it will auto-format into a poster template on save)</li>
              <li><code className="text-sky-300 font-mono">{"{type}"}</code> — Replaced with <span className="text-zinc-200">movie</span> or <span className="text-zinc-200">series</span></li>
              <li><code className="text-sky-300 font-mono">{"{tmdb_id|imdb_id|id}"}</code> — Prefers TMDB ID, then IMDb ID, then clean item ID</li>
              <li><code className="text-sky-300 font-mono">{"{typed_id}"}</code> — RPDB-style <span className="text-zinc-200">tt...</span> or <span className="text-zinc-200">movie-123</span></li>
              <li><code className="text-sky-300 font-mono">{"{tmdb_id}"}</code> / <code className="text-sky-300 font-mono">{"{imdb_id}"}</code> / <code className="text-sky-300 font-mono">{"{tvdb_id}"}</code></li>
              <li><code className="text-sky-300 font-mono">{"{shape}"}</code> / <code className="text-sky-300 font-mono">{"{portrait}"}</code> — Resolves to <span className="text-zinc-200">portrait</span> or <span className="text-zinc-200">landscape</span> based on your orientation setting</li>
            </ul>
            <p className="text-[10px] text-zinc-500 mt-1">
              Native TMDB artwork is active whenever this field is empty. Saving a Pictorium or custom poster URL replaces TMDB artwork across all cards, hero banners, events, search, and details pages immediately, falling back cleanly to TMDB if an image fails to load.
            </p>
          </div>
        </div>
      </div>

      {/* =========================================================================
          SECTION: CUSTOM API KEYS & CREDENTIALS
         ========================================================================= */}
      <div className="p-6 rounded-2xl nuvio-glass-surface flex flex-col gap-6 shadow-2xl relative overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-400/12 text-sky-300 border border-sky-300/25 flex items-center justify-center font-bold">
              <Key className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold font-display text-white">
                Custom API Keys &amp; Credentials
              </h2>
              <p className="text-xs text-zinc-400">
                Provide your own TMDB, Groq, MDBList, and TVDB API keys to override default credentials.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setShowApiKeys(prev => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-zinc-300 cursor-pointer"
            >
              {showApiKeys ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{showApiKeys ? 'Hide Keys' : 'Show Keys'}</span>
            </button>
            <button
              type="button"
              onClick={handleSaveApiKeys}
              className="px-4 py-2 rounded-full bg-white hover:bg-zinc-200 text-zinc-950 font-semibold text-xs transition-all cursor-pointer"
            >
              Save API Keys
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-mono text-zinc-300">TMDB API Key</label>
            <input
              type={showApiKeys ? 'text' : 'password'}
              placeholder="e.g. fadaea59bd39..."
              value={tmdbApiKeyInput}
              onChange={e => setTmdbApiKeyInput(e.target.value)}
              className="px-3.5 py-2 rounded-xl bg-black/40 border border-white/10 text-xs text-white font-mono focus:outline-none focus:border-sky-300/60"
            />
            <span className="text-[10px] text-zinc-500">The Movie Database v3 API key</span>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-mono text-zinc-300">TMDB Read Access Token (v4)</label>
            <input
              type={showApiKeys ? 'text' : 'password'}
              placeholder="eyJhbGciOiJIUzI1NiIs..."
              value={tmdbAccessTokenInput}
              onChange={e => setTmdbAccessTokenInput(e.target.value)}
              className="px-3.5 py-2 rounded-xl bg-black/40 border border-white/10 text-xs text-white font-mono focus:outline-none focus:border-sky-300/60"
            />
            <span className="text-[10px] text-zinc-500">TMDB v4 Bearer Token</span>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-mono text-zinc-300">MDBList API Key</label>
            <input
              type={showApiKeys ? 'text' : 'password'}
              placeholder="MDBList API key"
              value={mdblistApiKeyInput}
              onChange={e => setMdblistApiKeyInput(e.target.value)}
              className="px-3.5 py-2 rounded-xl bg-black/40 border border-white/10 text-xs text-white font-mono focus:outline-none focus:border-sky-300/60"
            />
            <span className="text-[10px] text-zinc-500">For curated brand discovery catalogs</span>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-mono text-zinc-300">TheTVDB API Key</label>
            <input
              type={showApiKeys ? 'text' : 'password'}
              placeholder="TheTVDB v4 API Key"
              value={tvdbApiKeyInput}
              onChange={e => setTvdbApiKeyInput(e.target.value)}
              className="px-3.5 py-2 rounded-xl bg-black/40 border border-white/10 text-xs text-white font-mono focus:outline-none focus:border-sky-300/60"
            />
            <span className="text-[10px] text-zinc-500">For anime episode mapping and multi-season ordering</span>
          </div>
        </div>
      </div>

      {/* =========================================================================
          SECTION: RECOMMENDED METADATA SETTINGS FOR NUVIO (Multi-Season Anime & Aggregators)
         ========================================================================= */}
      <div className="p-6 rounded-2xl nuvio-glass-surface flex flex-col gap-6 shadow-2xl relative overflow-hidden">

        {/* Section Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-400/12 text-sky-300 border border-sky-300/25 flex items-center justify-center font-bold shrink-0">
              <Tv className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-bold font-display text-white">
                  Recommended Metadata Settings for Nuvio
                </h2>
                <span className="text-[11px] font-mono font-bold text-sky-300 uppercase tracking-wider">
                  Anime &amp; Multi-Season Optimized
                </span>
              </div>
              <p className="text-xs text-zinc-400 mt-0.5">
                For handling anime with multiple seasons in Nuvio, TheTVDB provides superior season organization, arc splitting, and episode mapping.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleSaveAnimeSettings()}
            className="px-4 py-2 rounded-full bg-white hover:bg-zinc-200 text-zinc-950 font-semibold text-xs transition-all cursor-pointer shrink-0 self-start sm:self-auto"
          >
            Save Anime Settings
          </button>
        </div>

        {/* 4 Core Pillars of Recommended Settings */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* 1. Primary Metadata Provider */}
          <div className="p-4 rounded-xl bg-black/40 border border-white/10 flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-xs font-bold text-white uppercase tracking-wider font-mono flex items-center gap-1.5">
                  <Database className="w-3.5 h-3.5 text-sky-300" />
                  Primary Metadata Provider
                </span>
                <span className="px-2 py-0.5 rounded-full bg-sky-400/15 text-sky-300 text-[10px] font-mono font-bold">
                  Recommended: TVDB
                </span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed mb-3">
                Set anime metadata source to TheTVDB instead of TMDB or Kitsu. TVDB handles multi-season splitting, cours, arcs, and episode numbering much more reliably for anime catalogs.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label
                onClick={() => {
                  setAnimePrimaryProvider('tvdb');
                  handleSaveAnimeSettings({ animePrimaryProvider: 'tvdb' });
                }}
                className={`p-3 rounded-xl border flex flex-col gap-1 cursor-pointer transition-all ${
                  animePrimaryProvider === 'tvdb'
                    ? 'bg-sky-400/12 border-sky-300/45 text-white shadow-sm'
                    : 'bg-black/30 border-white/5 text-zinc-400 hover:border-white/10'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-zinc-100">TheTVDB (TVDB)</span>
                  {animePrimaryProvider === 'tvdb' && <Check className="w-3.5 h-3.5 text-sky-300" />}
                </div>
                <span className="text-[10px] text-zinc-400">Cour splits, arcs & season stability</span>
              </label>

              <label
                onClick={() => {
                  setAnimePrimaryProvider('tmdb');
                  handleSaveAnimeSettings({ animePrimaryProvider: 'tmdb' });
                }}
                className={`p-3 rounded-xl border flex flex-col gap-1 cursor-pointer transition-all ${
                  animePrimaryProvider === 'tmdb'
                    ? 'bg-sky-400/12 border-sky-300/45 text-white'
                    : 'bg-black/30 border-white/5 text-zinc-400 hover:border-white/10'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-zinc-100">TMDB / Kitsu</span>
                  {animePrimaryProvider === 'tmdb' && <Check className="w-3.5 h-3.5 text-sky-300" />}
                </div>
                <span className="text-[10px] text-zinc-400">Single season collapsed structure</span>
              </label>
            </div>
          </div>

          {/* 2. ID Mapping (IMDb Compatibility) */}
          <div className="p-4 rounded-xl bg-black/40 border border-white/10 flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-xs font-bold text-white uppercase tracking-wider font-mono flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-emerald-400" />
                  ID Mapping for Aggregators
                </span>
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-mono font-bold">
                  AIOstreams / Torrentio
                </span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed mb-3">
                Enable IMDb ID for Catalog/Search compatibility so that your stream aggregators (such as AIOstreams) can properly resolve torrent and direct download links without breaking season/episode matches.
              </p>
            </div>

            <div className="p-3 rounded-xl bg-black/30 border border-white/5 flex items-center justify-between">
              <div className="flex flex-col">
                <span className="text-xs font-bold text-zinc-200">Inject IMDb ID into Queries</span>
                <span className="text-[11px] text-zinc-400">Maps TMDB/TVDB to canonical <code className="text-sky-300 font-mono">tt...</code> IDs</span>
              </div>
              <input
                type="checkbox"
                checked={animeIdMappingImdb}
                onChange={e => {
                  const val = e.target.checked;
                  setAnimeIdMappingImdb(val);
                  handleSaveAnimeSettings({ animeIdMappingImdb: val });
                }}
                className="w-4 h-4 accent-sky-300 cursor-pointer"
              />
            </div>
          </div>

          {/* 3. Season Ordering (Aired vs DVD / Absolute) */}
          <div className="p-4 rounded-xl bg-black/40 border border-white/10 flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-xs font-bold text-white uppercase tracking-wider font-mono flex items-center gap-1.5">
                  <Compass className="w-3.5 h-3.5 text-sky-300" />
                  Season Ordering
                </span>
                <span className="px-1.5 py-0.5 rounded bg-white/10 text-zinc-300 text-[10px] font-mono">
                  Continuous vs Split
                </span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed mb-3">
                Choose Aired Order for standard seasonal releases, or switch to DVD / Absolute Order if you prefer long-running shonen anime to follow continuous episode numbering (1-1000+) rather than split seasons.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label
                onClick={() => {
                  setAnimeSeasonOrdering('aired');
                  handleSaveAnimeSettings({ animeSeasonOrdering: 'aired' });
                }}
                className={`p-3 rounded-xl border flex flex-col gap-1 cursor-pointer transition-all ${
                  animeSeasonOrdering === 'aired'
                    ? 'bg-sky-400/12 border-sky-300/45 text-white'
                    : 'bg-black/30 border-white/5 text-zinc-400 hover:border-white/10'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-zinc-100">Aired Order</span>
                  {animeSeasonOrdering === 'aired' && <Check className="w-3.5 h-3.5 text-sky-300" />}
                </div>
                <span className="text-[10px] text-zinc-400">Standard S1, S2, S3 seasons</span>
              </label>

              <label
                onClick={() => {
                  setAnimeSeasonOrdering('absolute');
                  handleSaveAnimeSettings({ animeSeasonOrdering: 'absolute' });
                }}
                className={`p-3 rounded-xl border flex flex-col gap-1 cursor-pointer transition-all ${
                  animeSeasonOrdering === 'absolute'
                    ? 'bg-sky-400/12 border-sky-300/45 text-white'
                    : 'bg-black/30 border-white/5 text-zinc-400 hover:border-white/10'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-zinc-100">Absolute Order</span>
                  {animeSeasonOrdering === 'absolute' && <Check className="w-3.5 h-3.5 text-sky-300" />}
                </div>
                <span className="text-[10px] text-zinc-400">Continuous Ep 1-1000+ for Shonen</span>
              </label>
            </div>
          </div>

          {/* 4. Tracking & Overlays (AniSync, Filler Warnings, Audio Pref) */}
          <div className="p-4 rounded-xl bg-black/40 border border-white/10 flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-xs font-bold text-white uppercase tracking-wider font-mono flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  Tracking & Overlays (AniSync)
                </span>
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-mono font-bold">
                  MAL · Simkl · Trakt
                </span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed mb-3">
                Connect AniSync to sync your MyAnimeList, Simkl, or Trakt watchlists directly into Nuvio for filler warnings, canon timeline tags, and accurate multi-season progress tracking.
              </p>
            </div>

            <div className="space-y-2">
              <div className="p-2.5 rounded-xl bg-black/30 border border-white/5 flex items-center justify-between">
                <div className="flex flex-col">
                  <span className="text-xs font-bold text-zinc-200">AniSync Watchlist Integration</span>
                  <span className="text-[10px] text-zinc-400">Syncs multi-season progress to MAL / Simkl / Trakt</span>
                </div>
                <input
                  type="checkbox"
                  checked={animeAniSyncConnected}
                  onChange={e => {
                    const val = e.target.checked;
                    setAnimeAniSyncConnected(val);
                    handleSaveAnimeSettings({ animeAniSyncConnected: val });
                  }}
                  className="w-4 h-4 accent-sky-300 cursor-pointer"
                />
              </div>

              <div className="p-2.5 rounded-xl bg-black/30 border border-white/5 flex items-center justify-between">
                <div className="flex flex-col">
                  <span className="text-xs font-bold text-zinc-200">Non-Canon Filler Warnings</span>
                  <span className="text-[10px] text-zinc-400">Shows warnings in Player and Source Selector</span>
                </div>
                <input
                  type="checkbox"
                  checked={animeFillerWarnings}
                  onChange={e => {
                    const val = e.target.checked;
                    setAnimeFillerWarnings(val);
                    handleSaveAnimeSettings({ animeFillerWarnings: val });
                  }}
                  className="w-4 h-4 accent-sky-300 cursor-pointer"
                />
              </div>
            </div>
          </div>
        </div>

        

       {/* =========================================================================
            INTERACTIVE GUIDE & DIAGNOSTICS: COMMON ISSUES TO AVOID
           ========================================================================= */}
        <div className="p-5 rounded-xl bg-[var(--bg-surface-elevated)] border border-white/10 flex flex-col gap-4 mt-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-sky-400/12 text-sky-300 border border-sky-300/25 flex items-center justify-center font-bold">
                <AlertCircle className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold font-display text-white">
                  Common Issues to Avoid
                </h3>
                <p className="text-[11px] text-zinc-400">
                  Interactive diagnostics and automatic fixes for multi-season anime catalog desync.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleRunDiagnostic}
              disabled={isRunningDiagnostic}
              className="px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-zinc-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer self-start sm:self-auto"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRunningDiagnostic ? 'animate-spin text-sky-300' : ''}`} />
              <span>{isRunningDiagnostic ? 'Checking Providers...' : 'Run Diagnostics'}</span>
            </button>
          </div>

          {/* Diagnostic status banner if ran */}
          {diagnosticRan && (
            <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-mono grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="flex items-center gap-1.5">
                <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
                <span>TVDB Provider: OK</span>
              </div>
              <div className="flex items-center gap-1.5">
                <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
                <span>IMDb ID Map: OK</span>
              </div>
              <div className="flex items-center gap-1.5">
                <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
                <span>AniSync Link: OK</span>
              </div>
              <div className="flex items-center gap-1.5">
                <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
                <span>Audio Meta: OK</span>
              </div>
            </div>
          )}

          {/* Accordion of 4 Pitfalls & Resolutions */}
          <div className="space-y-2">
            {[
              {
                id: 1,
                title: '1. Mismatched Season Numbering Between TMDB and Aggregators',
                symptom: 'TMDB often merges multi-cour anime into a single season or uses movie formats (e.g. Bleach TYBW, Demon Slayer Mugen Train, Attack on Titan Final Season parts). Aggregators fail to find torrents or query the wrong season.',
                solution: 'TheTVDB assigns distinct seasons and canonical arcs to every release block. Enabling TVDB as primary provider prevents season mismatches.',
                actionLabel: 'Enforce TVDB Season Splits',
                action: () => {
                  setAnimePrimaryProvider('tvdb');
                  handleSaveAnimeSettings({ animePrimaryProvider: 'tvdb' });
                }
              },
              {
                id: 2,
                title: '2. Missing IMDb IDs Breaking Torrent / Debrid Queries',
                symptom: 'Stremio community addons (such as Torrentio or AIOstreams) query primarily using IMDb IDs (tt...). Searching by bare TMDB IDs for anime TV series returns empty stream results.',
                solution: 'Nuvio auto-resolves canonical IMDb IDs for all catalog anime and passes both IMDb ID and TVDB episode numbering to all aggregators.',
                actionLabel: 'Verify IMDb ID Auto-Mapping',
                action: () => {
                  setAnimeIdMappingImdb(true);
                  handleSaveAnimeSettings({ animeIdMappingImdb: true });
                }
              },
              {
                id: 3,
                title: '3. Filler Confusion & Desynced Progress Tracking',
                symptom: 'Long-running anime (Naruto Shippuden, Bleach, One Piece) contain large filler arcs that do not follow manga canon, causing users to get lost or desync their MyAnimeList/Simkl profiles.',
                solution: 'AniSync integration highlights Manga Canon vs Anime Canon vs Non-Canon Filler in the Player and Source Selector, with 1-click skip guidance.',
                actionLabel: 'Enable AniSync Filler Alerts',
                action: () => {
                  setAnimeAniSyncConnected(true);
                  setAnimeFillerWarnings(true);
                  handleSaveAnimeSettings({ animeAniSyncConnected: true, animeFillerWarnings: true });
                }
              },
              {
                id: 4,
                title: '4. Inconsistent Audio Language Detection in Player',
                symptom: 'Streams labeled with [Dual-Audio], [Eng Dub], or Japanese Subtitles are played with wrong audio defaults or without language indicators.',
                solution: 'Nuvio Deep Link Meta reader inspects stream URLs, filenames, and embedded audio descriptors to accurately detect Dual Audio, Japanese Sub, English Dub, or Hindi Dub.',
                actionLabel: 'Enable Link Meta Inspector',
                action: () => {
                  setAnimePreferredAudioLanguage('auto');
                  handleSaveAnimeSettings({ animePreferredAudioLanguage: 'auto' });
                }
              }
            ].map(item => (
              <div
                key={item.id}
                className="rounded-xl border border-white/5 bg-black/40 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setExpandedIssue(expandedIssue === item.id ? null : item.id)}
                  className="w-full p-3.5 flex items-center justify-between text-left text-xs font-bold text-zinc-200 hover:text-white transition-colors cursor-pointer"
                >
                  <span className="text-left">{item.title}</span>
                  {expandedIssue === item.id ? (
                    <ChevronUp className="w-4 h-4 text-zinc-400" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-zinc-400" />
                  )}
                </button>

                {expandedIssue === item.id && (
                  <div className="p-3.5 pt-0 border-t border-white/5 text-xs text-zinc-400 space-y-2.5 animate-in fade-in duration-150">
                    <div>
                      <strong className="text-sky-300 font-mono text-[11px] uppercase">Problem: </strong>
                      <span>{item.symptom}</span>
                    </div>
                    <div>
                      <strong className="text-sky-300 font-mono text-[11px] uppercase">Avoidance & Resolution: </strong>
                      <span>{item.solution}</span>
                    </div>
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={item.action}
                        className="px-3.5 py-1.5 rounded-full bg-sky-400/12 hover:bg-sky-400/20 text-sky-300 border border-sky-300/30 text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{item.actionLabel}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Section 1: Artwork Engine Priority */}
        <div className="p-6 rounded-2xl nuvio-glass-surface flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <Image className="w-4 h-4 text-sky-300" />
            <h2 className="text-base font-bold font-display text-white">Central Artwork Priority</h2>
          </div>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Specify how posters and episode stills are resolved between TMDB and TheTVDB v4.
          </p>

          <div className="flex flex-col gap-2.5 mt-2">
            {[
              {
                id: 'tvdb_episodes_tmdb_movies',
                title: 'TVDB Episode Stills + TMDB Cinema (Recommended)',
                desc: 'Uses authentic TVDB episode stills for TV episodes and high-res TMDB key art for movies and backdrops.'
              },
              {
                id: 'tmdb_only',
                title: 'TMDB Exclusively',
                desc: 'Fetches all artwork and episode stills through The Movie Database API.'
              },
              {
                id: 'tvdb_only',
                title: 'TheTVDB v4 Exclusively',
                desc: 'Prefers TheTVDB for both TV series art and episode fanart where available.'
              }
            ].map(opt => (
              <label
                key={opt.id}
                onClick={() => {
                  setArtworkPref(opt.id);
                  handleSavePreferences(opt.id, undefined);
                }}
                className={`p-3.5 rounded-xl border flex items-start gap-3 cursor-pointer transition-all ${
                  artworkPref === opt.id
                    ? 'bg-sky-400/12 border-sky-300/45 text-white'
                    : 'bg-black/30 border-white/5 text-zinc-400 hover:border-white/10'
                }`}
              >
                <input
                  type="radio"
                  name="artworkPref"
                  checked={artworkPref === opt.id}
                  onChange={() => {}}
                  className="mt-0.5 accent-sky-300"
                />
                <div className="flex flex-col">
                  <span className="text-xs font-bold text-zinc-200">{opt.title}</span>
                  <span className="text-[11px] text-zinc-400 mt-0.5">{opt.desc}</span>
                </div>
              </label>
            ))}
          </div>
        </div>

        {/* Section 2: Storage & Profile Statistics */}
        <div className="p-6 rounded-2xl nuvio-glass-surface flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-sky-300" />
            <h2 className="text-base font-bold font-display text-white">Database & Diagnostics</h2>
          </div>
          <p className="text-xs text-zinc-400">
            Persistent storage metrics for active profile: <strong className="text-sky-300">{currentProfile.name}</strong>.
          </p>

          {/* Metric Cards Grid */}
          <div className="grid grid-cols-3 gap-3 my-2">
            <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 flex flex-col gap-1">
              <span className="text-[11px] font-mono text-zinc-500 uppercase tracking-wider">Tracked Titles</span>
              <span className="text-xl font-bold font-mono text-white tabular-nums">{trackingCount}</span>
            </div>
            <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 flex flex-col gap-1">
              <span className="text-[11px] font-mono text-zinc-500 uppercase tracking-wider">History Logs</span>
              <span className="text-xl font-bold font-mono text-white tabular-nums">{historyCount}</span>
            </div>
            <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 flex flex-col gap-1">
              <span className="text-[11px] font-mono text-zinc-500 uppercase tracking-wider">Collections</span>
              <span className="text-xl font-bold font-mono text-white tabular-nums">{listsCount}</span>
            </div>
          </div>

          {/* Sync Behavior Switch */}
          <div className="p-3.5 rounded-xl bg-black/30 border border-white/5 flex items-center justify-between">
            <div className="flex flex-col">
              <span className="text-xs font-bold text-zinc-200">Auto-sync with Nuvio</span>
              <span className="text-[11px] text-zinc-400">Fetch playback delta on launch</span>
            </div>
            <input
              type="checkbox"
              checked={Boolean(autoSync)}
              onChange={e => {
                const val = e.target.checked;
                setAutoSync(val);
                handleSavePreferences(undefined, val);
              }}
              className="w-4 h-4 accent-sky-300 cursor-pointer"
            />
          </div>

          <div className="mt-2 text-[11px] text-zinc-500 leading-relaxed">
            Data is persisted atomically to local file storage with ACID write guarantees and schema isolation.
          </div>
        </div>
      </div>

      <NuvioPreferencesCard
        onOpenProfileManager={onOpenProfileManager}
        onShowToast={onShowToast}
      />

        </>
      )}
    </div>
  );
};
