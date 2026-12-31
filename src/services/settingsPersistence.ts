import { api } from './api.js';
import {
  getAllOAuthOverrides,
  OAuthServiceId,
  saveServiceOverride,
  ServiceConfigOverride,
} from './accountsAuth.js';
import { InstalledAddon, ProviderSettings } from '../types/index.js';
import {
  normalizePosterPatternInput,
  setPosterOrientation,
  setPosterUrlPattern,
} from '../utils/posterPattern.js';

const PERMANENT_SETTINGS_KEY = 'pineapple_permanent_settings_v1';
const PERMANENT_ADDONS_KEY = 'pineapple_permanent_custom_addons_v1';
const PERMANENT_LAYOUTS_KEY = 'pineapple_permanent_page_layouts_v1';

const SECRET_KEY_FIELDS = [
  'tmdbApiKey',
  'tmdbReadAccessToken',
  'tvdbApiKey',
  'mdblistApiKey',
  'nuvioAccessToken',
] as const;

const PREFERENCE_FIELDS = [
  'nuvioApiUrl',
  'nuvioEmail',
  'preferredArtworkProvider',
  'autoSyncNuvio',
  'animePrimaryProvider',
  'animeIdMappingImdb',
  'animeSeasonOrdering',
  'animeAniSyncConnected',
  'animeFillerWarnings',
  'animePreferredAudioLanguage',
  'contentRegions',
  'posterUrlPattern',
  'posterOrientation',
  'homeRowOrder',
  'homeRowVisibility',
  'showQuotes',
  'maskStrongLanguage',
] as const;

export interface PermanentCustomAddonEntry {
  id: string;
  name: string;
  manifestUrl: string;
  enabled: boolean;
  isDynamicUrl?: boolean;
  urlMode?: 'dynamic' | 'permanent';
  urlUpdatedAt?: string;
  expiresAt?: string;
  portalUrl?: string;
  dynamicUrlTtlDays?: number;
}

export type PermanentSettingsSnapshot = Partial<ProviderSettings>;

