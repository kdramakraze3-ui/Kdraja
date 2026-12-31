export const HDHUB_ADDON_ID = 'com.stremio.HdHub';
export const HDHUB_PORTAL_URL = 'https://hdhub.thevolecitor.qzz.io/';
export const HDHUB_DYNAMIC_URL_TTL_DAYS = 7;
export const HDHUB_DYNAMIC_URL_TTL_MS = HDHUB_DYNAMIC_URL_TTL_DAYS * 24 * 60 * 60 * 1000;
export const DYNAMIC_URL_EXPIRING_SOON_MS = 24 * 60 * 60 * 1000;

export type DynamicAddonUrlMode = 'dynamic' | 'permanent';

export type DynamicAddonExpiryState =
  | 'permanent'
  | 'active'
  | 'expiring-soon'
  | 'expired'
  | 'needs-setup';

export interface DynamicAddonLike {
  id?: string;
  manifestUrl?: string;
  isDynamicUrl?: boolean;
  urlMode?: DynamicAddonUrlMode;
  dynamicUrlTtlDays?: number;
  urlUpdatedAt?: string;
  expiresAt?: string;
  installedAt?: string;
  portalUrl?: string;
  requiresCaptcha?: boolean;
  needsConfiguration?: boolean;
  lastStatus?: 'ok' | 'expired' | 'error';
  lastStatusMessage?: string;
  manifest?: {
    id?: string;
    name?: string;
  };
}

export interface DynamicAddonExpiryStatus {
  isDynamic: boolean;
  urlMode: DynamicAddonUrlMode;
  state: DynamicAddonExpiryState;
  ttlDays: number;
  urlUpdatedAt?: string;
  expiresAt?: string;
  remainingMs: number;
  remainingLabel: string;
  progressPercent: number;
  portalUrl: string;
  needsRenewal: boolean;
}

export function isHdhubAddonInput(input?: string | null): boolean {
  if (!input || typeof input !== 'string') return false;
  const lower = input.trim().toLowerCase();
  if (!lower) return false;
  if (lower === 'hdhub' || lower === HDHUB_ADDON_ID.toLowerCase()) return true;
  if (lower.includes('hdhub.thevolecitor.qzz.io')) return true;
  if (lower.includes('com.stremio.hdhub') || lower.includes('community.hdhub')) return true;
  return false;
}

export function isDynamicUrlAddon(addon?: DynamicAddonLike | null): boolean {
  if (!addon) return false;
  if (addon.isDynamicUrl) return true;
  const id = String(addon.id || addon.manifest?.id || '').toLowerCase();
  const name = String(addon.manifest?.name || '').toLowerCase();
  const url = String(addon.manifestUrl || '').toLowerCase();
  if (id === HDHUB_ADDON_ID.toLowerCase()) return true;
  if (url.includes('hdhub.thevolecitor.qzz.io')) return true;
  if (name === 'hdhub' || name.startsWith('hdhub ')) return true;
  return false;
}

export function getDynamicAddonPortalUrl(addonOrUrl?: DynamicAddonLike | string | null): string {
  if (typeof addonOrUrl === 'string') {
    const trimmed = addonOrUrl.trim();
    if (/^https?:\/\//i.test(trimmed)) {
      try {
        const parsed = new URL(trimmed);
        return `${parsed.origin}/`;
      } catch {
        return HDHUB_PORTAL_URL;
      }
    }
    return HDHUB_PORTAL_URL;
  }

  if (addonOrUrl?.portalUrl && /^https?:\/\//i.test(addonOrUrl.portalUrl)) {
    return addonOrUrl.portalUrl;
  }

  const rawUrl = String(addonOrUrl?.manifestUrl || '').trim();
  if (/^https?:\/\//i.test(rawUrl)) {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.hostname.toLowerCase().includes('hdhub')) {
        return `${parsed.origin}/`;
      }
    } catch {
      // fall through
    }
  }

  return HDHUB_PORTAL_URL;
}

