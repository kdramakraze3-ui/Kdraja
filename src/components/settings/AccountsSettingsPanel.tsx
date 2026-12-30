import React, { useState, useEffect } from 'react';
import { Key, CheckCircle2, ShieldCheck, Eye, EyeOff } from 'lucide-react';
import {
  OAUTH_CONFIG,
  OAuthServiceId,
  getAllOAuthOverrides,
  saveServiceOverride,
  getEffectiveServiceConfig,
  getTokenData,
} from '../../services/accountsAuth.js';
import { api } from '../../services/api.js';
import { savePermanentSettingsPatch, syncPermanentSettingsOnBoot } from '../../services/settingsPersistence.js';

export const AccountsSettingsPanel: React.FC = () => {
  const initialOverrides = getAllOAuthOverrides();

  const [traktId, setTraktId] = useState(
    initialOverrides.trakt?.clientId ?? OAUTH_CONFIG.trakt.clientId ?? ''
  );
  const [traktSecret, setTraktSecret] = useState(
    initialOverrides.trakt?.clientSecret ?? OAUTH_CONFIG.trakt.clientSecret ?? ''
  );
  const [traktRedirectUri, setTraktRedirectUri] = useState(
    initialOverrides.trakt?.redirectUri ?? OAUTH_CONFIG.trakt.redirectUri ?? ''
  );

  const [simklId, setSimklId] = useState(
    initialOverrides.simkl?.clientId ?? OAUTH_CONFIG.simkl.clientId ?? ''
  );
  const [simklSecret, setSimklSecret] = useState(
    initialOverrides.simkl?.clientSecret ?? OAUTH_CONFIG.simkl.clientSecret ?? ''
  );

  const [wetrakrId, setWetrakrId] = useState(
    initialOverrides.wetrakr?.clientId ?? OAUTH_CONFIG.wetrakr.clientId ?? ''
  );
  const [wetrakrSecret, setWetrakrSecret] = useState(
    initialOverrides.wetrakr?.clientSecret ?? OAUTH_CONFIG.wetrakr.clientSecret ?? ''
  );
  const [wetrakrDeviceCodeUrl, setWetrakrDeviceCodeUrl] = useState(
    initialOverrides.wetrakr?.deviceCodeUrl ?? OAUTH_CONFIG.wetrakr.deviceCodeUrl ?? ''
  );
  const [wetrakrDeviceTokenUrl, setWetrakrDeviceTokenUrl] = useState(
    initialOverrides.wetrakr?.deviceTokenUrl ?? OAUTH_CONFIG.wetrakr.deviceTokenUrl ?? ''
  );

  const [showSecrets, setShowSecrets] = useState(false);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [simklSecretEnvConfigured, setSimklSecretEnvConfigured] = useState(false);

  useEffect(() => {
    let active = true;
    syncPermanentSettingsOnBoot().then(() => {
      if (!active) return;
      const ov = getAllOAuthOverrides();
      if (typeof ov.trakt?.clientId === 'string') setTraktId(ov.trakt.clientId);
      if (typeof ov.trakt?.clientSecret === 'string') setTraktSecret(ov.trakt.clientSecret);
      if (typeof ov.trakt?.redirectUri === 'string') setTraktRedirectUri(ov.trakt.redirectUri);
      if (typeof ov.simkl?.clientId === 'string' && ov.simkl.clientId) setSimklId(ov.simkl.clientId);
      if (typeof ov.simkl?.clientSecret === 'string' && ov.simkl.clientSecret) setSimklSecret(ov.simkl.clientSecret);
      if (typeof ov.wetrakr?.clientId === 'string') setWetrakrId(ov.wetrakr.clientId);
      if (typeof ov.wetrakr?.clientSecret === 'string') setWetrakrSecret(ov.wetrakr.clientSecret);
      if (typeof ov.wetrakr?.deviceCodeUrl === 'string') setWetrakrDeviceCodeUrl(ov.wetrakr.deviceCodeUrl);
      if (typeof ov.wetrakr?.deviceTokenUrl === 'string') setWetrakrDeviceTokenUrl(ov.wetrakr.deviceTokenUrl);
    });
    api.getSettings().then(s => {
      if (!active) return;
      setSimklSecretEnvConfigured(Boolean(s?.simklClientSecretConfigured));
    }).catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    saveServiceOverride('trakt', {
      clientId: traktId.trim(),
      clientSecret: traktSecret.trim(),
      redirectUri: traktRedirectUri.trim() || OAUTH_CONFIG.trakt.redirectUri,
    });
    saveServiceOverride('simkl', {
      clientId: simklId.trim(),
      clientSecret: simklSecret.trim(),
    });
    saveServiceOverride('wetrakr', {
      clientId: wetrakrId.trim(),
      clientSecret: wetrakrSecret.trim(),
      deviceCodeUrl: wetrakrDeviceCodeUrl.trim() || OAUTH_CONFIG.wetrakr.deviceCodeUrl,
      deviceTokenUrl: wetrakrDeviceTokenUrl.trim() || OAUTH_CONFIG.wetrakr.deviceTokenUrl,
    });
    const mergedOverrides = getAllOAuthOverrides();
    savePermanentSettingsPatch({ oauthOverrides: mergedOverrides });
    await api.updateSettings({ oauthOverrides: mergedOverrides }).catch(() => {});
    setSavedBanner('Saved Trakt, Simkl, and WeTrakr credentials permanently.');
    setTimeout(() => setSavedBanner(null), 3500);
  };

  const renderStatus = (service: OAuthServiceId) => {
    const token = getTokenData(service);
    const eff = getEffectiveServiceConfig(service);
    if (token.access_token) {
      return (
        <span className="text-[11px] font-mono font-bold text-emerald-400">
          Connected as {token.username || 'User'}
        </span>
      );
    }
    if (service === 'trakt' && eff.clientId) {
      return (
        <span className="text-[11px] font-mono text-emerald-400">
          PKCE Ready (No Secret)
        </span>
      );
    }
    if (service === 'wetrakr' && eff.clientId) {
      return (
        <span className="text-[11px] font-mono text-emerald-400">
          Device Ready
        </span>
      );
    }
    if (service === 'simkl' && eff.clientId && (eff.clientSecret || simklSecretEnvConfigured)) {
      return (
        <span className="text-[11px] font-mono text-emerald-400">
          Keys ready
        </span>
      );
    }
    if (eff.clientId && eff.clientSecret) {
      return (
        <span className="text-[11px] font-mono text-amber-300">
          Keys ready
        </span>
      );
    }
    return (
      <span className="text-[11px] font-mono text-zinc-400">
        Needs Secret
      </span>
    );
  };

  return (
    <form onSubmit={handleSave} className="flex flex-col gap-6">
      <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-white/10 flex flex-col gap-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-400/20 text-amber-400 border border-amber-400/30 flex items-center justify-center">
              <Key className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold font-display text-white">
                Accounts API Keys (Trakt · Simkl · WeTrakr)
              </h2>
              <p className="text-xs text-zinc-400">
                Enter your Client IDs and Client Secrets here (stored in localStorage) or in <code className="font-mono text-amber-300">src/services/accountsAuth.ts</code>.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowSecrets(prev => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-zinc-300 cursor-pointer self-start sm:self-auto"
          >
            {showSecrets ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{showSecrets ? 'Hide Secrets' : 'Show Secrets'}</span>
          </button>
        </div>

        {savedBanner && (
          <div className="p-3.5 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{savedBanner}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Trakt */}
          <div className="p-4 rounded-xl bg-black/40 border border-white/10 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-white">Trakt</span>
              {renderStatus('trakt')}
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-semibold text-zinc-400">Client ID</label>
              <input
                type="text"
                value={traktId}
                onChange={e => setTraktId(e.target.value)}
                placeholder="Trakt Client ID"
                className="px-3 py-2 rounded-lg bg-black/60 border border-white/10 text-xs text-white font-mono focus:outline-none focus:border-amber-400"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-semibold text-zinc-400">Redirect URI (PKCE)</label>
              <input
                type="text"
                value={traktRedirectUri}
                onChange={e => setTraktRedirectUri(e.target.value)}
                placeholder="urn:ietf:wg:oauth:2.0:oob"
                className="px-3 py-1.5 rounded-lg bg-black/60 border border-white/10 text-[11px] text-zinc-200 font-mono focus:outline-none focus:border-amber-400"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-semibold text-zinc-400">Client Secret (Optional — not needed for PKCE)</label>
              <input
                type={showSecrets ? 'text' : 'password'}
                value={traktSecret}
                onChange={e => setTraktSecret(e.target.value)}
                placeholder="Leave blank for PKCE"
                className="px-3 py-2 rounded-lg bg-black/60 border border-white/10 text-xs text-white font-mono focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>

          {/* Simkl */}
          <div className="p-4 rounded-xl bg-black/40 border border-white/10 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-white">Simkl</span>
              {renderStatus('simkl')}
            </div>
            {simklId.trim() === '9bc41bfc5945abbe71c81af137e63a971c40a10d562e07f4e90e841274e21a57' && (
              <div className="p-2 rounded-lg bg-amber-500/15 border border-amber-500/30 text-[11px] text-amber-200">
                This is the template <strong>bingecat dev</strong> Client ID — replace it with your own Simkl app&apos;s Client ID &amp; Secret.
              </div>
            )}
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-semibold text-zinc-400">Client ID</label>
              <input
                type="text"
                value={simklId}
                onChange={e => setSimklId(e.target.value)}
                placeholder="Paste your Simkl Client ID"
                className="px-3 py-2 rounded-lg bg-black/60 border border-white/10 text-xs text-white font-mono focus:outline-none focus:border-amber-400"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-semibold text-zinc-400">Client Secret</label>
              <input
                type={showSecrets ? 'text' : 'password'}
                value={simklSecret}
                onChange={e => setSimklSecret(e.target.value)}
                placeholder={simklSecretEnvConfigured ? 'Configured on server (.env)' : 'Paste your Simkl Client Secret'}
                className="px-3 py-2 rounded-lg bg-black/60 border border-white/10 text-xs text-white font-mono focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>

          {/* WeTrakr */}
          <div className="p-4 rounded-xl bg-black/40 border border-white/10 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-white">WeTrakr</span>
              {renderStatus('wetrakr')}
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-semibold text-zinc-400">Client ID</label>
              <input
                type="text"
                value={wetrakrId}
                onChange={e => setWetrakrId(e.target.value)}
                placeholder="WeTrakr Client ID"
                className="px-3 py-2 rounded-lg bg-black/60 border border-white/10 text-xs text-white font-mono focus:outline-none focus:border-amber-400"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-semibold text-zinc-400">Client Secret (if required)</label>
              <input
                type={showSecrets ? 'text' : 'password'}
                value={wetrakrSecret}
                onChange={e => setWetrakrSecret(e.target.value)}
                placeholder="Optional for PKCE"
                className="px-3 py-2 rounded-lg bg-black/60 border border-white/10 text-xs text-white font-mono focus:outline-none focus:border-amber-400"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-semibold text-zinc-400">Device Code URL</label>
              <input
                type="text"
                value={wetrakrDeviceCodeUrl}
                onChange={e => setWetrakrDeviceCodeUrl(e.target.value)}
                className="px-3 py-1.5 rounded-lg bg-black/60 border border-white/10 text-[11px] text-zinc-200 font-mono focus:outline-none focus:border-amber-400"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-semibold text-zinc-400">Device Token URL</label>
              <input
                type="text"
                value={wetrakrDeviceTokenUrl}
                onChange={e => setWetrakrDeviceTokenUrl(e.target.value)}
                className="px-3 py-1.5 rounded-lg bg-black/60 border border-white/10 text-[11px] text-zinc-200 font-mono focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end pt-2">
          <button
            type="submit"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-black font-bold text-xs transition-all cursor-pointer shadow-md"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Save Account Keys</span>
          </button>
        </div>
      </div>
    </form>
  );
};
