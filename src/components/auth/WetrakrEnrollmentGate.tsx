import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react';
import {
  DeviceCodeResult,
  fetchWetrakrUser,
  getEffectiveServiceConfig,
  isPlaceholderKey,
  pollWetrakrDeviceToken,
  requestWetrakrDeviceCode,
  saveTokenData,
} from '../../services/accountsAuth.js';
import { api } from '../../services/api.js';
import {
  classifyWetrakrOAuthError,
  formatEnrollmentCountdown,
} from '../../utils/wetrakrEnrollment.js';

interface WetrakrEnrollmentGateProps {
  reason?: 'expired' | 'missing';
  onEnrolled: (username: string) => void;
  onSkip?: () => void;
}

export const WetrakrEnrollmentGate: React.FC<WetrakrEnrollmentGateProps> = ({
  reason = 'missing',
  onEnrolled,
  onSkip,
}) => {
  const [deviceData, setDeviceData] = useState<DeviceCodeResult | null>(null);
  const [countdown, setCountdown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [enrolling, setEnrolling] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const pollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const countdownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const activeRef = useRef(false);

  const stopTimers = useCallback(() => {
    activeRef.current = false;
    if (pollTimeoutRef.current) {
      clearTimeout(pollTimeoutRef.current);
      pollTimeoutRef.current = null;
    }
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopTimers();
    };
  }, [stopTimers]);

  const startEnrollment = useCallback(async () => {
    stopTimers();
    setLoading(true);
    setError(null);
    setCopied(false);
    setStatusNote(null);
    setDeviceData(null);

    const cfg = getEffectiveServiceConfig('wetrakr');
    if (isPlaceholderKey(cfg.clientId)) {
      setLoading(false);
      setError('WeTrakr client ID is not configured.');
      return;
    }

    try {
      const data = await requestWetrakrDeviceCode();
      setDeviceData(data);
      setCountdown(data.expires_in);
      setLoading(false);
      activeRef.current = true;

      let secondsLeft = data.expires_in;
      countdownIntervalRef.current = setInterval(() => {
        secondsLeft -= 1;
        setCountdown(Math.max(0, secondsLeft));
        if (secondsLeft <= 0) {
          stopTimers();
          setError('Your activation code expired. Request a new code.');
        }
      }, 1000);

      let pollIntervalMs = Math.max(3, data.interval || 5) * 1000;

      const scheduleNext = () => {
        if (!activeRef.current) return;
        pollTimeoutRef.current = setTimeout(runPoll, pollIntervalMs);
      };

      const runPoll = async () => {
        if (!activeRef.current) return;
        try {
          const res = await pollWetrakrDeviceToken(data.device_code);
          if (!activeRef.current) return;

          if (res.status === 200 && res.data?.access_token) {
            stopTimers();
            setEnrolling(true);
            setStatusNote('Finalizing your WeTrakr account...');

            const accessToken = String(res.data.access_token);
            const refreshToken = res.data.refresh_token ? String(res.data.refresh_token) : undefined;
            const expiresAt = res.data.expires_in ? Date.now() + Number(res.data.expires_in) * 1000 : undefined;

            let username = 'WeTrakr User';
            try {
              const profile = await fetchWetrakrUser(accessToken);
              username = profile?.user?.username || profile?.username || username;
            } catch {
              // Keep default display name if profile lookup fails
            }

            saveTokenData('wetrakr', {
              access_token: accessToken,
              refresh_token: refreshToken,
              expires_at: expiresAt,
              username,
            });

            // Best-effort sync to backend settings when owner session is available
            api
              .updateSettings({
                wetrakrConnected: true,
                wetrakrUsername: username,
              } as any)
              .catch(() => {});

            onEnrolled(username);
            return;
          }

          const errCode = String(res.data?.error || '');
          const isPending =
            errCode === 'authorization_pending' ||
            (res.status === 400 && /pending/i.test(String(res.rawText || '')));

          if (isPending) {
            scheduleNext();
            return;
          }

          if (res.status === 429 || errCode === 'slow_down') {
            pollIntervalMs += 1500;
            scheduleNext();
            return;
          }

          stopTimers();
          setError(classifyWetrakrOAuthError(res.status, res.rawText || errCode));
        } catch (err: any) {
          stopTimers();
          setError(classifyWetrakrOAuthError(err?.status || 0, err?.message));
        }
      };

      scheduleNext();
    } catch (err: any) {
      setLoading(false);
      setError(classifyWetrakrOAuthError(err?.status || 0, err?.message));
    }
  }, [onEnrolled, stopTimers]);

  const handleCopyCode = async () => {
    if (!deviceData?.user_code) return;
    try {
      await navigator.clipboard.writeText(deviceData.user_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  return (
    <div
      data-testid="wetrakr-enrollment-gate"
      className="fixed inset-0 z-[100] bg-[#050507] text-zinc-100 flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_top,rgba(168,85,247,0.14),transparent_48%),radial-gradient(circle_at_bottom_right,rgba(245,158,11,0.08),transparent_45%)]"
      />

      <div className="relative w-full max-w-md rounded-3xl bg-[#0b0b10]/90 backdrop-blur-2xl border border-white/12 p-6 sm:p-8 shadow-2xl">
        <div className="flex flex-col items-center text-center gap-3 mb-6">
          <div className="w-14 h-14 rounded-2xl bg-purple-500/18 border border-purple-400/30 flex items-center justify-center text-purple-300 font-bold text-xl tracking-tight shadow-lg shadow-purple-950/40">
            Wt
          </div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-300/90">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Optional Sync</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Connect WeTrakr
          </h1>
          <p className="text-sm text-zinc-400 leading-relaxed max-w-sm">
            {reason === 'expired'
              ? 'Your WeTrakr session expired. Reconnect your account to keep syncing your watch progress across devices.'
              : 'Optionally link your WeTrakr account to sync watch history, lists, and live playback progress, or continue directly.'}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-5 rounded-2xl bg-rose-500/10 border border-rose-500/30 p-3.5 flex items-start gap-2.5 text-xs text-rose-200 leading-relaxed"
          >
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {enrolling ? (
          <div className="py-8 flex flex-col items-center gap-3 text-center">
            <Loader2 className="w-7 h-7 animate-spin text-amber-400" />
            <p className="text-sm font-medium text-zinc-200">{statusNote || 'Completing enrollment...'}</p>
          </div>
        ) : deviceData && !error ? (
          <div className="flex flex-col gap-4">
            <div className="rounded-2xl bg-black/50 border border-white/10 p-5 text-center">
              <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-400 mb-2">
                Activation Code
              </p>
              <div className="flex items-center justify-center gap-2.5">
                <span
                  data-testid="wetrakr-user-code"
                  className="font-mono text-2xl sm:text-3xl font-bold tracking-[0.18em] text-white select-all"
                >
                  {deviceData.user_code}
                </span>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  aria-label="Copy activation code"
                  className="p-2 rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-zinc-200 transition-colors cursor-pointer"
                >
                  {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
              <p className="mt-3 text-xs text-zinc-500 font-mono">
                Expires in {formatEnrollmentCountdown(countdown)}
              </p>
            </div>

            <a
              href={deviceData.verification_url}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-3 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-sm font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <span>Authorize on WeTrakr</span>
              <ExternalLink className="w-4 h-4" />
            </a>

            <div className="flex items-center justify-center gap-2 text-xs text-zinc-400 py-1">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-purple-400" />
              <span>Waiting for approval on {deviceData.verification_url.replace(/^https?:\/\//, '')}...</span>
            </div>

            <button
              type="button"
              onClick={startEnrollment}
              className="w-full py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-zinc-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Get new code</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <button
              type="button"
              onClick={startEnrollment}
              disabled={loading}
              data-testid="wetrakr-enroll-button"
              className="w-full py-3.5 px-5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-black text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Requesting activation code...</span>
                </>
              ) : (
                <span>{error ? 'Try Again' : 'Enroll with WeTrakr'}</span>
              )}
            </button>
            {onSkip && (
              <button
                type="button"
                onClick={onSkip}
                data-testid="wetrakr-skip-button"
                className="w-full py-2.5 px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-zinc-300 transition-colors cursor-pointer"
              >
                Continue without WeTrakr
              </button>
            )}
            <p className="text-[11px] text-center text-zinc-500">
              You can connect WeTrakr anytime later in Settings &rarr; Connections.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
