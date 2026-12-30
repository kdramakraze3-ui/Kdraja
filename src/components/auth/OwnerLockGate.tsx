import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Lock,
  KeyRound,
  Eye,
  EyeOff,
  AlertCircle,
  Sparkles,
  CheckCircle2,
  Server,
  ChevronDown,
  ChevronUp,
  WifiOff,
  RefreshCw
} from 'lucide-react';
import { api } from '../../services/api.js';
import {
  getBackendConnectivity,
  setCustomRemoteServerUrl,
  switchToEmbeddedBackendMode,
  testBackendConnection
} from '../../services/embeddedLocalServer.js';
import { OwnerAuthStatus } from '../../types/index.js';

interface OwnerLockGateProps {
  status: OwnerAuthStatus;
  onAuthenticated: (ownerId: string) => void;
  onRefreshStatus?: () => void;
}

export const OwnerLockGate: React.FC<OwnerLockGateProps> = ({
  status,
  onAuthenticated,
  onRefreshStatus
}) => {
  const isSetup = status.setupRequired;
  const isOffline = Boolean(status.offline);

  // Form State
  const [ownerId, setOwnerId] = useState(status.ownerId || 'owner');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isResetMode, setIsResetMode] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(
    isOffline ? status.error || 'Dedicated backend server is unreachable.' : null
  );
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Dedicated Self-Hosted Backend Server Configuration State
  const initialConn = getBackendConnectivity();
  const [showServerConfig, setShowServerConfig] = useState(isOffline);
  const [serverUrlInput, setServerUrlInput] = useState(
    initialConn.configuredCustomUrl || initialConn.buildDefaultUrl || ''
  );
  const [isTestingServer, setIsTestingServer] = useState(false);
  const [serverNotice, setServerNotice] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (status.offline) {
      setShowServerConfig(true);
      setErrorMessage(status.error || 'Dedicated backend server is unreachable.');
    }
  }, [status.offline, status.error]);

  const handleTestServer = async () => {
    setIsTestingServer(true);
    setServerNotice(null);
    const trimmed = serverUrlInput.trim();
    const res = await testBackendConnection(trimmed ? trimmed : undefined);
    setIsTestingServer(false);
    if (res.ok) {
      setServerNotice({ ok: true, text: `Connected to ${res.url} (${res.latencyMs}ms)` });
    } else {
      setServerNotice({ ok: false, text: res.error || 'Unable to reach server.' });
    }
  };

  const handleSaveAndReconnect = async () => {
    const trimmed = serverUrlInput.trim();
    if (trimmed) {
      const normalized = setCustomRemoteServerUrl(trimmed);
      if (!normalized) {
        setServerNotice({ ok: false, text: 'Enter a valid http:// or https:// server URL.' });
        return;
      }
      setServerUrlInput(normalized);
    } else {
      setCustomRemoteServerUrl('');
      switchToEmbeddedBackendMode(false);
    }
    setServerNotice(null);
    setErrorMessage(null);
    setIsTestingServer(true);
    const check = await testBackendConnection();
    setIsTestingServer(false);
    if (check.ok) {
      setServerNotice({ ok: true, text: `Connected (${check.latencyMs}ms). Checking vault...` });
    } else {
      setServerNotice({ ok: false, text: check.error || 'Server saved, but health check failed.' });
    }
    onRefreshStatus?.();
  };

  const handleResetServerToDefault = () => {
    setCustomRemoteServerUrl('');
    switchToEmbeddedBackendMode(false);
    const nextConn = getBackendConnectivity();
    setServerUrlInput(nextConn.buildDefaultUrl || '');
    setServerNotice(null);
    setErrorMessage(null);
    onRefreshStatus?.();
  };

  const handleUseEmbeddedLocalServer = () => {
    setCustomRemoteServerUrl('');
    switchToEmbeddedBackendMode(true);
    setServerNotice({ ok: true, text: 'Switched to embedded local server.' });
    setErrorMessage(null);
    onRefreshStatus?.();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const trimmedId = ownerId.trim();
    if (!trimmedId) {
      setErrorMessage('Please enter an Owner ID.');
      return;
    }

    if (!password) {
      setErrorMessage('Please enter a password.');
      return;
    }

    if (isSetup || isResetMode) {
      if (password.length < 8) {
        setErrorMessage('Password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMessage('Passwords do not match. Please verify.');
        return;
      }
    }

    setIsLoading(true);

    try {
      if (isSetup) {
        const res = await api.setupOwner(trimmedId, password);
        if (res.ok) {
          setSuccessMessage('Owner vault claimed and secured successfully.');
          setTimeout(() => {
            onAuthenticated(res.ownerId || trimmedId);
          }, 450);
        } else {
          setErrorMessage(res.error || 'Failed to claim owner vault.');
          if (res.status === 409 && onRefreshStatus) {
            onRefreshStatus();
          }
        }
      } else if (isResetMode) {
        const res = await api.resetOwnerPassword(trimmedId, password);
        if (res.ok) {
          setSuccessMessage('Definitive password saved! Unlocking vault...');
          if (res.token) {
            setTimeout(() => {
              onAuthenticated(res.ownerId || trimmedId);
            }, 350);
          } else {
            const loginRes = await api.loginOwner(trimmedId, password);
            if (loginRes.ok) {
              setTimeout(() => {
                onAuthenticated(loginRes.ownerId || trimmedId);
              }, 350);
            } else {
              setIsResetMode(false);
              setSuccessMessage('Password reset complete. Please log in with your new password.');
            }
          }
        } else {
          setErrorMessage(res.error || 'Failed to reset password.');
        }
      } else {
        const res = await api.loginOwner(trimmedId, password);
        if (res.ok) {
          setSuccessMessage('Access granted. Unlocking vault...');
          setTimeout(() => {
            onAuthenticated(trimmedId);
          }, 350);
        } else {
          setErrorMessage(res.error || 'Invalid Owner ID or password.');
        }
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Authentication error. Please check server connectivity.');
    } finally {
      setIsLoading(false);
    }
  };

  const activeConn = getBackendConnectivity();

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4 pt-safe pb-safe bg-[#050507]/95 backdrop-blur-2xl animate-fade-in select-none">
      {/* Background ambient lighting */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-amber-500/10 rounded-full blur-[120px] pointer-events-none" />
      <div className="absolute bottom-1/4 left-1/2 -translate-x-1/2 translate-y-1/2 w-80 h-80 bg-emerald-500/5 rounded-full blur-[100px] pointer-events-none" />

      <div className="w-full max-w-md my-auto bg-[#0a0b10] border border-white/10 rounded-3xl p-6 sm:p-8 shadow-2xl relative z-10 flex flex-col gap-5">
        {/* Header Badge & Title */}
        <div className="flex flex-col items-center text-center gap-3">
          <div className="relative">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-400/20 to-amber-600/10 border border-amber-400/30 flex items-center justify-center text-amber-400 shadow-inner">
              {isOffline ? <WifiOff className="w-8 h-8 text-rose-400" /> : isSetup ? <Sparkles className="w-8 h-8" /> : <Lock className="w-8 h-8" />}
            </div>
            <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-[#0a0b10] border border-amber-400/40 flex items-center justify-center">
              <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
            </div>
          </div>

          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white font-display">
              {isSetup ? 'Personal Vault Setup' : isResetMode ? 'Reset Master Password' : 'Owner Access Required'}
            </h1>
            <p className="text-xs sm:text-sm text-stone-400 max-w-sm leading-relaxed">
              {isSetup
                ? 'Create your Owner ID & Master Password to permanently lock this application and protect your private API keys.'
                : isResetMode
                ? 'Enter your Owner ID and a new master password (at least 8 characters) to reset access to your vault.'
                : 'This application is restricted to the owner. Enter your credentials to unlock your private vault.'}
            </p>
          </div>
        </div>

        {/* Feedback message */}
        {errorMessage && (
          <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/25 flex items-start gap-2.5 text-rose-300 text-xs animate-shake">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="leading-snug flex-1">{errorMessage}</span>
            {isOffline && (
              <button
                type="button"
                onClick={() => onRefreshStatus?.()}
                className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 font-semibold cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Retry</span>
              </button>
            )}
          </div>
        )}

        {successMessage && (
          <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center gap-2.5 text-emerald-300 text-xs">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
            <span>{successMessage}</span>
          </div>
        )}

        {/* Credentials Form */}
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-stone-300 flex items-center gap-1.5">
              <span>Owner ID</span>
              {isSetup && <span className="text-[10px] text-amber-400/80 font-normal">(e.g. username)</span>}
            </label>
            <div className="relative">
              <input
                type="text"
                value={ownerId}
                onChange={e => setOwnerId(e.target.value)}
                placeholder="owner"
                autoComplete="username"
                disabled={isLoading}
                required
                className="w-full px-4 py-3 rounded-xl bg-white/[0.04] border border-white/10 text-sm text-white placeholder-stone-600 focus:outline-none focus:border-amber-400/80 focus:ring-1 focus:ring-amber-400/50 transition-all font-mono"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-stone-300 flex items-center justify-between">
              <span>{isSetup ? 'Create Master Password' : 'Password'}</span>
              <button
                type="button"
                onClick={() => setShowPassword(p => !p)}
                className="text-[11px] text-stone-400 hover:text-white flex items-center gap-1 transition-colors cursor-pointer"
                tabIndex={-1}
              >
                {showPassword ? (
                  <>
                    <EyeOff className="w-3 h-3" />
                    <span>Hide</span>
                  </>
                ) : (
                  <>
                    <Eye className="w-3 h-3" />
                    <span>Show</span>
                  </>
                )}
              </button>
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder={isSetup ? 'At least 8 characters' : 'Enter password'}
                autoComplete={isSetup ? 'new-password' : 'current-password'}
                disabled={isLoading}
                required
                className="w-full px-4 py-3 rounded-xl bg-white/[0.04] border border-white/10 text-sm text-white placeholder-stone-600 focus:outline-none focus:border-amber-400/80 focus:ring-1 focus:ring-amber-400/50 transition-all font-mono pr-10"
              />
              <KeyRound className="w-4 h-4 text-stone-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          {(isSetup || isResetMode) && (
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-stone-300">
                Confirm Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  placeholder="Re-type password"
                  autoComplete="new-password"
                  disabled={isLoading}
                  required
                  className="w-full px-4 py-3 rounded-xl bg-white/[0.04] border border-white/10 text-sm text-white placeholder-stone-600 focus:outline-none focus:border-amber-400/80 focus:ring-1 focus:ring-amber-400/50 transition-all font-mono"
                />
              </div>
            </div>
          )}

          <div className="pt-2 flex flex-col gap-2.5">
            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-stone-950 font-bold text-sm tracking-wide shadow-lg shadow-amber-400/20 transition-all duration-200 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              {isLoading ? (
                <>
                  <div className="w-4 h-4 rounded-full border-2 border-stone-950/20 border-t-stone-950 animate-spin" />
                  <span>{isSetup ? 'Securing Vault...' : isResetMode ? 'Resetting Vault...' : 'Verifying...'}</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>{isSetup ? 'Lock App & Save Credentials' : isResetMode ? 'Set New Master Password' : 'Unlock Application'}</span>
                </>
              )}
            </button>

            {!isSetup && (
              <div className="flex items-center justify-between text-xs px-1">
                <button
                  type="button"
                  onClick={() => {
                    setIsResetMode(prev => !prev);
                    setErrorMessage(null);
                    setSuccessMessage(null);
                  }}
                  className="text-amber-400 hover:text-amber-300 transition-colors cursor-pointer font-medium"
                >
                  {isResetMode ? '← Back to Sign In' : 'Forgot Password / Reset Vault?'}
                </button>
              </div>
            )}
          </div>
        </form>

        {/* Compact Expandable Dedicated Backend Server Configuration */}
        <div className="rounded-2xl bg-white/[0.03] border border-white/10 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowServerConfig(p => !p)}
            className="w-full px-3.5 py-2.5 flex items-center justify-between text-left text-xs text-stone-300 hover:bg-white/[0.03] transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2 font-semibold">
              <Server className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>Dedicated Backend Server</span>
              <span
                className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                  isOffline
                    ? 'bg-rose-500/20 text-rose-300'
                    : activeConn.mode === 'dedicated-remote' || activeConn.mode === 'embedded-node' || activeConn.mode === 'embedded-local'
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-white/10 text-stone-400'
                }`}
              >
                {isOffline
                  ? 'OFFLINE'
                  : activeConn.mode === 'dedicated-remote'
                  ? 'REMOTE'
                  : activeConn.mode === 'embedded-node'
                  ? 'EMBEDDED NODE'
                  : activeConn.mode === 'embedded-local'
                  ? 'EMBEDDED LOCAL'
                  : 'DEFAULT'}
              </span>
            </span>
            {showServerConfig ? (
              <ChevronUp className="w-4 h-4 text-stone-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-stone-400" />
            )}
          </button>

          {showServerConfig && (
            <div className="px-3.5 pb-3.5 pt-1 flex flex-col gap-2.5 border-t border-white/5">
              <p className="text-[11px] text-stone-400 leading-relaxed">
                Point this app to your self-hosted PINEAPPLE+ server (recommended HTTPS). Leave blank to use the default backend.
              </p>
              <input
                type="url"
                value={serverUrlInput}
                onChange={e => setServerUrlInput(e.target.value)}
                placeholder="https://pineapple.yourdomain.com"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-xs text-white placeholder-stone-600 focus:outline-none focus:border-amber-400 font-mono"
              />
              {serverNotice && (
                <div
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium ${
                    serverNotice.ok
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25'
                      : 'bg-rose-500/15 text-rose-300 border border-rose-500/25'
                  }`}
                >
                  {serverNotice.text}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleTestServer}
                  disabled={isTestingServer}
                  className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-stone-200 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {isTestingServer ? 'Testing...' : 'Test'}
                </button>
                <button
                  type="button"
                  onClick={handleSaveAndReconnect}
                  disabled={isTestingServer}
                  className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  Save &amp; Reconnect
                </button>
                <button
                  type="button"
                  onClick={handleResetServerToDefault}
                  className="ml-auto px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-stone-400 hover:text-stone-200 text-[11px] cursor-pointer"
                >
                  Reset Default
                </button>
                {(isOffline || activeConn.isNativeApp) && (
                  <button
                    type="button"
                    onClick={handleUseEmbeddedLocalServer}
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-[11px] font-semibold cursor-pointer"
                  >
                    Run Locally (Embedded)
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Protection notices */}
        <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between text-[11px] text-stone-500">
          <span className="flex items-center gap-1.5">
            <span className={`w-1.5 h-1.5 rounded-full ${isOffline ? 'bg-rose-400' : 'bg-emerald-400 animate-pulse'}`} />
            <span>Encrypted Scrypt Hash</span>
          </span>
          <span className="font-mono text-[10px] text-stone-600 truncate max-w-[180px]">
            {activeConn.backendUrl || (isSetup ? 'First-Run Setup' : status.mode === 'env' ? 'Config: Env' : 'Config: Vault')}
          </span>
        </div>
      </div>
    </div>
  );
};
