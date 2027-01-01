import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { getOwnerAuthHeader } from './api.js';
import { apiFetch } from './embeddedLocalServer.js';
import { WETRAKR_AUTH_CHANGED_EVENT } from '../utils/wetrakrEnrollment.js';

// ============================================================================
// HARDCODED OAUTH CONFIG — Fill in your Client IDs and Client Secrets below
// (Any values entered in Settings -> Accounts are stored in localStorage and
// override these defaults at runtime.)
// ============================================================================
export const OAUTH_CONFIG = {
  trakt: {
    clientId: '0c3352d61d8f4ec89112658c09dcab24cffa4f75f78c30761783571672f0b268',
    clientSecret: '',
    authorizeUrl: 'https://auth.trakt.tv/oauth/authorize',
    tokenUrl: 'https://api.trakt.tv/oauth/token',
    deviceCodeUrl: 'https://api.trakt.tv/oauth/device/code',
    deviceTokenUrl: 'https://api.trakt.tv/oauth/device/token',
    redirectUri: 'urn:ietf:wg:oauth:2.0:oob',
  },
  simkl: {
    clientId: 'b4a4406610189d004069b7750460361515a402e2d96ae9c8151caa0a28cd29c5',
    clientSecret: '',
    authorizeUrl: 'https://simkl.com/oauth2/authorize',
    tokenUrl: 'https://api.simkl.com/oauth2/token',
    deviceCodeUrl: 'https://api.simkl.com/oauth2/device',
    deviceTokenUrl: 'https://api.simkl.com/oauth2/token',
    redirectUri: 'urn:ietf:wg:oauth:2.0:oob',
  },
  wetrakr: {
    clientId: '8bdcc88482e2f74c505d3900477eece7',
    clientSecret: '',
    authorizeUrl: 'https://api.wetrakr.com/oauth/authorize',
    tokenUrl: 'https://api.wetrakr.com/oauth/token',
    deviceCodeUrl: 'https://api.wetrakr.com/oauth/device/code',
    deviceTokenUrl: 'https://api.wetrakr.com/oauth/device/token',
    redirectUri: 'http://localhost',
  },
};

export type OAuthServiceId = 'trakt' | 'simkl' | 'wetrakr';

const OAUTH_OVERRIDES_KEY = 'pineapple_oauth_overrides_v1';

export interface ServiceConfigOverride {
  clientId?: string;
  clientSecret?: string;
  authorizeUrl?: string;
  tokenUrl?: string;
  deviceCodeUrl?: string;
  deviceTokenUrl?: string;
  redirectUri?: string;
}

const LEGACY_BINGECAT_SIMKL_ID = '9bc41bfc5945abbe71c81af137e63a971c40a10d562e07f4e90e841274e21a57';

export function getAllOAuthOverrides(): Partial<Record<OAuthServiceId, ServiceConfigOverride>> {
  try {
    const raw = localStorage.getItem(OAUTH_OVERRIDES_KEY);
    const parsed: Partial<Record<OAuthServiceId, ServiceConfigOverride>> = raw ? JSON.parse(raw) : {};
    if (parsed.simkl?.clientId?.trim() === LEGACY_BINGECAT_SIMKL_ID) {
      parsed.simkl = { ...parsed.simkl, clientId: '' };
      localStorage.setItem(OAUTH_OVERRIDES_KEY, JSON.stringify(parsed));
    }
    return parsed;
  } catch {
    return {};
  }
}

export function saveServiceOverride(service: OAuthServiceId, override: ServiceConfigOverride) {
  const all = getAllOAuthOverrides();
  all[service] = { ...all[service], ...override };
  localStorage.setItem(OAUTH_OVERRIDES_KEY, JSON.stringify(all));
}

