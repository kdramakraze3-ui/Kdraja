import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Infinity as InfinityIcon,
  RefreshCw,
  ShieldCheck,
  X
} from 'lucide-react';
import { InstalledAddon } from '../../types/index.js';
import {
  DynamicAddonUrlMode,
  HDHUB_ADDON_ID,
  HDHUB_DYNAMIC_URL_TTL_DAYS,
  HDHUB_PORTAL_URL,
  getDynamicAddonExpiryStatus,
  normalizeDynamicAddonUrl
} from '../../utils/dynamicAddon.js';

interface DynamicAddonModalProps {
  addon?: InstalledAddon | null;
  addonName?: string;
  addonId?: string;
  portalUrl?: string;
  isOpen: boolean;
  onClose: () => void;
  onSave: (
    addonId: string,
    manifestUrl: string,
    urlMode: DynamicAddonUrlMode
  ) => Promise<{ success: boolean; error?: string; notice?: string }>;
}

export const DynamicAddonModal: React.FC<DynamicAddonModalProps> = ({
  addon,
  addonName = 'HdHub',
  addonId = HDHUB_ADDON_ID,
  portalUrl: propPortalUrl,
  isOpen,
  onClose,
  onSave
}) => {
  const effectiveAddon: InstalledAddon = addon || {
    id: addonId,
    manifestUrl: '',
    enabled: false,
    installedAt: '',
    isDynamicUrl: true,
    urlMode: 'dynamic',
    dynamicUrlTtlDays: HDHUB_DYNAMIC_URL_TTL_DAYS,
    portalUrl: propPortalUrl || HDHUB_PORTAL_URL,
    needsConfiguration: true,
    manifest: {
      id: addonId,
      name: addonName,
      version: '1.0.7',
      description: '',
      resources: ['stream', 'catalog'],
      types: ['movie', 'series']
    }
  };

  const status = getDynamicAddonExpiryStatus(effectiveAddon);
  const portalUrl = propPortalUrl || status.portalUrl || HDHUB_PORTAL_URL;
  const displayName = effectiveAddon.manifest?.name || addonName;

  const [urlMode, setUrlMode] = useState<DynamicAddonUrlMode>(
    effectiveAddon.urlMode === 'permanent' ? 'permanent' : 'dynamic'
  );
  const [urlInput, setUrlInput] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [copiedPortal, setCopiedPortal] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) return;
    setUrlMode(effectiveAddon.urlMode === 'permanent' ? 'permanent' : 'dynamic');
    const shouldPrefill =
      effectiveAddon.manifestUrl?.startsWith('http') &&
      status.state !== 'expired' &&
      status.state !== 'needs-setup';
    setUrlInput(shouldPrefill ? effectiveAddon.manifestUrl : '');
    setError('');
    setIsSaving(false);
    setCopiedPortal(false);
  }, [isOpen, effectiveAddon.id, effectiveAddon.urlMode, effectiveAddon.manifestUrl, status.state]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, isSaving, onClose]);

  if (!isOpen) return null;

  const handleCopyPortal = async () => {
    try {
      await navigator.clipboard.writeText(portalUrl);
      setCopiedPortal(true);
      setTimeout(() => setCopiedPortal(false), 1800);
    } catch {
      // clipboard unavailable in restricted contexts
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const checked = normalizeDynamicAddonUrl(urlInput);
    if (!checked.ok) {
      setError(checked.error);
      return;
    }

    setIsSaving(true);
    try {
      const res = await onSave(effectiveAddon.id, checked.url, urlMode);
      if (res.success) {
        onClose();
      } else {
        setError(res.error || 'Could not save that URL. Please verify the link and try again.');
      }
    } catch (err: any) {
      setError(err?.message || 'Network error while saving dynamic URL.');
    } finally {
      setIsSaving(false);
    }
  };

  const expiryDateText = status.expiresAt
    ? new Date(status.expiresAt).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      })
    : '';

  const modalNode = (
    <div
      className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dynamic-addon-modal-title"
      onClick={() => {
        if (!isSaving) onClose();
      }}
    >
      <div
        className="w-full max-w-lg rounded-3xl bg-[var(--bg-surface-elevated)] border border-white/10 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/10 bg-black/40 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-amber-400 shrink-0 mt-0.5">
              {urlMode === 'permanent' ? (
                <InfinityIcon className="w-4.5 h-4.5" />
              ) : (
                <Clock className="w-4.5 h-4.5" />
              )}
            </div>
            <div>
              <h2
                id="dynamic-addon-modal-title"
                className="text-base font-bold font-display text-white leading-tight"
              >
                {displayName} Access Link
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Free 7-day captcha URL or permanent Discord login link.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label={`Close ${displayName} link setup`}
            className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="p-5 flex flex-col gap-4 overflow-y-auto">
          {/* Current Status Strip */}
          {status.state === 'permanent' && (
            <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-emerald-300 text-xs font-semibold">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Permanent Discord link active — no 7-day expiration.</span>
              </div>
            </div>
          )}

          {status.state === 'active' && (
            <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs font-semibold text-emerald-300">
                <span className="flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  7-Day URL Active · {status.remainingLabel}
                </span>
                {expiryDateText && (
                  <span className="font-mono text-[11px] text-emerald-200/80">
                    Expires {expiryDateText}
                  </span>
                )}
              </div>
              <div className="h-1.5 w-full rounded-full bg-black/50 overflow-hidden">
                <div
                  className="h-full bg-emerald-400 transition-all"
                  style={{ width: `${status.progressPercent}%` }}
                />
              </div>
            </div>
          )}

          {status.state === 'expiring-soon' && (
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs font-semibold text-amber-300">
                <span className="flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5" />
                  Expiring soon · {status.remainingLabel}
                </span>
                {expiryDateText && (
                  <span className="font-mono text-[11px] text-amber-200/80">{expiryDateText}</span>
                )}
              </div>
              <div className="h-1.5 w-full rounded-full bg-black/50 overflow-hidden">
                <div
                  className="h-full bg-amber-400 transition-all"
                  style={{ width: `${status.progressPercent}%` }}
                />
              </div>
            </div>
          )}

          {status.state === 'expired' && (
            <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-2.5 text-rose-200 text-xs">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-rose-300">
                  {effectiveAddon.urlMode === 'permanent'
                    ? 'Link revoked or unauthorized'
                    : 'Your 7-day dynamic URL has expired'}
                </p>
                <p className="text-rose-200/80 mt-0.5">
                  {effectiveAddon.lastStatusMessage ||
                    'Generate a new 7-day link via captcha or sign in with Discord for a permanent link.'}
                </p>
              </div>
            </div>
          )}

          {status.state === 'needs-setup' && (
            <div className="p-3.5 rounded-2xl bg-amber-400/10 border border-amber-400/25 flex items-start gap-2.5 text-xs text-amber-100">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                {displayName} requires your own generated manifest URL. Free users solve a captcha
                every {HDHUB_DYNAMIC_URL_TTL_DAYS} days, or sign in with Discord on {displayName} for
                a permanent link.
              </p>
            </div>
          )}

          {/* Mode Selector */}
          <div className="flex flex-col gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 font-mono">
              Choose Link Type
            </span>
            <div
              className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-black/50 border border-white/10"
              role="radiogroup"
              aria-label="HdHub link mode"
            >
              <button
                type="button"
                role="radio"
                aria-checked={urlMode === 'dynamic'}
                onClick={() => setUrlMode('dynamic')}
                className={`px-3 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  urlMode === 'dynamic'
                    ? 'bg-amber-400 text-black shadow-sm'
                    : 'text-zinc-300 hover:text-white hover:bg-white/5'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Free (7-Day Captcha)</span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={urlMode === 'permanent'}
                onClick={() => setUrlMode('permanent')}
                className={`px-3 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  urlMode === 'permanent'
                    ? 'bg-emerald-400 text-black shadow-sm'
                    : 'text-zinc-300 hover:text-white hover:bg-white/5'
                }`}
              >
                <InfinityIcon className="w-3.5 h-3.5" />
                <span>Discord (Permanent)</span>
              </button>
            </div>
          </div>

          {/* Step 1: Open HdHub Portal */}
          <div className="p-4 rounded-2xl bg-black/40 border border-white/10 flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-white/10 text-white text-[11px] font-bold flex items-center justify-center font-mono">
                1
              </span>
              <h3 className="text-xs font-bold text-white">
                {urlMode === 'permanent'
                  ? `Sign in with Discord on ${displayName}`
                  : `Solve Captcha on ${displayName}`}
              </h3>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              {urlMode === 'permanent'
                ? `Open the ${displayName} portal, log in with Discord, and copy your permanent manifest.json link. It will not expire every 7 days.`
                : `Open the ${displayName} portal, complete the free captcha verification, and copy the generated manifest.json link (valid for ${HDHUB_DYNAMIC_URL_TTL_DAYS} days).`}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={portalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold transition-colors ${
                  urlMode === 'permanent'
                    ? 'bg-emerald-400 hover:bg-emerald-300 text-black'
                    : 'bg-amber-400 hover:bg-amber-300 text-black'
                }`}
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>
                  {urlMode === 'permanent'
                    ? 'Open Portal (Discord Login)'
                    : 'Open Portal (Solve Captcha)'}
                </span>
              </a>
              <button
                type="button"
                onClick={handleCopyPortal}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300 border border-white/10 text-xs font-semibold transition-colors cursor-pointer"
              >
                {copiedPortal ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-300">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Portal URL</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Step 2: Paste Generated Manifest URL */}
          <div className="flex flex-col gap-2">
            <label
              htmlFor="dynamic-addon-url-input"
              className="flex items-center gap-2 text-xs font-bold text-white"
            >
              <span className="w-5 h-5 rounded-full bg-white/10 text-white text-[11px] font-bold flex items-center justify-center font-mono">
                2
              </span>
              <span>
                {urlMode === 'permanent'
                  ? 'Paste Your Permanent Manifest URL'
                  : 'Paste Your 7-Day Manifest URL'}
              </span>
            </label>
            <input
              id="dynamic-addon-url-input"
              type="text"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              value={urlInput}
              onChange={e => {
                setUrlInput(e.target.value);
                if (error) setError('');
              }}
              placeholder="https://hdhub.thevolecitor.qzz.io/.../manifest.json"
              className="w-full px-4 py-2.5 rounded-xl bg-black/60 border border-white/15 text-xs font-mono text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-400"
            />
            <p className="text-[11px] text-zinc-500">
              Accepts <span className="font-mono text-zinc-400">https://</span>,{' '}
              <span className="font-mono text-zinc-400">stremio://</span>, or{' '}
              <span className="font-mono text-zinc-400">/configure</span> links.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving || !urlInput.trim()}
              className={`px-5 py-2.5 rounded-xl text-black text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                urlMode === 'permanent'
                  ? 'bg-emerald-400 hover:bg-emerald-300'
                  : 'bg-amber-400 hover:bg-amber-300'
              }`}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSaving ? 'animate-spin' : ''}`} />
              <span>
                {isSaving
                  ? 'Saving...'
                  : urlMode === 'permanent'
                  ? 'Save Permanent Link'
                  : 'Save 7-Day URL'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
};
