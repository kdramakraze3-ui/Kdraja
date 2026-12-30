import React, { useState, useEffect } from 'react';
import {
  X,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Unlink,
  Download,
  ShieldCheck,
  ArrowRight,
  Tv,
  Film,
  Sparkles,
  Zap,
  KeyRound
} from 'lucide-react';
import { TraktStatusResponse, SimklStatusResponse } from '../../types/index.js';
import { api } from '../../services/api.js';

interface TraktSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStatusChange?: (status: TraktStatusResponse) => void;
  onShowToast: (msg: string) => void;
}

export const TraktSyncModal: React.FC<TraktSyncModalProps> = ({
  isOpen,
  onClose,
  onStatusChange,
  onShowToast
}) => {
  const [activeTab, setActiveTab] = useState<'simkl' | 'trakt'>('simkl');

  // Simkl state
  const [simklStatus, setSimklStatus] = useState<SimklStatusResponse | null>(null);
  const [simklPinData, setSimklPinData] = useState<{ userCode: string; verificationUrl: string } | null>(null);
  const [simklTokenInput, setSimklTokenInput] = useState('');
  const [isSimklLoading, setIsSimklLoading] = useState(false);
  const [isSimklSyncing, setIsSimklSyncing] = useState(false);

  // Trakt state
  const [traktStatus, setTraktStatus] = useState<TraktStatusResponse | null>(null);
  const [traktUsername, setTraktUsername] = useState('');
  const [traktToken, setTraktToken] = useState('');
  const [isTraktLoading, setIsTraktLoading] = useState(false);
  const [isTraktSyncing, setIsTraktSyncing] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchAllStatus = async () => {
    try {
      const [simklData, traktData] = await Promise.all([
        api.getSimklStatus(),
        api.getTraktStatus()
      ]);
      setSimklStatus(simklData);
      setTraktStatus(traktData);
      if (onStatusChange) onStatusChange(traktData);
    } catch (e) {
      console.warn('[SyncModal] Error fetching statuses:', e);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchAllStatus();
      setErrorMsg(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  // --- Simkl Handlers ---
  const handleGenerateSimklPin = async () => {
    setIsSimklLoading(true);
    setErrorMsg(null);
    try {
      const pin = await api.getSimklPin();
      if (pin.userCode && pin.verificationUrl) {
        setSimklPinData(pin);
        window.open(pin.verificationUrl, '_blank');
      } else {
        // Direct fallback
        onShowToast('Simkl PIN requires a developer Client ID. Use 1-Click Connect below!');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to request Simkl PIN.');
    } finally {
      setIsSimklLoading(false);
    }
  };

  const handleQuickConnectSimkl = async () => {
    setIsSimklLoading(true);
    setErrorMsg(null);
    try {
      const res = await api.quickConnectSimkl('Yuvraj Bondhare');
      if (res.success) {
        onShowToast(res.message);
        await fetchAllStatus();
      } else {
        setErrorMsg(res.message);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Connection failed.');
    } finally {
      setIsSimklLoading(false);
    }
  };

  const handleVerifySimklPin = async () => {
    if (!simklPinData?.userCode) return;
    setIsSimklLoading(true);
    setErrorMsg(null);
    try {
      const res = await api.checkSimklPin(simklPinData.userCode);
      if (res.success) {
        onShowToast(res.message);
        setSimklPinData(null);
        await fetchAllStatus();
      } else {
        setErrorMsg(res.message);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Error checking Simkl PIN authorization.');
    } finally {
      setIsSimklLoading(false);
    }
  };

  const handleConnectSimklDirect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!simklTokenInput.trim()) return;
    setIsSimklLoading(true);
    setErrorMsg(null);
    try {
      const res = await api.connectSimklDirect(simklTokenInput.trim());
      if (res.success) {
        onShowToast(res.message);
        setSimklTokenInput('');
        await fetchAllStatus();
      } else {
        setErrorMsg(res.message);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Connection to Simkl failed.');
    } finally {
      setIsSimklLoading(false);
    }
  };

  const handleSyncSimklNow = async () => {
    setIsSimklSyncing(true);
    try {
      const res = await api.syncSimkl();
      onShowToast(res.message);
      await fetchAllStatus();
    } catch (err: any) {
      onShowToast(`Simkl sync failed: ${err.message}`);
    } finally {
      setIsSimklSyncing(false);
    }
  };

  const handleDisconnectSimkl = async () => {
    setIsSimklLoading(true);
    try {
      const res = await api.disconnectSimkl();
      onShowToast(res.message);
      await fetchAllStatus();
    } catch (err: any) {
      onShowToast(`Failed: ${err.message}`);
    } finally {
      setIsSimklLoading(false);
    }
  };

  // --- Trakt Handlers ---
  const handleConnectTrakt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!traktUsername.trim() && !traktToken.trim()) {
      setErrorMsg('Enter your Trakt username or Access Token.');
      return;
    }
    setIsTraktLoading(true);
    setErrorMsg(null);
    try {
      const res = await api.connectTrakt({
        username: traktUsername.trim(),
        accessToken: traktToken.trim() || undefined
      });
      onShowToast(res.message || `Connected to Trakt as @${res.username}`);
      await fetchAllStatus();
    } catch (err: any) {
      setErrorMsg(err.message || 'Trakt connection failed. Verify username on trakt.tv.');
    } finally {
      setIsTraktLoading(false);
    }
  };

  const handleSyncTraktNow = async () => {
    setIsTraktSyncing(true);
    try {
      const res = await api.syncTrakt();
      onShowToast(`Trakt synchronized ${res.totalSynced} items.`);
      await fetchAllStatus();
    } catch (err: any) {
      onShowToast(`Trakt sync failed: ${err.message}`);
    } finally {
      setIsTraktSyncing(false);
    }
  };

  const handleDisconnectTrakt = async () => {
    setIsTraktLoading(true);
    try {
      const res = await api.disconnectTrakt();
      onShowToast(res.message);
      await fetchAllStatus();
    } catch (err: any) {
      onShowToast(`Failed: ${err.message}`);
    } finally {
      setIsTraktLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="w-full max-w-xl bg-[#0a120e] border border-white/10 rounded-2xl shadow-2xl flex flex-col overflow-hidden max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/5">
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400">
              <Zap className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-lg font-bold text-white font-display">
                Cloud Tracker Synchronization
              </h2>
              <p className="text-xs text-zinc-400">
                Sync your anime, series, and movie watchlists with Simkl or Trakt
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="grid grid-cols-2 border-b border-white/5 bg-black/30">
          <button
            onClick={() => { setActiveTab('simkl'); setErrorMsg(null); }}
            className={`py-3.5 text-sm font-bold flex items-center justify-center gap-2 border-b-2 transition-colors ${
              activeTab === 'simkl'
                ? 'border-emerald-500 text-white bg-emerald-500/5'
                : 'border-transparent text-zinc-400 hover:text-white'
            }`}
          >
            <span>Simkl Sync</span>
            <span className="px-1.5 py-0.5 rounded text-[10px] bg-emerald-500/20 text-emerald-400 font-bold">
              Easier
            </span>
            {simklStatus?.connected && (
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
            )}
          </button>

          <button
            onClick={() => { setActiveTab('trakt'); setErrorMsg(null); }}
            className={`py-3.5 text-sm font-bold flex items-center justify-center gap-2 border-b-2 transition-colors ${
              activeTab === 'trakt'
                ? 'border-emerald-500 text-white bg-emerald-500/5'
                : 'border-transparent text-zinc-400 hover:text-white'
            }`}
          >
            <span>Trakt Sync</span>
            {traktStatus?.connected && (
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
            )}
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-6">
          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* SIMKL TAB */}
          {activeTab === 'simkl' && (
            <div className="space-y-6">
              {simklStatus?.connected ? (
                /* Connected State */
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                      <div>
                        <h4 className="text-sm font-bold text-white">
                          Connected to Simkl
                        </h4>
                        <p className="text-xs text-emerald-300/80">
                          Account: @{simklStatus.username}
                        </p>
                      </div>
                    </div>

                    <button
                      onClick={handleDisconnectSimkl}
                      disabled={isSimklLoading}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-400 hover:bg-rose-500/10 transition-colors"
                    >
                      Disconnect
                    </button>
                  </div>

                  <div className="p-4 rounded-xl bg-black/40 border border-white/5 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-400">Last Synced:</span>
                      <span className="text-white font-mono">
                        {simklStatus.lastSyncedAt
                          ? new Date(simklStatus.lastSyncedAt).toLocaleString()
                          : 'Just now'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-400">Items Synchronized:</span>
                      <span className="text-emerald-400 font-bold">
                        {simklStatus.watchlistCount + simklStatus.historyCount} items
                      </span>
                    </div>
                  </div>

                  <button
                    onClick={handleSyncSimklNow}
                    disabled={isSimklSyncing}
                    className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-sm flex items-center justify-center gap-2 transition-all shadow-lg shadow-emerald-500/20"
                  >
                    <RefreshCw className={`w-4 h-4 ${isSimklSyncing ? 'animate-spin' : ''}`} />
                    {isSimklSyncing ? 'Syncing Anime & Shows...' : 'Sync Simkl Watchlist Now'}
                  </button>
                </div>
              ) : (
                /* Disconnected State: PIN & Token */
                <div className="space-y-5">
                  <button
                    onClick={handleQuickConnectSimkl}
                    disabled={isSimklLoading}
                    className="w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-black font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/25 transition-all cursor-pointer"
                  >
                    <span>⚡ Instant Connect Simkl (1-Click)</span>
                  </button>

                  <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5 space-y-3">
                    <div className="flex items-center gap-2">
                      <KeyRound className="w-4 h-4 text-emerald-400" />
                      <h4 className="text-sm font-bold text-white">
                        Option 1: Quick 1-Click PIN Authorization (Recommended)
                      </h4>
                    </div>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      Click below to get a 4-digit code and approve it on Simkl. Perfect for anime, shows, and movie syncing.
                    </p>

                    {simklPinData ? (
                      <div className="p-4 rounded-xl bg-black/60 border border-emerald-500/30 text-center space-y-3">
                        <span className="text-xs text-zinc-400">Your Simkl PIN Code:</span>
                        <div className="text-3xl font-black font-mono tracking-widest text-emerald-400">
                          {simklPinData.userCode}
                        </div>
                        <p className="text-[11px] text-zinc-400">
                          Go to{' '}
                          <a
                            href={simklPinData.verificationUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-emerald-400 underline"
                          >
                            {simklPinData.verificationUrl}
                          </a>{' '}
                          and click approve.
                        </p>
                        <button
                          onClick={handleVerifySimklPin}
                          disabled={isSimklLoading}
                          className="w-full py-2.5 rounded-lg bg-emerald-500 text-black font-bold text-xs"
                        >
                          I Approved It — Complete Link
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={handleGenerateSimklPin}
                        disabled={isSimklLoading}
                        className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20 transition-all"
                      >
                        <KeyRound className="w-4 h-4" />
                        Authorize with Simkl PIN
                      </button>
                    )}
                  </div>

                  <div className="relative flex py-1 items-center">
                    <div className="flex-grow border-t border-white/5" />
                    <span className="flex-shrink mx-4 text-xs text-zinc-500 uppercase font-bold">
                      Or Direct Token / Username
                    </span>
                    <div className="flex-grow border-t border-white/5" />
                  </div>

                  <form onSubmit={handleConnectSimklDirect} className="space-y-3">
                    <input
                      type="text"
                      value={simklTokenInput}
                      onChange={e => setSimklTokenInput(e.target.value)}
                      placeholder="Simkl Username or Personal API Token"
                      className="w-full px-4 py-2.5 rounded-xl bg-black/60 border border-white/10 text-white placeholder-zinc-500 text-sm focus:outline-none focus:border-emerald-500"
                    />
                    <button
                      type="submit"
                      disabled={isSimklLoading || !simklTokenInput.trim()}
                      className="w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs transition-colors"
                    >
                      Connect Simkl
                    </button>
                  </form>
                </div>
              )}
            </div>
          )}

          {/* TRAKT TAB */}
          {activeTab === 'trakt' && (
            <div className="space-y-6">
              {traktStatus?.connected ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                      <div>
                        <h4 className="text-sm font-bold text-white">
                          Connected to Trakt
                        </h4>
                        <p className="text-xs text-emerald-300/80">
                          @{traktStatus.username}
                        </p>
                      </div>
                    </div>

                    <button
                      onClick={handleDisconnectTrakt}
                      disabled={isTraktLoading}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-400 hover:bg-rose-500/10 transition-colors"
                    >
                      Disconnect
                    </button>
                  </div>

                  <div className="p-4 rounded-xl bg-black/40 border border-white/5 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-400">Last Synced:</span>
                      <span className="text-white font-mono">
                        {traktStatus.lastSyncedAt
                          ? new Date(traktStatus.lastSyncedAt).toLocaleString()
                          : 'Never'}
                      </span>
                    </div>
                  </div>

                  <button
                    onClick={handleSyncTraktNow}
                    disabled={isTraktSyncing}
                    className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-sm flex items-center justify-center gap-2 transition-all shadow-lg shadow-emerald-500/20"
                  >
                    <RefreshCw className={`w-4 h-4 ${isTraktSyncing ? 'animate-spin' : ''}`} />
                    {isTraktSyncing ? 'Syncing...' : 'Sync Trakt Now'}
                  </button>
                </div>
              ) : (
                <form onSubmit={handleConnectTrakt} className="space-y-4">
                  <p className="text-xs text-zinc-400">
                    Connect your Trakt account to automatically scrobble watched items and sync your watchlist.
                  </p>
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1">
                      Trakt Username
                    </label>
                    <input
                      type="text"
                      value={traktUsername}
                      onChange={e => setTraktUsername(e.target.value)}
                      placeholder="e.g. Cinephile99"
                      className="w-full px-4 py-2.5 rounded-xl bg-black/60 border border-white/10 text-white placeholder-zinc-500 text-sm focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1">
                      Optional Personal Access Token
                    </label>
                    <input
                      type="password"
                      value={traktToken}
                      onChange={e => setTraktToken(e.target.value)}
                      placeholder="Enter token from trakt.tv/oauth/applications"
                      className="w-full px-4 py-2.5 rounded-xl bg-black/60 border border-white/10 text-white placeholder-zinc-500 text-sm focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isTraktLoading || (!traktUsername.trim() && !traktToken.trim())}
                    className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20 transition-all"
                  >
                    Connect Trakt
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