export function getEffectiveServiceConfig(service: OAuthServiceId) {
  const base = OAUTH_CONFIG[service];
  const ov = getAllOAuthOverrides()[service] || {};
  return {
    clientId: (ov.clientId?.trim() ? ov.clientId : base.clientId || '').trim(),
    clientSecret: (ov.clientSecret?.trim() ? ov.clientSecret : base.clientSecret || '').trim(),
    authorizeUrl: (ov.authorizeUrl || base.authorizeUrl).trim(),
    tokenUrl: (ov.tokenUrl || base.tokenUrl).trim(),
    deviceCodeUrl: (ov.deviceCodeUrl || base.deviceCodeUrl).trim(),
    deviceTokenUrl: (ov.deviceTokenUrl || base.deviceTokenUrl).trim(),
    redirectUri: (ov.redirectUri || base.redirectUri).trim(),
  };
}

export interface DebugLogEntry {
  id: string;
  timestamp: string;
  method: string;
  url: string;
  status: number;
  requestBody?: any;
  responseBody?: any;
  error?: string;
}

const DEBUG_LOGS_KEY = 'pineapple_accounts_debug_logs';

function maskSensitiveData(value: any): any {
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(maskSensitiveData);
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(value)) {
    if (/secret|token|password|authorization|code_verifier/i.test(k)) {
      out[k] = typeof v === 'string' && v.length > 6 ? `${v.slice(0, 3)}***[MASKED]` : '[MASKED]';
    } else if (typeof v === 'object' && v !== null) {
      out[k] = maskSensitiveData(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export function getDebugLogs(): DebugLogEntry[] {
  try {
    const raw = localStorage.getItem(DEBUG_LOGS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function clearDebugLogs() {
  localStorage.removeItem(DEBUG_LOGS_KEY);
}

export function logRequest(entry: Omit<DebugLogEntry, 'id' | 'timestamp'>) {
  try {
    const logs = getDebugLogs();
    const maskedUrl = entry.url.replace(/([?&](?:client_secret|access_token|refresh_token|code|client_id)=)[^&]+/gi, '$1[MASKED]');
    const newEntry: DebugLogEntry = {
      id: Math.random().toString(36).substring(2, 9),
      timestamp: new Date().toISOString(),
      ...entry,
      url: maskedUrl,
      requestBody: maskSensitiveData(entry.requestBody),
      responseBody: maskSensitiveData(entry.responseBody),
    };
    const updated = [newEntry, ...logs].slice(0, 20);
    localStorage.setItem(DEBUG_LOGS_KEY, JSON.stringify(updated));
  } catch (e) {
    console.error('Failed to write debug log:', e);
  }
}

export class HttpServiceError extends Error {
  status: number;
  body: any;
  constructor(message: string, status: number, body: any) {
    super(message);
    this.name = 'HttpServiceError';
    this.status = status;
    this.body = body;
  }
}

export async function universalHttp(
  url: string,
  options: RequestInit = {}
): Promise<{ status: number; ok: boolean; data: any; rawText: string }> {
  const method = (options.method || 'GET').toUpperCase();
  const headers: Record<string, string> = {};
  if (options.headers) {
    if (options.headers instanceof Headers) {
      options.headers.forEach((v, k) => { headers[k] = v; });
    } else if (Array.isArray(options.headers)) {
      options.headers.forEach(([k, v]) => { headers[k] = v; });
    } else {
      Object.assign(headers, options.headers);
    }
  }

  let parsedBody: any = undefined;
  if (options.body !== undefined) {
    if (typeof options.body === 'string') {
      try {
        parsedBody = JSON.parse(options.body);
      } catch {
        parsedBody = options.body;
      }
    } else {
      parsedBody = options.body;
    }
  }

  const isNative =
    typeof Capacitor !== 'undefined' &&
    typeof Capacitor.isNativePlatform === 'function' &&
    Capacitor.isNativePlatform();

  let status = 0;
  let ok = false;
  let data: any = null;
  let rawText = '';

  try {
    if (isNative) {
      const capOptions: any = {
        method,
        url,
        headers,
      };
      if (method !== 'GET' && parsedBody !== undefined) {
        capOptions.data = parsedBody;
      }
      const res = await CapacitorHttp.request(capOptions);
      status = res.status;
      ok = status >= 200 && status < 300;
      data = res.data;
      rawText = typeof res.data === 'string' ? res.data : JSON.stringify(res.data);
    } else {
      const fetchOptions: RequestInit = {
        method,
        headers,
      };
      if (method !== 'GET' && options.body !== undefined) {
        fetchOptions.body = options.body;
      }
      try {
        const res = await fetch(url, fetchOptions);
        status = res.status;
        ok = res.ok;
        rawText = await res.text();
        try {
          data = JSON.parse(rawText);
        } catch {
          data = rawText;
        }
      } catch (directErr) {
        // Fallback through local server proxy in browser preview when upstream lacks CORS headers (e.g. api.wetrakr.com)
        const proxyRes = await apiFetch('/api/accounts/http-proxy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getOwnerAuthHeader() },
          body: JSON.stringify({
            url,
            method,
            headers,
            body: method !== 'GET' ? options.body : undefined,
          }),
        });
        if (!proxyRes.ok) {
          throw directErr;
        }
        const proxyJson = await proxyRes.json();
        status = proxyJson.status;
        ok = proxyJson.ok;
        rawText = proxyJson.rawText || '';
        data = proxyJson.data;
      }
    }

    logRequest({
      method,
      url,
      status,
      requestBody: parsedBody,
      responseBody: data,
    });

    return { status, ok, data, rawText };
  } catch (err: any) {
    const rawMsg = err?.message || String(err);
    const errorMsg =
      !isNative && /failed to fetch|networkerror|cors/i.test(rawMsg)
        ? `${rawMsg} (Browser CORS or network block — works natively via CapacitorHttp on Android APK)`
        : rawMsg;

    logRequest({
      method,
      url,
      status: status || 0,
      requestBody: parsedBody,
      responseBody: { error: errorMsg },
      error: errorMsg,
    });
    console.error(`[UniversalHttp Error] ${method} ${url}:`, err);
    throw new HttpServiceError(errorMsg, status || 0, { error: errorMsg });
  }
}

export interface StoredTokenData {
  access_token?: string;
  refresh_token?: string;
  expires_at?: number;
  username?: string;
  connected_at?: string;
}

export function getTokenData(service: OAuthServiceId): StoredTokenData {
  try {
    const raw = localStorage.getItem(`pineapple_token_${service}`);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveTokenData(service: OAuthServiceId, data: StoredTokenData) {
  const existing = getTokenData(service);
  const merged = {
    ...existing,
    ...data,
    connected_at: existing.connected_at || new Date().toISOString(),
  };
  localStorage.setItem(`pineapple_token_${service}`, JSON.stringify(merged));
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(WETRAKR_AUTH_CHANGED_EVENT, { detail: { service, connected: Boolean(merged.access_token) } }));
  }
}

export function clearTokenData(service: OAuthServiceId) {
  localStorage.removeItem(`pineapple_token_${service}`);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(WETRAKR_AUTH_CHANGED_EVENT, { detail: { service, connected: false } }));
  }
}

export function isPlaceholderKey(val: string): boolean {
  return !val || !val.trim() || val.trim().startsWith('YOUR_');
}

export interface DeviceCodeResult {
  device_code: string;
  user_code: string;
  verification_url: string;
  expires_in: number;
  interval: number;
  isLegacySimklPin?: boolean;
}

// --- TRAKT DEVICE FLOW ---
export async function requestTraktDeviceCode(): Promise<DeviceCodeResult> {
  const cfg = getEffectiveServiceConfig('trakt');
  const res = await universalHttp(cfg.deviceCodeUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'trakt-api-version': '2',
      'trakt-api-key': cfg.clientId,
    },
    body: JSON.stringify({ client_id: cfg.clientId }),
  });

  if (!res.ok) {
    throw new HttpServiceError(
      `HTTP ${res.status}: ${res.rawText || JSON.stringify(res.data)}`,
      res.status,
      res.data
    );
  }

  return {
    device_code: res.data.device_code,
    user_code: res.data.user_code,
    verification_url: res.data.verification_url || 'https://auth.trakt.tv/activate',
    expires_in: res.data.expires_in || 600,
    interval: res.data.interval || 5,
  };
}

export async function pollTraktDeviceToken(deviceCode: string) {
  const cfg = getEffectiveServiceConfig('trakt');
  return universalHttp(cfg.deviceTokenUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'trakt-api-version': '2',
      'trakt-api-key': cfg.clientId,
    },
    body: JSON.stringify({
      code: deviceCode,
      client_id: cfg.clientId,
      ...(isPlaceholderKey(cfg.clientSecret) ? {} : { client_secret: cfg.clientSecret }),
    }),
  });
}

