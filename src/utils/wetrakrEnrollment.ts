export const WETRAKR_AUTH_CHANGED_EVENT = 'pineapple:tracker-auth-changed';

export interface WetrakrTokenLike {
  access_token?: string;
  refresh_token?: string;
  expires_at?: number;
  username?: string;
  connected_at?: string;
}

export interface WetrakrEnrollmentSettingsLike {
  requireWetrakrEnrollment?: boolean;
}

export function isWetrakrTokenValid(
  token: WetrakrTokenLike | null | undefined,
  now: number = Date.now()
): boolean {
  if (!token || typeof token.access_token !== 'string') return false;
  if (token.access_token.trim().length === 0) return false;
  if (typeof token.expires_at === 'number' && Number.isFinite(token.expires_at)) {
    return token.expires_at > now;
  }
  return true;
}

export function isWetrakrEnrollmentRequired(
  settings?: WetrakrEnrollmentSettingsLike | null
): boolean {
  if (!settings) return true;
  return settings.requireWetrakrEnrollment !== false;
}

export function shouldShowWetrakrEnrollmentGate(params: {
  token: WetrakrTokenLike | null | undefined;
  settings?: WetrakrEnrollmentSettingsLike | null;
  now?: number;
}): boolean {
  if (!isWetrakrEnrollmentRequired(params.settings)) return false;
  return !isWetrakrTokenValid(params.token, params.now);
}

export function formatEnrollmentCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function classifyWetrakrOAuthError(status: number, rawText?: string): string {
  const text = String(rawText || '').trim();
  if (status === 429) {
    return 'Too many activation attempts. Please wait a few minutes and try again.';
  }
  if (status === 404) {
    return 'Activation code is no longer valid. Request a new code.';
  }
  if (status === 410 || /expired_token/i.test(text)) {
    return 'Your activation code expired. Request a new code.';
  }
  if (status === 418 || /access_denied/i.test(text)) {
    return 'WeTrakr enrollment was denied. Connect your account to continue.';
  }
  if (status === 401) {
    return 'WeTrakr rejected the authorization request. Please try again.';
  }
  if (status === 0) {
    return 'Could not reach WeTrakr. Check your connection and try again.';
  }
  return text ? `WeTrakr returned HTTP ${status}: ${text}` : `WeTrakr returned HTTP ${status}.`;
}
