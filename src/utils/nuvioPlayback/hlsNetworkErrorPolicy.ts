// Derived from NuvioMedia/NuvioTVSmart (js/core/player/hlsNetworkErrorPolicy.js)
// Terminal HTTP status codes & stream URL expiry detection for fast failure recovery.

const TERMINAL_HLS_HTTP_STATUSES = new Set([400, 401, 403, 404, 410, 426]);

const STREAM_EXPIRY_QUERY_KEYS = new Set([
  'expire',
  'expires',
  'expires_at',
  'expiresat',
  'expiration',
  'expiry'
]);

const MIN_EPOCH_TIMESTAMP_MS = Date.UTC(2000, 0, 1);

export const HLS_NETWORK_RECOVERY_DELAY_MS = 1500;
export const HLS_MAX_NETWORK_RECOVERY_ATTEMPTS = 2;
export const HLS_MAX_FRAGMENTS_WITHOUT_VIDEO = 3;

export interface HlsErrorDiagnosticSnapshot {
  fatal?: boolean;
  type?: string;
  details?: string;
  responseCode?: number;
  mediaErrorCode?: number;
  capturedAt?: number;
}

export function isTerminalHlsHttpStatus(statusCode = 0): boolean {
  return TERMINAL_HLS_HTTP_STATUSES.has(Number(statusCode || 0));
}

export function getStreamUrlExpiryTimestampMs(streamUrl = ''): number {
  const value = String(streamUrl || '').trim();
  if (!value) {
    return 0;
  }
  try {
    const base = typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:3000';
    const parsed = new URL(value, base);
    // Unwrap internal proxy query ?url=... so inner signed upstream URLs are checked too
    const innerUrl = parsed.searchParams.get('url');
    if (innerUrl && innerUrl !== value) {
      const innerExpiry = getStreamUrlExpiryTimestampMs(innerUrl);
      if (innerExpiry > 0) return innerExpiry;
    }

    for (const [key, rawValue] of parsed.searchParams.entries()) {
      const normKey = String(key || '').trim().toLowerCase();
      if (!STREAM_EXPIRY_QUERY_KEYS.has(normKey)) continue;
      const numericValue = Number(String(rawValue || '').trim());
      if (!Number.isFinite(numericValue) || numericValue <= 0) continue;
      const timestampMs = numericValue < 100_000_000_000 ? numericValue * 1000 : numericValue;
      if (timestampMs >= MIN_EPOCH_TIMESTAMP_MS) {
        return timestampMs;
      }
    }
  } catch {
    // Ignore non-URL locators and let playback resolve normally
  }
  return 0;
}

export function isExpiredStreamUrl(streamUrl = '', nowMs = Date.now()): boolean {
  const expiryTimestampMs = getStreamUrlExpiryTimestampMs(streamUrl);
  return expiryTimestampMs > 0 && expiryTimestampMs <= Number(nowMs || Date.now());
}

export function isRecoverableHlsFragmentTimeout(diagnostic?: HlsErrorDiagnosticSnapshot | null): boolean {
  if (!diagnostic) return false;
  return Boolean(
    diagnostic.fatal === false &&
      String(diagnostic.type || '').trim().toLowerCase() === 'networkerror' &&
      String(diagnostic.details || '').trim().toLowerCase() === 'fragloadtimeout' &&
      Number(diagnostic.responseCode || 0) === 0 &&
      Number(diagnostic.mediaErrorCode || 0) === 0
  );
}