export async function prepareTraktPkceUrl(): Promise<string> {
  const cfg = getEffectiveServiceConfig('trakt');
  const { verifier, challenge } = await generatePkcePair();
  localStorage.setItem('pineapple_trakt_verifier', verifier);

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  });
  return `${cfg.authorizeUrl}?${params.toString()}`;
}

export function extractAuthCode(input: string): string {
  const trimmed = input.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const codeParam = parsed.searchParams.get('code');
      if (codeParam) return codeParam.trim();
    } catch {
      // fall through
    }
  }
  const match = trimmed.match(/[?&]code=([^&]+)/i);
  if (match && match[1]) {
    return decodeURIComponent(match[1]).trim();
  }
  return trimmed;
}

export async function exchangeTraktPkceCode(rawCodeOrUrl: string) {
  const cfg = getEffectiveServiceConfig('trakt');
  const code = extractAuthCode(rawCodeOrUrl);
  const verifier = localStorage.getItem('pineapple_trakt_verifier') || '';
  if (!verifier) {
    throw new HttpServiceError('Missing PKCE code_verifier. Click "Open Trakt Sign-In" again.', 400, null);
  }

  const res = await universalHttp(cfg.tokenUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'trakt-api-version': '2',
      'trakt-api-key': cfg.clientId,
    },
    body: JSON.stringify({
      code,
      client_id: cfg.clientId,
      ...(isPlaceholderKey(cfg.clientSecret) ? {} : { client_secret: cfg.clientSecret }),
      redirect_uri: cfg.redirectUri,
      grant_type: 'authorization_code',
      code_verifier: verifier,
    }),
  });

  if (!res.ok) {
    throw new HttpServiceError(
      `HTTP ${res.status}: ${res.rawText || JSON.stringify(res.data)}`,
      res.status,
      res.data
    );
  }
  localStorage.removeItem('pineapple_trakt_verifier');
  return res.data;
}