export function normalizeDynamicAddonUrl(raw: string): { ok: true; url: string } | { ok: false; error: string } {
  let url = String(raw || '').trim();
  if (!url) {
    return { ok: false, error: 'Please paste your generated HdHub manifest.json URL.' };
  }

  url = url.replace(/^["'<]+|["'>]+$/g, '').trim();
  url = url.replace(/^stremio:\/\/+/i, 'https://');
  url = url.replace(/^stremio:https?:\/\/+/i, 'https://');
  url = url.replace(/^stremio:/i, 'https://');
  url = url.replace(/^http:\/\/+/i, 'http://');
  url = url.replace(/^https:\/\/+/i, 'https://');

  if (!/^https?:\/\//i.test(url)) {
    if (/^[a-z0-9.-]+\.[a-z]{2,}(?::\d+)?(?:\/|\?|$)/i.test(url)) {
      url = `https://${url}`;
    } else {
      return { ok: false, error: 'Enter a valid https:// or stremio:// manifest URL.' };
    }
  }

  // Strip trailing /configure so users who copy the configure URL still work seamlessly
  url = url.replace(/\/configure\/?(?=\?|$)/i, '/manifest.json');

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { ok: false, error: 'That URL format is invalid. Paste the full manifest.json link.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only http://, https://, or stremio:// addon URLs are supported.' };
  }

  if (!parsed.pathname || parsed.pathname === '/') {
    return {
      ok: false,
      error: 'That looks like the HdHub homepage. Solve the captcha or sign in with Discord first, then copy the generated manifest.json URL.'
    };
  }

  if (!parsed.pathname.toLowerCase().endsWith('.json')) {
    parsed.pathname = `${parsed.pathname.replace(/\/+$/, '')}/manifest.json`;
    url = parsed.toString();
  } else {
    url = parsed.toString();
  }

  return { ok: true, url };
}

export function computeDynamicUrlExpiry(
  updatedAtIso: string,
  ttlDays: number = HDHUB_DYNAMIC_URL_TTL_DAYS
): string {
  const safeDays = Number.isFinite(ttlDays) && ttlDays > 0 ? ttlDays : HDHUB_DYNAMIC_URL_TTL_DAYS;
  const baseMs = Date.parse(updatedAtIso);
  const startMs = Number.isFinite(baseMs) ? baseMs : Date.now();
  return new Date(startMs + safeDays * 24 * 60 * 60 * 1000).toISOString();
}

export function formatRemainingDuration(remainingMs: number): string {
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) return 'Expired';
  const totalMinutes = Math.max(1, Math.floor(remainingMs / 60_000));
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  if (days >= 1) {
    return hours > 0 ? `${days}d ${hours}h left` : `${days}d left`;
  }
  if (hours >= 1) {
    return minutes > 0 ? `${hours}h ${minutes}m left` : `${hours}h left`;
  }
  return `${totalMinutes}m left`;
}

