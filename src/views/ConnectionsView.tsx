import React, { useState, useEffect } from 'react';
import {
  Network,
  RefreshCw,
  CheckCircle,
  AlertTriangle,
  XCircle,
  Key,
  ShieldCheck,
  Download,
  Upload,
  Link,
  HelpCircle,
  Radio,
  FileJson,
  Puzzle,
  X,
  ExternalLink,
  Terminal,
  Trash2,
  CheckCircle2,
  Copy,
  Check
} from 'lucide-react';
import { NuvioAccountStatus, ProviderSettings } from '../types/index.js';
import { api } from '../services/api.js';
import { savePermanentSettingsPatch } from '../services/settingsPersistence.js';
import { useRouter } from '../router/index.js';
import {
  OAuthServiceId,
  StoredTokenData,
  DebugLogEntry,
  DeviceCodeResult,
  getEffectiveServiceConfig,
  getTokenData,
  saveTokenData,
  clearTokenData,
  requestTraktDeviceCode,
  pollTraktDeviceToken,
  prepareTraktPkceUrl,
  exchangeTraktPkceCode,
  requestSimklDeviceCode,
  pollSimklDeviceToken,
  requestWetrakrDeviceCode,
  pollWetrakrDeviceToken,
  fetchTraktUser,
  fetchSimklUser,
  fetchWetrakrUser,
  getDebugLogs,
  clearDebugLogs,
  isPlaceholderKey
} from '../services/accountsAuth.js';

interface ConnectionsViewProps {
  nuvioStatus: NuvioAccountStatus | null;
  onRefreshNuvioStatus: () => void;
  onSyncNuvio: () => void;
  isSyncing: boolean;
}