export async function refreshTraktTokenIfNeeded(): Promise<string | undefined> {
  const cfg = getEffectiveServiceConfig('trakt');
  const token = getTokenData('trakt');
  if (!token.access_token) return undefined;
  if (token.expires_at && token.refresh_token && Date.now() > token.expires_at - 5 * 60 * 1000) {
    const res = await universalHttp(cfg.tokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'trakt-api-version': '2',
        'trakt-api-key': cfg.clientId,
      },
      body: JSON.stringify({
        refresh_token: token.refresh_token,
        client_id: cfg.clientId,
        ...(isPlaceholderKey(cfg.clientSecret) ? {} : { client_secret: cfg.clientSecret }),
        redirect_uri: cfg.redirectUri,
        grant_type: 'refresh_token',
      }),
    });
    if (res.ok && res.data?.access_token) {
      const expiresAt = Date.now() + (res.data.expires_in || 7776000) * 1000;
      saveTokenData('trakt', {
        access_token: res.data.access_token,
        refresh_token: res.data.refresh_token || token.refresh_token,
        expires_at: expiresAt,
      });
      return res.data.access_token;
    }
  }
  return token.access_token;
}

export async function fetchTraktUser(accessToken?: string) {
  const cfg = getEffectiveServiceConfig('trakt');
  const token = accessToken || (await refreshTraktTokenIfNeeded());
  if (!token) throw new HttpServiceError('No Trakt access token found.', 401, null);

  const res = await universalHttp('https://api.trakt.tv/users/settings', {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      'trakt-api-version': '2',
      'trakt-api-key': cfg.clientId,
      'Authorization': `Bearer ${token}`,
    },
  });
  if (!res.ok) {
    throw new HttpServiceError(
      `HTTP ${res.status}: ${res.rawText || JSON.stringify(res.data)}`,
      res.status,
      res.data
    );
  }
  return res.data;
}