export function getPermanentSettingsSnapshot(): PermanentSettingsSnapshot {
  try {
    const raw = localStorage.getItem(PERMANENT_SETTINGS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function savePermanentSettingsPatch(
  patch: Partial<ProviderSettings>,
  clearKeys: string[] = []
): PermanentSettingsSnapshot {
  const current = getPermanentSettingsSnapshot();
  const next: Record<string, any> = { ...current };
  const clearSet = new Set(clearKeys);

  // Secret API keys are kept strictly on the backend behind Owner Authentication and not saved to client localStorage.
  for (const field of SECRET_KEY_FIELDS) {
    delete next[field];
  }

  for (const field of PREFERENCE_FIELDS) {
    const val = (patch as any)[field];
    if (val !== undefined) {
      next[field] = val;
    }
  }

  if (patch.oauthOverrides && typeof patch.oauthOverrides === 'object') {
    next.oauthOverrides = {
      ...(current.oauthOverrides && typeof current.oauthOverrides === 'object' ? current.oauthOverrides : {}),
      ...patch.oauthOverrides,
    };
  }

  next.settingsUpdatedAt = new Date().toISOString();

  try {
    localStorage.setItem(PERMANENT_SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }

  if (typeof patch.posterUrlPattern === 'string') {
    setPosterUrlPattern(patch.posterUrlPattern);
  }
  if (patch.posterOrientation === 'portrait' || patch.posterOrientation === 'landscape') {
    setPosterOrientation(patch.posterOrientation);
  }

  return next as PermanentSettingsSnapshot;
}

export function getPermanentCustomAddons(): PermanentCustomAddonEntry[] {
  try {
    const raw = localStorage.getItem(PERMANENT_ADDONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writePermanentCustomAddons(entries: PermanentCustomAddonEntry[]) {
  try {
    localStorage.setItem(PERMANENT_ADDONS_KEY, JSON.stringify(entries));
  } catch {
    // ignore storage errors
  }
}

export function recordPermanentAddonInstall(addon: InstalledAddon) {
  if (!addon?.manifestUrl) return;
  const list = getPermanentCustomAddons();
  const nextEntry: PermanentCustomAddonEntry = {
    id: addon.id,
    name: addon.manifest?.name || addon.id,
    manifestUrl: addon.manifestUrl,
    enabled: addon.enabled !== false,
    ...(addon.isDynamicUrl
      ? {
          isDynamicUrl: true,
          urlMode: addon.urlMode || 'dynamic',
          urlUpdatedAt: addon.urlUpdatedAt,
          expiresAt: addon.expiresAt,
          portalUrl: addon.portalUrl,
          dynamicUrlTtlDays: addon.dynamicUrlTtlDays,
        }
      : {}),
  };
  const idx = list.findIndex(
    a => a.id === nextEntry.id || a.manifestUrl === nextEntry.manifestUrl
  );
  if (idx >= 0) {
    list[idx] = nextEntry;
  } else {
    list.push(nextEntry);
  }
  writePermanentCustomAddons(list);
}

export function recordPermanentAddonToggle(addon: InstalledAddon, enabled: boolean) {
  const list = getPermanentCustomAddons();
  const idx = list.findIndex(a => a.id === addon.id || a.manifestUrl === addon.manifestUrl);
  if (idx >= 0) {
    list[idx] = { ...list[idx], enabled };
    writePermanentCustomAddons(list);
  } else if (addon.manifestUrl) {
    list.push({
      id: addon.id,
      name: addon.manifest?.name || addon.id,
      manifestUrl: addon.manifestUrl,
      enabled,
    });
    writePermanentCustomAddons(list);
  }
}

export function recordPermanentAddonRemove(addonId: string) {
  const list = getPermanentCustomAddons().filter(a => a.id !== addonId);
  writePermanentCustomAddons(list);
}

export function getSavedPageLayoutSnapshot(scopeKey: string): any | null {
  try {
    const raw = localStorage.getItem(PERMANENT_LAYOUTS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed[scopeKey] || null : null;
  } catch {
    return null;
  }
}

export function savePageLayoutSnapshot(scopeKey: string, layout: any) {
  try {
    const raw = localStorage.getItem(PERMANENT_LAYOUTS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    parsed[scopeKey] = layout;
    localStorage.setItem(PERMANENT_LAYOUTS_KEY, JSON.stringify(parsed));
  } catch {
    // ignore storage quota errors
  }
}

export function removePageLayoutSnapshot(scopeKey: string) {
  try {
    const raw = localStorage.getItem(PERMANENT_LAYOUTS_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && scopeKey in parsed) {
      delete parsed[scopeKey];
      localStorage.setItem(PERMANENT_LAYOUTS_KEY, JSON.stringify(parsed));
    }
  } catch {
    // ignore storage errors
  }
}

function mergeOAuthServiceConfig(
  localCfg?: ServiceConfigOverride,
  serverCfg?: ServiceConfigOverride
): ServiceConfigOverride | undefined {
  if (!localCfg && !serverCfg) return undefined;
  const merged: ServiceConfigOverride = {};
  const keys: Array<keyof ServiceConfigOverride> = [
    'clientId',
    'clientSecret',
    'authorizeUrl',
    'tokenUrl',
    'deviceCodeUrl',
    'deviceTokenUrl',
    'redirectUri',
  ];
  for (const k of keys) {
    const lv = typeof localCfg?.[k] === 'string' ? localCfg[k]!.trim() : '';
    const sv = typeof serverCfg?.[k] === 'string' ? serverCfg[k]!.trim() : '';
    const val = lv || sv;
    if (val) merged[k] = val;
  }
  return Object.keys(merged).length > 0 ? merged : undefined;
}

let bootSyncPromise: Promise<void> | null = null;

/**
 * Reconciles user settings, API keys, OAuth client credentials, and installed custom addons
 * between durable localStorage and the backend Express store so nothing vanishes on restart.
 */
export function syncPermanentSettingsOnBoot(): Promise<void> {
  if (bootSyncPromise) return bootSyncPromise;

  bootSyncPromise = (async () => {
    try {
      const [serverSettings, serverAddons] = await Promise.all([
        api.getSettings().catch(() => null),
        api.getInstalledAddons().catch(() => [] as InstalledAddon[]),
      ]);

      const localSnapshot = getPermanentSettingsSnapshot();
      const restoreToServer: Record<string, any> = {};
      const updateLocalPatch: Record<string, any> = {};

      if (serverSettings) {
        // Purge any legacy secrets from client localStorage snapshot
        for (const field of SECRET_KEY_FIELDS) {
          if ((localSnapshot as any)[field]) {
            delete (localSnapshot as any)[field];
          }
        }

        // 2. Preferences & layout: compare timestamps if both exist, otherwise restore missing side
        const localTs = localSnapshot.settingsUpdatedAt
          ? Date.parse(localSnapshot.settingsUpdatedAt)
          : 0;
        const serverTs = serverSettings.settingsUpdatedAt
          ? Date.parse(serverSettings.settingsUpdatedAt)
          : 0;
        const serverIsNewer = serverTs > localTs;

        for (const field of PREFERENCE_FIELDS) {
          const localVal = (localSnapshot as any)[field];
          const serverVal = (serverSettings as any)[field];

          const localDefined = localVal !== undefined && localVal !== '' &&
            !(Array.isArray(localVal) && localVal.length === 0) &&
            !(typeof localVal === 'object' && !Array.isArray(localVal) && localVal !== null && Object.keys(localVal).length === 0);

          const serverDefined = serverVal !== undefined && serverVal !== '' &&
            !(Array.isArray(serverVal) && serverVal.length === 0) &&
            !(typeof serverVal === 'object' && !Array.isArray(serverVal) && serverVal !== null && Object.keys(serverVal).length === 0);

          if (localDefined && (!serverDefined || !serverIsNewer)) {
            const safeLocalVal =
              field === 'posterUrlPattern' && typeof localVal === 'string'
                ? normalizePosterPatternInput(localVal)
                : localVal;
            if (JSON.stringify(safeLocalVal) !== JSON.stringify(serverVal)) {
              restoreToServer[field] = safeLocalVal;
            }
          } else if (serverDefined && (!localDefined || serverIsNewer)) {
            updateLocalPatch[field] =
              field === 'posterUrlPattern' && typeof serverVal === 'string'
                ? normalizePosterPatternInput(serverVal)
                : serverVal;
          }
        }

        // 3. Reconcile Trakt / Simkl / WeTrakr OAuth credentials
        const localOAuth = getAllOAuthOverrides();
        const serverOAuth =
          serverSettings.oauthOverrides && typeof serverSettings.oauthOverrides === 'object'
            ? (serverSettings.oauthOverrides as Partial<Record<OAuthServiceId, ServiceConfigOverride>>)
            : {};

        const mergedOAuth: Partial<Record<OAuthServiceId, ServiceConfigOverride>> = {};
        let oauthNeedsServerPush = false;
        for (const svc of ['trakt', 'simkl', 'wetrakr'] as const) {
          const merged = mergeOAuthServiceConfig(localOAuth[svc], serverOAuth[svc]);
          if (merged) {
            mergedOAuth[svc] = merged;
            if (JSON.stringify(merged) !== JSON.stringify(localOAuth[svc] || {})) {
              saveServiceOverride(svc, merged);
            }
            if (JSON.stringify(merged) !== JSON.stringify(serverOAuth[svc] || {})) {
              oauthNeedsServerPush = true;
            }
          }
        }
        if (oauthNeedsServerPush && Object.keys(mergedOAuth).length > 0) {
          restoreToServer.oauthOverrides = mergedOAuth;
        }
        if (Object.keys(mergedOAuth).length > 0) {
          updateLocalPatch.oauthOverrides = mergedOAuth;
        }

        if (Object.keys(updateLocalPatch).length > 0) {
          savePermanentSettingsPatch(updateLocalPatch);
        }
        if (Object.keys(restoreToServer).length > 0) {
          await api.updateSettings(restoreToServer).catch(() => {});
        }
      }

      // 4. Reconcile custom addons so user-installed addons survive container/server restarts
      const savedAddons = getPermanentCustomAddons();
      if (savedAddons.length > 0 && Array.isArray(serverAddons)) {
        const installedIds = new Set(serverAddons.map(a => a.id));
        const installedUrls = new Set(serverAddons.map(a => a.manifestUrl));

        for (const entry of savedAddons) {
          if (!installedIds.has(entry.id) && !installedUrls.has(entry.manifestUrl)) {
            try {
              const res = await api.installAddon(entry.manifestUrl, entry.urlMode ? { urlMode: entry.urlMode } : undefined);
              if (res?.success && entry.enabled === false && res.addon?.id) {
                await api.toggleAddon(res.addon.id, false).catch(() => {});
              }
            } catch {
              // ignore unreachable custom addon on boot
            }
          } else {
            const match = serverAddons.find(
              a => a.id === entry.id || a.manifestUrl === entry.manifestUrl
            );
            if (match && entry.isDynamicUrl && entry.manifestUrl?.startsWith('http')) {
              const localTs = entry.urlUpdatedAt ? Date.parse(entry.urlUpdatedAt) : 0;
              const serverTs = match.urlUpdatedAt ? Date.parse(match.urlUpdatedAt) : 0;
              if ((!match.manifestUrl || !match.manifestUrl.startsWith('http') || localTs > serverTs) && match.manifestUrl !== entry.manifestUrl) {
                await api.renewDynamicAddon(match.id, entry.manifestUrl, entry.urlMode || 'dynamic').catch(() => {});
                continue;
              }
            }
            if (match && match.enabled !== entry.enabled) {
              await api.toggleAddon(match.id, entry.enabled).catch(() => {});
            }
          }
        }
      }
    } catch {
      // non-fatal boot sync
    }
  })();

  return bootSyncPromise;
}