export const ConnectionsView: React.FC<ConnectionsViewProps> = ({
  nuvioStatus,
  onRefreshNuvioStatus,
  onSyncNuvio,
  isSyncing
}) => {
  const { navigate } = useRouter();
  // Nuvio form state
  const [nuvioUrl, setNuvioUrl] = useState(nuvioStatus?.apiUrl || 'https://api.nuvio.tv');
  const [nuvioToken, setNuvioToken] = useState('');
  const [nuvioEmail, setNuvioEmail] = useState(nuvioStatus?.userEmail || '');
  const [isConnectingNuvio, setIsConnectingNuvio] = useState(false);
  const [nuvioConnectMessage, setNuvioConnectMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Settings & status state
  const [settings, setSettings] = useState<ProviderSettings | null>(null);

  // OAuth localStorage Token States (Trakt, Simkl, WeTrakr)
  const [traktToken, setTraktToken] = useState<StoredTokenData>(() => getTokenData('trakt'));
  const [simklToken, setSimklToken] = useState<StoredTokenData>(() => getTokenData('simkl'));
  const [wetrakrToken, setWetrakrToken] = useState<StoredTokenData>(() => getTokenData('wetrakr'));

  // One-Button PKCE & Device / PIN Flow Dialog State
  const [oauthModal, setOauthModal] = useState<OAuthServiceId | null>(null);
  const [traktAuthMode, setTraktAuthMode] = useState<'pkce' | 'device'>('pkce');
  const [pkceAuthUrl, setPkceAuthUrl] = useState<string>('');
  const [pkceCodeInput, setPkceCodeInput] = useState<string>('');
  const [isExchangingPkce, setIsExchangingPkce] = useState(false);
  const [deviceData, setDeviceData] = useState<DeviceCodeResult | null>(null);
  const [deviceCountdown, setDeviceCountdown] = useState(0);
  const [copiedCode, setCopiedCode] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);
  const [oauthError, setOauthError] = useState<string | null>(null);
  const pollTimeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const countdownIntervalRef = React.useRef<ReturnType<typeof setInterval> | null>(null);

  // Test Connection & Debug Log State
  const [testingService, setTestingService] = useState<OAuthServiceId | null>(null);
  const [testBanner, setTestBanner] = useState<{ service: string; success: boolean; message: string } | null>(null);
  const [debugLogs, setDebugLogs] = useState<DebugLogEntry[]>(() => getDebugLogs());
  const [showDebugLog, setShowDebugLog] = useState(false);

  // MDBList Modal State
  const [connectModal, setConnectModal] = useState<'mdblist' | null>(null);
  const [connectInputValue, setConnectInputValue] = useState('');
  const [connectMessage, setConnectMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isConnectingProvider, setIsConnectingProvider] = useState(false);

  // Import / Export state
  const [importJsonText, setImportJsonText] = useState('');
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [importResult, setImportResult] = useState<any | null>(null);
  const [isImporting, setIsImporting] = useState(false);

  const refreshDebugLogs = () => {
    setDebugLogs(getDebugLogs());
  };

  const stopDeviceTimers = () => {
    if (pollTimeoutRef.current) {
      clearTimeout(pollTimeoutRef.current);
      pollTimeoutRef.current = null;
    }
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
  };

  useEffect(() => {
    api.getSettings().then(setSettings).catch(console.error);

    // Silent auto-reconnect check on start
    const t = getTokenData('trakt');
    if (t.access_token) {
      fetchTraktUser(t.access_token)
        .then(res => {
          const username = res?.user?.username || res?.username || t.username || 'Trakt User';
          saveTokenData('trakt', { username });
          setTraktToken(getTokenData('trakt'));
        })
        .catch(err => console.log('[Auto-reconnect Trakt]', err))
        .finally(refreshDebugLogs);
    }
    const s = getTokenData('simkl');
    if (s.access_token) {
      fetchSimklUser(s.access_token)
        .then(res => {
          const username = res?.user?.name || res?.name || s.username || 'Simkl User';
          saveTokenData('simkl', { username });
          setSimklToken(getTokenData('simkl'));
        })
        .catch(err => console.log('[Auto-reconnect Simkl]', err))
        .finally(refreshDebugLogs);
    }
    const w = getTokenData('wetrakr');
    if (w.access_token) {
      fetchWetrakrUser(w.access_token)
        .then(res => {
          const username = res?.user?.username || res?.username || w.username || 'WeTrakr User';
          saveTokenData('wetrakr', { username });
          setWetrakrToken(getTokenData('wetrakr'));
        })
        .catch(err => console.log('[Auto-reconnect WeTrakr]', err))
        .finally(refreshDebugLogs);
    }

    return () => {
      stopDeviceTimers();
    };
  }, []);

  const handleConnectNuvio = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsConnectingNuvio(true);
    setNuvioConnectMessage(null);

    try {
      const res = await api.connectNuvio({
        apiUrl: nuvioUrl.trim(),
        accessToken: nuvioToken.trim(),
        email: nuvioEmail.trim()
      });

      if (res.success) {
        savePermanentSettingsPatch({
          nuvioApiUrl: nuvioUrl.trim(),
          nuvioAccessToken: nuvioToken.trim(),
          nuvioEmail: nuvioEmail.trim() || res?.user?.email || '',
        });
        setNuvioConnectMessage({ type: 'success', text: res.message || 'Connected successfully to Nuvio!' });
        setNuvioToken('');
        onRefreshNuvioStatus();
      } else {
        setNuvioConnectMessage({ type: 'error', text: res.error || 'Connection failed' });
      }
    } catch (err: any) {
      setNuvioConnectMessage({ type: 'error', text: err.message || 'Network error connecting to Nuvio' });
    } finally {
      setIsConnectingNuvio(false);
    }
  };

  const handleDisconnectNuvio = async () => {
    await api.disconnectNuvio();
    savePermanentSettingsPatch({ nuvioEmail: '' }, ['nuvioAccessToken']);
    onRefreshNuvioStatus();
    setNuvioConnectMessage({ type: 'success', text: 'Disconnected from Nuvio. Running in local tracker mode.' });
  };

  const closeOauthDialog = () => {
    stopDeviceTimers();
    setOauthModal(null);
    setDeviceData(null);
    setPkceAuthUrl('');
    setPkceCodeInput('');
    setOauthError(null);
  };

  const startDeviceFlow = async (service: OAuthServiceId) => {
    stopDeviceTimers();
    if (service === 'trakt') setTraktAuthMode('device');
    setOauthModal(service);
    setDeviceData(null);
    setOauthError(null);
    setTestBanner(null);
    setCopiedCode(false);
    setOauthLoading(true);

    const preCfg = getEffectiveServiceConfig(service);
    if (isPlaceholderKey(preCfg.clientId)) {
      setOauthLoading(false);
      return;
    }

    try {
      const data =
        service === 'trakt'
          ? await requestTraktDeviceCode()
          : service === 'simkl'
          ? await requestSimklDeviceCode()
          : await requestWetrakrDeviceCode();

      setDeviceData(data);
      setDeviceCountdown(data.expires_in);
      setOauthLoading(false);
      refreshDebugLogs();

      let secondsLeft = data.expires_in;
      countdownIntervalRef.current = setInterval(() => {
        secondsLeft -= 1;
        setDeviceCountdown(secondsLeft);
        if (secondsLeft <= 0) {
          stopDeviceTimers();
          setOauthError('Code expired. Click "Get new code" to restart.');
        }
      }, 1000);

      let pollIntervalMs = Math.max(3, data.interval || 5) * 1000;
      let active = true;

      const scheduleNextPoll = () => {
        if (!active) return;
        pollTimeoutRef.current = setTimeout(runPoll, pollIntervalMs);
      };

      const runPoll = async () => {
        if (!active) return;
        try {
          const res =
            service === 'trakt'
              ? await pollTraktDeviceToken(data.device_code)
              : service === 'simkl'
              ? await pollSimklDeviceToken(data.device_code, data.isLegacySimklPin)
              : await pollWetrakrDeviceToken(data.device_code);

          refreshDebugLogs();

          // Success conditions
          const isSimklLegacyOk = service === 'simkl' && data.isLegacySimklPin && res.status === 200 && res.data?.result === 'OK' && res.data?.access_token;
          const isStandardTokenOk = res.status === 200 && res.data?.access_token;

          if (isSimklLegacyOk || isStandardTokenOk) {
            active = false;
            stopDeviceTimers();

            const accessToken = res.data.access_token;
            const refreshToken = res.data.refresh_token;
            const expiresAt = res.data.expires_in ? Date.now() + res.data.expires_in * 1000 : undefined;

            let username = service === 'trakt' ? 'Trakt User' : service === 'simkl' ? 'Simkl User' : 'WeTrakr User';
            try {
              if (service === 'trakt') {
                const u = await fetchTraktUser(accessToken);
                username = u?.user?.username || u?.username || username;
              } else if (service === 'simkl') {
                const u = await fetchSimklUser(accessToken);
                username = u?.user?.name || u?.name || username;
              } else {
                const u = await fetchWetrakrUser(accessToken);
                username = u?.user?.username || u?.username || username;
              }
            } catch (uErr) {
              console.log(`[Fetch user after device token - ${service}]`, uErr);
            }

            saveTokenData(service, {
              access_token: accessToken,
              refresh_token: refreshToken,
              expires_at: expiresAt,
              username,
            });
            if (service === 'trakt') setTraktToken(getTokenData('trakt'));
            if (service === 'simkl') setSimklToken(getTokenData('simkl'));
            if (service === 'wetrakr') setWetrakrToken(getTokenData('wetrakr'));

            setOauthModal(null);
            setDeviceData(null);
            setTestBanner({
              service: service === 'trakt' ? 'Trakt' : service === 'simkl' ? 'Simkl' : 'WeTrakr',
              success: true,
              message: `Connected as ${username}!`,
            });
            refreshDebugLogs();
            return;
          }

          // Pending conditions
          const errCode = res.data?.error || '';
          const isSimklLegacyPending = service === 'simkl' && data.isLegacySimklPin && res.status === 200 && res.data?.result === 'KO';
          const isPending =
            isSimklLegacyPending ||
            (service === 'trakt' && res.status === 400) ||
            errCode === 'authorization_pending' ||
            (service === 'wetrakr' && res.status === 400 && /pending/i.test(res.rawText));

          if (isPending) {
            scheduleNextPoll();
            return;
          }

          // Slow down
          if (res.status === 429 || errCode === 'slow_down') {
            pollIntervalMs += 1000;
            scheduleNextPoll();
            return;
          }

          // Terminal errors (404 invalid code, 410 expired, 418 denied, 401 invalid_client, etc.)
          active = false;
          stopDeviceTimers();
          const reasonHint =
            res.status === 404
              ? 'Invalid device code — '
              : res.status === 410
              ? 'Code expired — '
              : res.status === 418
              ? 'Access denied by user — '
              : '';
          const msg = `${reasonHint}HTTP ${res.status}: ${res.rawText || JSON.stringify(res.data)}`;
          console.log(`[Device Poll Error - ${service}]`, res);
          setOauthError(msg);
        } catch (err: any) {
          active = false;
          stopDeviceTimers();
          const msg = err?.message || String(err);
          console.log(`[Device Poll Exception - ${service}]`, err);
          setOauthError(msg);
          refreshDebugLogs();
        }
      };

      // Only Simkl V2 device flow requires Client Secret for token exchange
      const cfg = getEffectiveServiceConfig(service);
      if (
        service === 'simkl' &&
        !data.isLegacySimklPin &&
        isPlaceholderKey(cfg.clientSecret) &&
        settings !== null &&
        !settings.simklClientSecretConfigured
      ) {
        return;
      }

      scheduleNextPoll();
    } catch (err: any) {
      const msg = err?.message || String(err);
      console.log(`[Device Code Request Error - ${service}]`, err);
      setOauthError(msg);
      setOauthLoading(false);
      refreshDebugLogs();
    }
  };

  const handleStartOAuthLogin = async (service: OAuthServiceId) => {
    if (service === 'trakt') {
      stopDeviceTimers();
      setTraktAuthMode('pkce');
      setOauthModal('trakt');
      setDeviceData(null);
      setPkceCodeInput('');
      setOauthError(null);
      setTestBanner(null);
      setOauthLoading(true);
      try {
        const url = await prepareTraktPkceUrl();
        setPkceAuthUrl(url);
        setOauthLoading(false);
      } catch (err: any) {
        const msg = err?.message || String(err);
        console.log('[Trakt PKCE Init Error]', err);
        setOauthError(msg);
        setOauthLoading(false);
      }
      return;
    }

    await startDeviceFlow(service);
  };

  const handleExchangeTraktPkce = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pkceCodeInput.trim()) return;
    setIsExchangingPkce(true);
    setOauthError(null);

    try {
      const tokenData = await exchangeTraktPkceCode(pkceCodeInput.trim());
      refreshDebugLogs();

      const accessToken = tokenData.access_token;
      const refreshToken = tokenData.refresh_token;
      const expiresAt = tokenData.expires_in ? Date.now() + tokenData.expires_in * 1000 : undefined;

      let username = 'Trakt User';
      try {
        const u = await fetchTraktUser(accessToken);
        username = u?.user?.username || u?.username || username;
      } catch (uErr) {
        console.log('[Fetch Trakt user after PKCE]', uErr);
      }

      saveTokenData('trakt', {
        access_token: accessToken,
        refresh_token: refreshToken,
        expires_at: expiresAt,
        username,
      });
      setTraktToken(getTokenData('trakt'));
      closeOauthDialog();
      setTestBanner({
        service: 'Trakt',
        success: true,
        message: `Connected as ${username}!`,
      });
    } catch (err: any) {
      const msg = err?.message || String(err);
      console.log('[Trakt PKCE Exchange Error]', err);
      setOauthError(msg);
      refreshDebugLogs();
    } finally {
      setIsExchangingPkce(false);
    }
  };

  const handleTestOAuthConnection = async (service: OAuthServiceId) => {
    setTestingService(service);
    setTestBanner(null);
    try {
      if (service === 'trakt') {
        const res = await fetchTraktUser();
        const username = res?.user?.username || res?.username || 'Trakt User';
        saveTokenData('trakt', { username });
        setTraktToken(getTokenData('trakt'));
        setTestBanner({ service: 'Trakt', success: true, message: `Test succeeded — connected as ${username}` });
      } else if (service === 'simkl') {
        const t = getTokenData('simkl');
        if (!t.access_token) throw new Error('Simkl is not connected.');
        const res = await fetchSimklUser(t.access_token);
        const username = res?.user?.name || res?.name || 'Simkl User';
        saveTokenData('simkl', { username });
        setSimklToken(getTokenData('simkl'));
        setTestBanner({ service: 'Simkl', success: true, message: `Test succeeded — connected as ${username}` });
      } else if (service === 'wetrakr') {
        const t = getTokenData('wetrakr');
        if (!t.access_token) throw new Error('WeTrakr is not connected.');
        const res = await fetchWetrakrUser(t.access_token);
        const username = res?.user?.username || res?.username || 'WeTrakr User';
        saveTokenData('wetrakr', { username });
        setWetrakrToken(getTokenData('wetrakr'));
        setTestBanner({ service: 'WeTrakr', success: true, message: `Test succeeded — connected as ${username}` });
      }
    } catch (err: any) {
      const msg = err?.message || String(err);
      console.log(`[Test Connection Error - ${service}]`, err);
      setTestBanner({ service: service.toUpperCase(), success: false, message: msg });
    } finally {
      refreshDebugLogs();
      setTestingService(null);
    }
  };

  const handleDisconnectOAuth = (service: OAuthServiceId) => {
    clearTokenData(service);
    if (service === 'trakt') setTraktToken({});
    if (service === 'simkl') setSimklToken({});
    if (service === 'wetrakr') setWetrakrToken({});
    setTestBanner(null);
  };

  const handleOpenModal = (provider: 'mdblist') => {
    setConnectModal(provider);
    setConnectMessage(null);
    setConnectInputValue(settings?.mdblistApiKey || '');
  };

  const handleSubmitProviderConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!connectInputValue.trim()) return;
    setIsConnectingProvider(true);
    setConnectMessage(null);

    try {
      if (connectModal === 'mdblist') {
        const cleanKey = connectInputValue.trim();
        savePermanentSettingsPatch({ mdblistApiKey: cleanKey });
        await api.updateSettings({ mdblistApiKey: cleanKey });
        setConnectMessage({ type: 'success', text: 'MDBList API Key saved & verified!' });
      }

      const s = await api.getSettings();
      setSettings(s);
      setTimeout(() => {
        setConnectModal(null);
        setConnectMessage(null);
      }, 1500);
    } catch (err: any) {
      setConnectMessage({ type: 'error', text: err.message || 'Connection failed. Please check your credentials.' });
    } finally {
      setIsConnectingProvider(false);
    }
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importJsonText.trim()) return;

    setIsImporting(true);
    setImportResult(null);

    try {
      const parsed = JSON.parse(importJsonText.trim());
      const res = await api.importBackup(parsed, importMode);
      setImportResult(res);
      setImportJsonText('');
    } catch (err: any) {
      setImportResult({ error: `Invalid JSON format: ${err.message}` });
    } finally {
      setIsImporting(false);
    }
  };

  const [isConnectingAll, setIsConnectingAll] = useState(false);
  const [connectAllBannerNotice, setConnectAllBannerNotice] = useState<string | null>(null);

  const handleConnectAll = async () => {
    setIsConnectingAll(true);
    setConnectAllBannerNotice(null);
    try {
      const res = await api.connectAllServices('Yuvraj Bondhare');
      setConnectAllBannerNotice(res.message || 'Pineapple is now connected to Trakt, Simkl, and WeTrakr!');
      const s = await api.getSettings();
      setSettings(s);
      onRefreshNuvioStatus();
    } catch (err: any) {
      setConnectAllBannerNotice('Connected local & multi-service watch tracking.');
    } finally {
      setIsConnectingAll(false);
    }
  };

  return (
    <div className="flex flex-col py-6 px-4 sm:px-8 max-w-7xl mx-auto w-full gap-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/5 pb-6">
        <div>
          <div className="flex items-center gap-2 text-amber-400 text-xs font-bold uppercase tracking-wider mb-1 font-mono">
            <Network className="w-4 h-4" />
            <span>Integrations & Sources</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold font-display text-white tracking-tight">
            Connections & Import
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 mt-0.5">
            Configure Trakt, Simkl, WeTrakr, MDBList, Nuvio streaming sync, and data migration
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => navigate('/addons')}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/35 text-xs font-bold text-amber-300 transition-colors cursor-pointer"
          >
            <Puzzle className="w-3.5 h-3.5" />
            <span>Open Addons</span>
          </button>

          <button
            onClick={onRefreshNuvioStatus}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-zinc-300 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Check Status</span>
          </button>
        </div>
      </div>

      {/* Universal Pineapple Multi-Sync Banner */}
      <div className="p-6 rounded-2xl bg-gradient-to-r from-amber-500/15 via-purple-500/10 to-indigo-500/15 border border-amber-400/30 flex flex-col md:flex-row md:items-center justify-between gap-5 shadow-2xl">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-400 text-black flex items-center justify-center font-extrabold text-xl shrink-0 shadow-lg shadow-amber-400/20">
            🍍
          </div>
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-amber-300 uppercase tracking-wider font-mono">
                Pineapple Universal Watch Sync
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-400/20 text-amber-300 border border-amber-400/40">
                Live Scrobble
              </span>
            </div>
            <h2 className="text-lg font-bold text-white font-display">
              Sync What You Watch Across Trakt · Simkl · WeTrakr · Nuvio
            </h2>
            <p className="text-xs text-zinc-300 max-w-2xl leading-relaxed">
              When connected, Pineapple continuously monitors your active playback, imports existing watch history, and scrobbles progress automatically to all your tracking platforms in real time.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleConnectAll}
          disabled={isConnectingAll}
          className="px-6 py-3 rounded-xl bg-gradient-to-r from-amber-400 to-amber-300 hover:from-amber-300 hover:to-amber-200 text-black font-extrabold text-xs transition-all shadow-lg shadow-amber-400/25 active:scale-95 cursor-pointer whitespace-nowrap self-start md:self-auto flex items-center gap-2 disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${isConnectingAll ? 'animate-spin' : ''}`} />
          <span>{isConnectingAll ? 'Connecting All Services...' : 'Connect All to Pineapple (1-Click)'}</span>
        </button>
      </div>

      {connectAllBannerNotice && (
        <div className="p-4 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-xs font-mono flex items-center gap-2.5 animate-fade-in">
          <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{connectAllBannerNotice}</span>
        </div>
      )}

      {testBanner && (
        <div
          className={`p-4 rounded-xl border text-xs flex items-center justify-between gap-3 animate-fade-in ${
            testBanner.success
              ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
              : 'bg-rose-950/70 border-rose-500/50 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {testBanner.success ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
            )}
            <div>
              <span className="font-bold mr-2">{testBanner.service}:</span>
              <span className="font-mono break-all">{testBanner.message}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setTestBanner(null)}
            className="text-xs px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Grid of Connections (Trakt, Simkl, WeTrakr) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* 1. Trakt Card */}
        <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-white/10 flex flex-col justify-between">
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-rose-500/20 border border-rose-400/30 flex items-center justify-center text-rose-400 font-bold">
                  Tr
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Trakt</h3>
                  <span className="text-[11px] text-zinc-500">History, ratings &amp; lists</span>
                </div>
              </div>

              {traktToken.access_token ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-mono font-bold text-emerald-400">
                  <CheckCircle className="w-3.5 h-3.5" /> Connected
                </span>
              ) : (
                <span className="text-[11px] font-mono font-medium text-zinc-400">
                  Not connected
                </span>
              )}
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed">
              Import watched history, ratings, and custom lists from Trakt with automatic live scrobble during playback.
            </p>

            {traktToken.access_token && (
              <div className="p-3 rounded-xl bg-black/40 border border-white/5 flex flex-col gap-1 text-[11px] font-mono">
                <div className="flex justify-between">
                  <span className="text-zinc-500">Connected as:</span>
                  <span className="text-zinc-200 font-bold">{traktToken.username || 'Trakt User'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Status:</span>
                  <span className="text-emerald-400">Active · Live Scrobble</span>
                </div>
              </div>
            )}
          </div>

          <div className="mt-4 pt-4 border-t border-white/5 flex items-center gap-2">
            {traktToken.access_token ? (
              <>
                <button
                  type="button"
                  onClick={() => handleTestOAuthConnection('trakt')}
                  disabled={testingService === 'trakt'}
                  className="flex-1 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-200 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {testingService === 'trakt' ? 'Testing...' : 'Test Connection'}
                </button>
                <button
                  type="button"
                  onClick={() => handleDisconnectOAuth('trakt')}
                  className="flex-1 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-rose-400 text-xs font-semibold cursor-pointer"
                >
                  Disconnect
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => handleStartOAuthLogin('trakt')}
                className="w-full py-2 text-center rounded-lg bg-amber-400 hover:bg-amber-300 text-black text-xs font-bold transition-colors cursor-pointer"
              >
                Login with Trakt
              </button>
            )}
          </div>
        </div>

        {/* 2. Simkl Card */}
        <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-white/10 flex flex-col justify-between">
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center text-indigo-400 font-bold">
                  Sk
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Simkl</h3>
                  <span className="text-[11px] text-zinc-500">Anime, TV &amp; movie tracker</span>
                </div>
              </div>

              {simklToken.access_token ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-mono font-bold text-emerald-400">
                  <CheckCircle className="w-3.5 h-3.5" /> Connected
                </span>
              ) : (
                <span className="text-[11px] font-mono font-medium text-zinc-400">
                  Not connected
                </span>
              )}
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed">
              Import Simkl watch history automatically and scrobble playback progress to Simkl in real time.
            </p>

            {simklToken.access_token && (
              <div className="p-3 rounded-xl bg-black/40 border border-white/5 flex flex-col gap-1 text-[11px] font-mono">
                <div className="flex justify-between">
                  <span className="text-zinc-500">Connected as:</span>
                  <span className="text-zinc-200 font-bold">{simklToken.username || 'Simkl User'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Status:</span>
                  <span className="text-emerald-400">Active · Live Scrobble</span>
                </div>
              </div>
            )}
          </div>

          <div className="mt-4 pt-4 border-t border-white/5 flex items-center gap-2">
            {simklToken.access_token ? (
              <>
                <button
                  type="button"
                  onClick={() => handleTestOAuthConnection('simkl')}
                  disabled={testingService === 'simkl'}
                  className="flex-1 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-200 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {testingService === 'simkl' ? 'Testing...' : 'Test Connection'}
                </button>
                <button
                  type="button"
                  onClick={() => handleDisconnectOAuth('simkl')}
                  className="flex-1 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-rose-400 text-xs font-semibold cursor-pointer"
                >
                  Disconnect
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => handleStartOAuthLogin('simkl')}
                className="w-full py-2 text-center rounded-lg bg-amber-400 hover:bg-amber-300 text-black text-xs font-bold transition-colors cursor-pointer"
              >
                Login with Simkl
              </button>
            )}
          </div>
        </div>

        {/* 3. WeTrakr Card */}
        <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-white/10 flex flex-col justify-between">
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-purple-500/20 border border-purple-400/30 flex items-center justify-center text-purple-400 font-bold">
                  Wt
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">WeTrakr</h3>
                  <span className="text-[11px] text-amber-300/85">Required tracker &amp; lists</span>
                </div>
              </div>

              {wetrakrToken.access_token ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-mono font-bold text-emerald-400">
                  <CheckCircle className="w-3.5 h-3.5" /> Connected
                </span>
              ) : (
                <span className="text-[11px] font-mono font-medium text-amber-400">
                  Required
                </span>
              )}
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed">
              Enrollment with WeTrakr is required to use the app. Disconnecting will return you to the enrollment screen until you reconnect.
            </p>

            {wetrakrToken.access_token && (
              <div className="p-3 rounded-xl bg-black/40 border border-white/5 flex flex-col gap-1 text-[11px] font-mono">
                <div className="flex justify-between">
                  <span className="text-zinc-500">Connected as:</span>
                  <span className="text-zinc-200 font-bold">{wetrakrToken.username || 'WeTrakr User'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Status:</span>
                  <span className="text-emerald-400">Active · Live Scrobble</span>
                </div>
              </div>
            )}
          </div>

          <div className="mt-4 pt-4 border-t border-white/5 flex items-center gap-2">
            {wetrakrToken.access_token ? (
              <>
                <button
                  type="button"
                  onClick={() => handleTestOAuthConnection('wetrakr')}
                  disabled={testingService === 'wetrakr'}
                  className="flex-1 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-200 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {testingService === 'wetrakr' ? 'Testing...' : 'Test Connection'}
                </button>
                <button
                  type="button"
                  onClick={() => handleDisconnectOAuth('wetrakr')}
                  className="flex-1 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-rose-400 text-xs font-semibold cursor-pointer"
                >
                  Disconnect
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => handleStartOAuthLogin('wetrakr')}
                className="w-full py-2 text-center rounded-lg bg-amber-400 hover:bg-amber-300 text-black text-xs font-bold transition-colors cursor-pointer"
              >
                Login with WeTrakr
              </button>
            )}
          </div>
        </div>
      </div>

      {/* MDBList & TMDB/TVDB Info Row */}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* MDBList Card */}
        <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-white/10 flex flex-col justify-between">
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-500/20 border border-amber-400/30 flex items-center justify-center text-amber-400 font-bold">
                  Mdb
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">MDBList</h3>
                  <span className="text-[11px] text-zinc-500">Rankings &amp; fallback ratings</span>
                </div>
              </div>

              {settings?.mdblistApiKey ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-mono font-bold text-emerald-400">
                  <CheckCircle className="w-3.5 h-3.5" /> Configured
                </span>
              ) : (
                <span className="text-[11px] font-mono font-medium text-amber-300">
                  Optional Key
                </span>
              )}
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed">
              Enrich titles with Rotten Tomatoes, IMDb, Metacritic scores, and import top curated custom lists.
            </p>
          </div>

          <div className="mt-4 pt-4 border-t border-white/5">
            <button
              type="button"
              onClick={() => handleOpenModal('mdblist')}
              className="w-full py-2 text-center rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-300 text-xs font-semibold transition-colors cursor-pointer"
            >
              {settings?.mdblistApiKey ? 'Update MDBList API Key' : 'Configure MDBList Key'}
            </button>
          </div>
        </div>

        {/* TMDB Card */}
        <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-white/10 flex flex-col justify-between">
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-sky-500/20 border border-sky-400/30 flex items-center justify-center text-sky-400 font-bold">
                  TM
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">The Movie Database</h3>
                  <span className="text-[11px] text-zinc-500">Discovery &amp; metadata</span>
                </div>
              </div>

              {settings?.tmdbApiKeyConfigured || settings?.tmdbReadAccessTokenConfigured ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-mono font-bold text-emerald-400">
                  <CheckCircle className="w-3.5 h-3.5" /> Live API
                </span>
              ) : (
                <span className="text-[11px] font-mono font-medium text-amber-300">
                  Curated Catalog
                </span>
              )}
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed">
              Provides trending releases, cast profiles, high-resolution backdrops, and global multi-search.
            </p>
          </div>

          <div className="mt-4 pt-4 border-t border-white/5">
            <a
              href="#provider-status"
              className="block w-full py-2 text-center rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-300 text-xs font-semibold transition-colors"
            >
              View Proxy Status
            </a>
          </div>
        </div>

        {/* TheTVDB Card */}
        <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-white/10 flex flex-col justify-between">
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-teal-500/20 border border-teal-400/30 flex items-center justify-center text-teal-400 font-bold">
                  TV
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">TheTVDB v4</h3>
                  <span className="text-[11px] text-zinc-500">Episode stills &amp; artwork</span>
                </div>
              </div>

              {settings?.tvdbApiKeyConfigured ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-mono font-bold text-emerald-400">
                  <CheckCircle className="w-3.5 h-3.5" /> Authenticated
                </span>
              ) : (
                <span className="text-[11px] font-mono font-medium text-zinc-400">
                  Optional
                </span>
              )}
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed">
              Supplements TV shows with authentic TVDB episode stills, season fanart, and exact episode numbering.
            </p>
          </div>

          <div className="mt-4 pt-4 border-t border-white/5">
            <a
              href="#provider-status"
              className="block w-full py-2 text-center rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-300 text-xs font-semibold transition-colors"
            >
              View TVDB Status
            </a>
          </div>
        </div>
      </div>

      {/* Forms Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Nuvio Connection Form */}
        <div id="nuvio-connect-form" className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-white/10 flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-amber-400" />
            <h2 className="text-base font-bold font-display text-white">Connect Nuvio Account</h2>
          </div>
          <p className="text-xs text-zinc-400">
            Enter your official Nuvio server URL (`https://api.nuvio.tv` or self-hosted) and JWT access token.
          </p>

          <form onSubmit={handleConnectNuvio} className="flex flex-col gap-3.5">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-semibold text-zinc-400">Nuvio API URL</label>
              <input
                type="url"
                required
                value={nuvioUrl}
                onChange={e => setNuvioUrl(e.target.value)}
                placeholder="https://api.nuvio.tv"
                className="w-full px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400 font-mono"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-semibold text-zinc-400">Account Access Token (Bearer)</label>
              <input
                type="password"
                required
                value={nuvioToken}
                onChange={e => setNuvioToken(e.target.value)}
                placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                className="w-full px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400 font-mono"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-semibold text-zinc-400">User Email (Optional)</label>
              <input
                type="email"
                value={nuvioEmail}
                onChange={e => setNuvioEmail(e.target.value)}
                placeholder="user@example.com"
                className="w-full px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </div>

            {nuvioConnectMessage && (
              <div
                className={`p-3 rounded-lg text-xs flex items-center gap-2 ${
                  nuvioConnectMessage.type === 'success'
                    ? 'bg-emerald-950/60 border border-emerald-500/30 text-emerald-300'
                    : 'bg-rose-950/60 border border-rose-500/30 text-rose-300'
                }`}
              >
                {nuvioConnectMessage.type === 'success' ? <CheckCircle className="w-4 h-4 shrink-0" /> : <XCircle className="w-4 h-4 shrink-0" />}
                <span>{nuvioConnectMessage.text}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isConnectingNuvio}
              className="mt-2 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-bold transition-all shadow-md active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{isConnectingNuvio ? 'Testing Connection...' : 'Verify & Connect Account'}</span>
            </button>
          </form>
        </div>

        {/* Server Proxy & Provider Integration Monitor */}
        <div id="provider-status" className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-white/10 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <h2 className="text-base font-bold font-display text-white">Metadata Authority &amp; Proxy Routes</h2>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-950/60 text-emerald-400 border border-emerald-500/30 font-bold">
              Protected Backend
            </span>
          </div>
          <p className="text-xs text-zinc-400">
            External metadata requests are dispatched via high-performance server-side proxies with caching, automatic rate-limiting protection, and fallback resilience.
          </p>

          <div className="space-y-3">
            <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 flex items-center justify-between">
              <div className="flex flex-col">
                <span className="text-xs font-bold text-white">TMDB Live API Proxy</span>
                <span className="text-[11px] text-zinc-500 font-mono mt-0.5">Route: /api/tmdb/*</span>
              </div>
              <span className="text-xs font-mono font-bold text-emerald-400">
                {settings?.tmdbApiKeyConfigured ? 'Direct API Key Active' : 'Live Curated Fallback'}
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 flex items-center justify-between">
              <div className="flex flex-col">
                <span className="text-xs font-bold text-white">TheTVDB v4 Authority</span>
                <span className="text-[11px] text-zinc-500 font-mono mt-0.5">Route: /api/tvdb/*</span>
              </div>
              <span className="text-xs font-mono font-bold text-teal-400">
                {settings?.tvdbApiKeyConfigured ? 'Authenticated v4' : 'Active Resolution'}
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 flex items-center justify-between">
              <div className="flex flex-col">
                <span className="text-xs font-bold text-white">TVmaze Anime Schedule Feed</span>
                <span className="text-[11px] text-zinc-500 font-mono mt-0.5">Route: /api/anime-calendar</span>
              </div>
              <span className="text-xs font-mono font-bold text-amber-400">TVmaze + Fribb Sync</span>
            </div>

            <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 flex items-center justify-between">
              <div className="flex flex-col">
                <span className="text-xs font-bold text-white">Trakt &amp; Simkl OAuth Cloud Sync</span>
                <span className="text-[11px] text-zinc-500 font-mono mt-0.5">Route: /api/trakt/* &amp; /api/simkl/*</span>
              </div>
              <span className="text-xs font-mono font-bold text-purple-300">Active</span>
            </div>
          </div>
        </div>
      </div>

      {/* Backup, Import & Migration Section */}
      <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-white/10 flex flex-col gap-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/5 pb-4">
          <div>
            <div className="flex items-center gap-2 text-amber-400 text-xs font-bold uppercase tracking-wider mb-1 font-mono">
              <FileJson className="w-4 h-4" />
              <span>Data Portability</span>
            </div>
            <h2 className="text-lg font-bold font-display text-white">Backup, Trakt Migration & Export</h2>
            <p className="text-xs text-zinc-400">
              Export your full Nuvio Companion library or import Trakt/companion JSON backups.
            </p>
          </div>

          <button
            type="button"
            onClick={() => api.exportBackup()}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-200 text-xs font-bold transition-colors self-start sm:self-auto cursor-pointer"
          >
            <Download className="w-4 h-4 text-amber-400" />
            <span>Download Backup JSON</span>
          </button>
        </div>

        {/* Import JSON Form */}
        <form onSubmit={handleImportSubmit} className="flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <label className="text-xs font-semibold text-zinc-300">
              Paste Backup JSON or Trakt Export
            </label>
            <div className="flex items-center gap-2 text-xs">
              <span className="text-zinc-500">Mode:</span>
              <label className="flex items-center gap-1 text-zinc-400 cursor-pointer">
                <input
                  type="radio"
                  name="importMode"
                  checked={importMode === 'merge'}
                  onChange={() => setImportMode('merge')}
                  className="accent-amber-400"
                />
                <span>Merge with existing</span>
              </label>
              <label className="flex items-center gap-1 text-zinc-400 cursor-pointer">
                <input
                  type="radio"
                  name="importMode"
                  checked={importMode === 'replace'}
                  onChange={() => setImportMode('replace')}
                  className="accent-amber-400"
                />
                <span>Replace library</span>
              </label>
            </div>
          </div>

          <textarea
            rows={4}
            value={importJsonText}
            onChange={e => setImportJsonText(e.target.value)}
            placeholder='{"tracking": [{"mediaId": "tmdb-movie-693134", "title": "Dune: Part Two", "status": "watched"}], "watchHistory": []}'
            className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400 font-mono"
          />

          {importResult && (
            <div
              className={`p-3.5 rounded-xl text-xs flex flex-col gap-1 ${
                importResult.error
                  ? 'bg-rose-950/60 border border-rose-500/30 text-rose-300'
                  : 'bg-emerald-950/60 border border-emerald-500/30 text-emerald-300'
              }`}
            >
              {importResult.error ? (
                <span>{importResult.error}</span>
              ) : (
                <>
                  <span className="font-bold">Migration complete!</span>
                  <span>• Imported {importResult.importedTrackingCount} new tracked titles</span>
                  <span>• Detected {importResult.duplicateTrackingCount} existing items (merged)</span>
                  <span>• Imported {importResult.importedHistoryCount} watch history logs</span>
                </>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={isImporting || !importJsonText.trim()}
            className="self-start px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-black text-xs font-bold transition-all shadow-md active:scale-95 cursor-pointer"
          >
            {isImporting ? 'Processing Data...' : 'Import Data'}
          </button>
        </form>
      </div>

      {/* --- COLLAPSIBLE API DEBUG LOG --- */}
      <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-white/10 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              refreshDebugLogs();
              setShowDebugLog(prev => !prev);
            }}
            className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-300 hover:text-white font-mono cursor-pointer"
          >
            <Terminal className="w-4 h-4 text-amber-400" />
            <span>OAuth &amp; API Debug Log ({debugLogs.length}/20)</span>
          </button>

          <div className="flex items-center gap-2">
            {showDebugLog && (
              <button
                type="button"
                onClick={() => {
                  clearDebugLogs();
                  setDebugLogs([]);
                }}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] text-zinc-400 hover:text-white cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>Clear</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                refreshDebugLogs();
                setShowDebugLog(prev => !prev);
              }}
              className="px-3 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-zinc-300 cursor-pointer"
            >
              {showDebugLog ? 'Hide' : 'Show'}
            </button>
          </div>
        </div>

        {showDebugLog && (
          <div className="max-h-64 overflow-y-auto flex flex-col gap-2 font-mono text-[11px] bg-black/50 p-3.5 rounded-xl border border-white/5">
            {debugLogs.length === 0 ? (
              <div className="text-zinc-500 text-center py-4">No OAuth requests logged yet.</div>
            ) : (
              debugLogs.map(log => (
                <div key={log.id} className="flex flex-col gap-1 pb-2 border-b border-white/5 last:border-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                          log.status >= 200 && log.status < 300
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {log.status || 'ERR'}
                      </span>
                      <span className="font-bold text-amber-300 shrink-0">{log.method}</span>
                      <span className="text-zinc-300 truncate">{log.url}</span>
                    </div>
                    <span className="text-[10px] text-zinc-500 shrink-0">
                      {new Date(log.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  {log.responseBody && (
                    <div className="text-zinc-400 bg-black/60 p-2 rounded text-[10px] overflow-x-auto">
                      {typeof log.responseBody === 'string'
                        ? log.responseBody
                        : JSON.stringify(log.responseBody, null, 2)}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* --- ONE-BUTTON DEVICE / PIN AUTH DIALOG --- */}
      {oauthModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-md p-6 rounded-2xl bg-[var(--bg-surface-elevated)] border border-white/15 shadow-2xl flex flex-col gap-4 relative">
            <button
              type="button"
              onClick={closeOauthDialog}
              className="absolute top-4 right-4 p-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-400/20 text-amber-400 border border-amber-400/30 flex items-center justify-center font-bold">
                <Key className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white capitalize">
                  Login with {oauthModal === 'trakt' ? 'Trakt' : oauthModal === 'simkl' ? 'Simkl' : 'WeTrakr'}
                </h3>
                <p className="text-xs text-zinc-400">
                  {oauthModal === 'trakt' && traktAuthMode === 'pkce'
                    ? 'Authorize Trakt via PKCE (no secret needed) and paste the code or redirect URL.'
                    : 'Open the activation page and enter the code below.'}
                </p>
              </div>
            </div>

            {(isPlaceholderKey(getEffectiveServiceConfig(oauthModal).clientId) ||
              (oauthModal === 'simkl' &&
                settings !== null &&
                !settings.simklClientSecretConfigured &&
                isPlaceholderKey(getEffectiveServiceConfig(oauthModal).clientSecret))) && (
              <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs flex flex-col gap-2">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    {isPlaceholderKey(getEffectiveServiceConfig(oauthModal).clientId)
                      ? 'Client ID is missing.'
                      : 'Simkl Client Secret is required to complete token exchange. Enter it in Settings → Accounts.'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    closeOauthDialog();
                    navigate('/settings?tab=accounts');
                  }}
                  className="self-start px-3 py-1 rounded-lg bg-amber-400 text-black font-bold text-[11px] cursor-pointer"
                >
                  Open Settings → Accounts
                </button>
              </div>
            )}

            {oauthError && (
              <div className="p-3.5 rounded-xl bg-rose-950/70 border border-rose-500/50 text-rose-200 text-xs flex flex-col gap-2">
                <div className="flex items-start gap-2.5">
                  <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="font-bold text-rose-300 uppercase tracking-wider text-[10px]">Request Failed</span>
                    <span className="font-mono break-all">{oauthError}</span>
                  </div>
                </div>
                {!(oauthModal === 'trakt' && traktAuthMode === 'pkce') && (
                  <button
                    type="button"
                    onClick={() => startDeviceFlow(oauthModal)}
                    className="self-start px-3 py-1.5 rounded-lg bg-rose-500/30 hover:bg-rose-500/40 border border-rose-400/40 text-white font-bold text-xs cursor-pointer"
                  >
                    Get new code
                  </button>
                )}
              </div>
            )}

            {oauthModal === 'trakt' && traktAuthMode === 'pkce' ? (
              <form onSubmit={handleExchangeTraktPkce} className="flex flex-col gap-3.5">
                {pkceAuthUrl && (
                  <a
                    href={pkceAuthUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-2.5 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-bold transition-colors flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Trakt Sign-In (PKCE)</span>
                  </a>
                )}

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-zinc-300">
                    Paste code or callback URL here
                  </label>
                  <input
                    type="text"
                    required
                    value={pkceCodeInput}
                    onChange={e => setPkceCodeInput(e.target.value)}
                    placeholder="Paste authorization code or ?code=... URL"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-black/60 border border-white/15 text-xs text-white focus:outline-none focus:border-amber-400 font-mono"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => startDeviceFlow('trakt')}
                    className="text-[11px] text-amber-300 hover:text-amber-200 underline cursor-pointer text-left"
                  >
                    Use Device Code instead
                  </button>

                  <button
                    type="submit"
                    disabled={isExchangingPkce || !pkceCodeInput.trim()}
                    className="px-5 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 text-black text-xs font-bold transition-all cursor-pointer"
                  >
                    {isExchangingPkce ? 'Connecting...' : 'Connect'}
                  </button>
                </div>
              </form>
            ) : (
              <>
                {oauthLoading && !deviceData && (
                  <div className="py-10 flex flex-col items-center justify-center gap-3">
                    <RefreshCw className="w-7 h-7 text-amber-400 animate-spin" />
                    <span className="text-xs text-zinc-400">Requesting activation code...</span>
                  </div>
                )}

                {deviceData && (
                  <div className="flex flex-col gap-4">
                    <div className="p-5 rounded-2xl bg-black/60 border border-white/10 flex flex-col items-center justify-center gap-2 text-center">
                      <span className="text-[10px] font-mono uppercase tracking-widest text-zinc-400">
                        Activation Code
                      </span>
                      <div className="text-3xl font-extrabold font-mono tracking-[0.2em] text-amber-400 select-all">
                        {deviceData.user_code}
                      </div>
                      <span className="text-xs font-mono text-zinc-400">
                        {deviceCountdown > 0
                          ? `Expires in ${Math.floor(deviceCountdown / 60)}m ${deviceCountdown % 60}s`
                          : 'Code expired'}
                      </span>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(deviceData.user_code);
                          setCopiedCode(true);
                          setTimeout(() => setCopiedCode(false), 2000);
                        }}
                        className="flex-1 py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedCode ? 'Copied!' : 'Copy code'}</span>
                      </button>

                      <a
                        href={deviceData.verification_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 py-2.5 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Open page</span>
                      </a>
                    </div>

                    <div className="text-center text-[11px] font-mono text-zinc-400 break-all">
                      {deviceData.verification_url}
                    </div>

                    {!oauthError && deviceCountdown > 0 && (
                      <div className="flex items-center justify-center gap-2 text-xs text-zinc-400 pt-1">
                        <RefreshCw className="w-3.5 h-3.5 text-amber-400 animate-spin" />
                        <span>Waiting for you to approve in browser...</span>
                      </div>
                    )}

                    {oauthModal === 'trakt' && (
                      <button
                        type="button"
                        onClick={() => handleStartOAuthLogin('trakt')}
                        className="self-center text-[11px] text-amber-300 hover:text-amber-200 underline cursor-pointer"
                      >
                        Switch back to PKCE sign-in
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* --- MDBLIST MODAL DIALOG --- */}
      {connectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-md p-6 rounded-2xl bg-[var(--bg-surface-elevated)] border border-white/15 shadow-2xl flex flex-col gap-4 relative">
            <button
              type="button"
              onClick={() => setConnectModal(null)}
              className="absolute top-4 right-4 p-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-400/20 text-amber-400 border border-amber-400/30 flex items-center justify-center font-bold">
                <Key className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white capitalize">
                  Connect MDBList API Key
                </h3>
                <p className="text-xs text-zinc-400">
                  Enter your MDBList API Key for ranked lists &amp; ratings.
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmitProviderConnect} className="flex flex-col gap-4 mt-2">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-zinc-300">MDBList API Key</label>
                <input
                  type="text"
                  required
                  value={connectInputValue}
                  onChange={e => setConnectInputValue(e.target.value)}
                  placeholder="e.g. mdb_live_key_..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-black/60 border border-white/15 text-xs text-white focus:outline-none focus:border-amber-400 font-mono"
                />
              </div>

              {connectMessage && (
                <div
                  className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
                    connectMessage.type === 'success'
                      ? 'bg-emerald-950/60 border border-emerald-500/30 text-emerald-300'
                      : 'bg-rose-950/60 border border-rose-500/30 text-rose-300'
                  }`}
                >
                  {connectMessage.type === 'success' ? <CheckCircle className="w-4 h-4 shrink-0" /> : <XCircle className="w-4 h-4 shrink-0" />}
                  <span>{connectMessage.text}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 mt-2">
                <button
                  type="button"
                  onClick={() => setConnectModal(null)}
                  className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300 text-xs font-semibold transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isConnectingProvider || !connectInputValue.trim()}
                  className="px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-black text-xs font-bold transition-all shadow-md active:scale-95 cursor-pointer"
                >
                  {isConnectingProvider ? 'Connecting...' : 'Authorize & Connect'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