// --- SIMKL OAUTH2 DEVICE / LEGACY PIN FLOW ---
export async function requestSimklDeviceCode(): Promise<DeviceCodeResult> {
  const cfg = getEffectiveServiceConfig('simkl');
  const res = await universalHttp(cfg.deviceCodeUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: cfg.clientId }),
  });

  if (res.ok && res.data?.device_code) {
    return {
      device_code: res.data.device_code,
      user_code: res.data.user_code,
      verification_url: res.data.verification_uri_complete || res.data.verification_uri || 'https://simkl.com/pin',
      expires_in: res.data.expires_in || 900,
      interval: res.data.interval || 5,
      isLegacySimklPin: false,
    };
  }

  // Fallback for legacy Simkl V1 client IDs if V2 device endpoint says V1
  if (res.status === 400 && /\/oauth\/pin/i.test(res.rawText)) {
    const pinRes = await universalHttp(
      `https://api.simkl.com/oauth/pin?client_id=${encodeURIComponent(cfg.clientId)}`,
      { method: 'GET' }
    );
    if (!pinRes.ok) {
      throw new HttpServiceError(
        `HTTP ${pinRes.status}: ${pinRes.rawText || JSON.stringify(pinRes.data)}`,
        pinRes.status,
        pinRes.data
      );
    }
    return {
      device_code: pinRes.data.user_code,
      user_code: pinRes.data.user_code,
      verification_url: pinRes.data.verification_url || 'https://simkl.com/pin',
      expires_in: pinRes.data.expires_in || 900,
      interval: pinRes.data.interval || 5,
      isLegacySimklPin: true,
    };
  }

  throw new HttpServiceError(
    `HTTP ${res.status}: ${res.rawText || JSON.stringify(res.data)}`,
    res.status,
    res.data
  );
}

export async function pollSimklDeviceToken(deviceCode: string, isLegacyPin = false) {
  const cfg = getEffectiveServiceConfig('simkl');
  if (isLegacyPin) {
    return universalHttp(
      `https://api.simkl.com/oauth/pin/${encodeURIComponent(deviceCode)}?client_id=${encodeURIComponent(cfg.clientId)}`,
      { method: 'GET' }
    );
  }
  const payload: Record<string, string> = {
    grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
    client_id: cfg.clientId,
    device_code: deviceCode,
  };
  if (!isPlaceholderKey(cfg.clientSecret)) {
    payload.client_secret = cfg.clientSecret;
  }
  return universalHttp('/api/simkl/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getOwnerAuthHeader() },
    body: JSON.stringify(payload),
  });
}

export async function fetchSimklUser(accessToken: string) {
  const cfg = getEffectiveServiceConfig('simkl');
  const res = await universalHttp('https://api.simkl.com/users/settings', {
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'simkl-api-key': cfg.clientId,
      'Content-Type': 'application/json',
    },
  });
  if (!res.ok) {
    throw new HttpServiceError(
      `HTTP ${res.status}: ${res.rawText || JSON.stringify(res.data)}`,
      res.status,
      res.data
    );
  }
  return res.data;
}

// --- WETRAKR DEVICE FLOW & PKCE ---
async function wetrakrWebProxyRequest(
  path: string,
  options: { method: 'GET' | 'POST'; headers?: Record<string, string>; body?: string }
) {
  const res = await apiFetch(path, {
    method: options.method,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
    body: options.body,
  });
  const rawText = await res.text();
  let data: any = rawText;
  try {
    data = JSON.parse(rawText);
  } catch {
    data = rawText;
  }
  logRequest({
    method: options.method,
    url: path,
    status: res.status,
    requestBody: options.body ? (() => { try { return JSON.parse(options.body); } catch { return options.body; } })() : undefined,
    responseBody: data,
  });
  return { status: res.status, ok: res.ok, data, rawText };
}