export function getDynamicAddonExpiryStatus(
  addon?: DynamicAddonLike | null,
  nowMs: number = Date.now()
): DynamicAddonExpiryStatus {
  const isDynamic = isDynamicUrlAddon(addon);
  const urlMode: DynamicAddonUrlMode = addon?.urlMode === 'permanent' ? 'permanent' : 'dynamic';
  const ttlDays =
    addon?.dynamicUrlTtlDays && Number.isFinite(addon.dynamicUrlTtlDays) && addon.dynamicUrlTtlDays > 0
      ? addon.dynamicUrlTtlDays
      : HDHUB_DYNAMIC_URL_TTL_DAYS;
  const portalUrl = getDynamicAddonPortalUrl(addon);

  if (!isDynamic) {
    return {
      isDynamic: false,
      urlMode: 'permanent',
      state: 'active',
      ttlDays,
      remainingMs: 0,
      remainingLabel: '',
      progressPercent: 100,
      portalUrl,
      needsRenewal: false
    };
  }

  const rawUrl = String(addon?.manifestUrl || '').trim();
  const hasHttpUrl = /^https?:\/\//i.test(rawUrl);

  if (!hasHttpUrl || addon?.needsConfiguration) {
    return {
      isDynamic: true,
      urlMode,
      state: 'needs-setup',
      ttlDays,
      remainingMs: 0,
      remainingLabel: 'Setup required',
      progressPercent: 0,
      portalUrl,
      needsRenewal: true
    };
  }

  const updatedAtIso = addon?.urlUpdatedAt || addon?.installedAt;

  if (addon?.lastStatus === 'expired') {
    return {
      isDynamic: true,
      urlMode,
      state: 'expired',
      ttlDays,
      urlUpdatedAt: updatedAtIso,
      expiresAt: urlMode === 'permanent' ? undefined : addon?.expiresAt,
      remainingMs: 0,
      remainingLabel: 'Expired · Renew URL',
      progressPercent: 0,
      portalUrl,
      needsRenewal: true
    };
  }

  if (urlMode === 'permanent') {
    return {
      isDynamic: true,
      urlMode: 'permanent',
      state: 'permanent',
      ttlDays,
      urlUpdatedAt: updatedAtIso,
      expiresAt: undefined,
      remainingMs: Infinity,
      remainingLabel: 'Permanent · Discord',
      progressPercent: 100,
      portalUrl,
      needsRenewal: false
    };
  }

  const expiresAtIso = addon?.expiresAt || (updatedAtIso ? computeDynamicUrlExpiry(updatedAtIso, ttlDays) : undefined);
  const expiresMs = expiresAtIso ? Date.parse(expiresAtIso) : NaN;

  if (!Number.isFinite(expiresMs)) {
    return {
      isDynamic: true,
      urlMode,
      state: 'needs-setup',
      ttlDays,
      urlUpdatedAt: updatedAtIso,
      remainingMs: 0,
      remainingLabel: 'Renewal required',
      progressPercent: 0,
      portalUrl,
      needsRenewal: true
    };
  }

  const remainingMs = Math.max(0, expiresMs - nowMs);
  const totalTtlMs = ttlDays * 24 * 60 * 60 * 1000;
  const progressPercent = Math.max(0, Math.min(100, Math.round((remainingMs / totalTtlMs) * 100)));

  if (remainingMs <= 0) {
    return {
      isDynamic: true,
      urlMode,
      state: 'expired',
      ttlDays,
      urlUpdatedAt: updatedAtIso,
      expiresAt: expiresAtIso,
      remainingMs: 0,
      remainingLabel: 'Expired',
      progressPercent: 0,
      portalUrl,
      needsRenewal: true
    };
  }

  const state: DynamicAddonExpiryState =
    remainingMs <= DYNAMIC_URL_EXPIRING_SOON_MS ? 'expiring-soon' : 'active';

  return {
    isDynamic: true,
    urlMode,
    state,
    ttlDays,
    urlUpdatedAt: updatedAtIso,
    expiresAt: expiresAtIso,
    remainingMs,
    remainingLabel: formatRemainingDuration(remainingMs),
    progressPercent,
    portalUrl,
    needsRenewal: false
  };
}

export function isAddonStreamUrlExpiredError(status: number, bodyText: string = ''): boolean {
  if (status === 401 || status === 403 || status === 410) {
    return true;
  }
  const lower = String(bodyText || '').toLowerCase();
  if (
    /\b(?:expired|captcha|invalid\s*token|token\s*expired|renew\s*(?:your\s*)?(?:url|link|token)|access\s*denied|session\s*expired)\b/i.test(
      lower
    )
  ) {
    return true;
  }
  if (status === 404 && /\b(?:token|user|config|not\s*found|invalid)\b/i.test(lower)) {
    return true;
  }
  return false;
}