export async function requestWetrakrDeviceCode(): Promise<DeviceCodeResult> {
  const cfg = getEffectiveServiceConfig('wetrakr');
  const isDefaultEndpoint = cfg.deviceCodeUrl === OAUTH_CONFIG.wetrakr.deviceCodeUrl;
  const body = JSON.stringify({ client_id: cfg.clientId });
  const res =
    !Capacitor.isNativePlatform() && isDefaultEndpoint
      ? await wetrakrWebProxyRequest('/api/wetrakr/oauth/device-code', { method: 'POST', body })
      : await universalHttp(cfg.deviceCodeUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
        });

  if (!res.ok) {
    throw new HttpServiceError(
      `HTTP ${res.status}: ${res.rawText || JSON.stringify(res.data)}`,
      res.status,
      res.data
    );
  }

  return {
    device_code: res.data.device_code,
    user_code: res.data.user_code,
    verification_url: res.data.verification_url || 'https://wetrakr.com/activate',
    expires_in: res.data.expires_in || 600,
    interval: res.data.interval || 5,
  };
}

export async function pollWetrakrDeviceToken(deviceCode: string) {
  const cfg = getEffectiveServiceConfig('wetrakr');
  const isDefaultEndpoint = cfg.deviceTokenUrl === OAUTH_CONFIG.wetrakr.deviceTokenUrl;
  const body = JSON.stringify({
    client_id: cfg.clientId,
    ...(isPlaceholderKey(cfg.clientSecret) ? {} : { client_secret: cfg.clientSecret }),
    device_code: deviceCode,
  });
  if (!Capacitor.isNativePlatform() && isDefaultEndpoint) {
    return wetrakrWebProxyRequest('/api/wetrakr/oauth/device-token', { method: 'POST', body });
  }
  return universalHttp(cfg.deviceTokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  });
}

export async function fetchWetrakrUser(accessToken: string) {
  const cfg = getEffectiveServiceConfig('wetrakr');
  const apiKeyHeader: Record<string, string> = cfg.clientId ? { 'wetrakr-api-key': cfg.clientId } : {};
  const res = !Capacitor.isNativePlatform()
    ? await wetrakrWebProxyRequest('/api/wetrakr/oauth/user', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          ...apiKeyHeader,
        },
      })
    : await universalHttp('https://api.wetrakr.com/user', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          ...apiKeyHeader,
          'Content-Type': 'application/json',
        },
      });
  if (!res.ok) {
    throw new HttpServiceError(
      `HTTP ${res.status}: ${res.rawText || JSON.stringify(res.data)}`,
      res.status,
      res.data
    );
  }
  return res.data;
}

// --- LEGACY/OPTIONAL CODE EXCHANGE HELPERS (kept if manual code paste is used) ---
export async function generatePkcePair(): Promise<{ verifier: string; challenge: string }> {
  const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
  let verifier = '';
  const cryptoObj = window.crypto || (window as any).msCrypto;
  const array = new Uint8Array(64);
  cryptoObj.getRandomValues(array);
  for (let i = 0; i < 64; i++) {
    verifier += possible[array[i] % possible.length];
  }

  const encoder = new TextEncoder();
  const data = encoder.encode(verifier);
  const digest = await cryptoObj.subtle.digest('SHA-256', data);

  const base64 = btoa(String.fromCharCode(...new Uint8Array(digest)));
  const challenge = base64
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  return { verifier, challenge };
}

export async function exchangeWetrakrCode(code: string) {
  const cfg = getEffectiveServiceConfig('wetrakr');
  const verifier = localStorage.getItem('pineapple_wetrakr_verifier') || '';

  const res = await universalHttp(cfg.tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      grant_type: 'authorization_code',
      code: code.trim(),
      client_id: cfg.clientId,
      ...(isPlaceholderKey(cfg.clientSecret) ? {} : { client_secret: cfg.clientSecret }),
      redirect_uri: cfg.redirectUri,
      code_verifier: verifier,
    }),
  });

  if (!res.ok) {
    throw new HttpServiceError(
      `HTTP ${res.status}: ${res.rawText || JSON.stringify(res.data)}`,
      res.status,
      res.data
    );
  }
  return res.data;
}
