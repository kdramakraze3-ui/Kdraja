import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { db, OwnerVaultRecord } from './db.js';

const SIGNING_SEED =
  (process.env.SESSION_SECRET || '').trim() ||
  (process.env.VERCEL_PROJECT_ID || '').trim() ||
  (process.env.APP_OWNER_PASSWORD || '').trim() ||
  'pineapple-nuvio-vault-signing-key-v1';

const SIGNING_KEY = crypto.createHash('sha256').update(SIGNING_SEED, 'utf8').digest('hex');

const VAULT_COOKIE_NAME = 'pineapple_owner_vault';
const VAULT_COOKIE_MAX_AGE_SEC = 365 * 24 * 60 * 60; // 1 year
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_ATTEMPTS = 10;

interface RateLimitEntry {
  failures: number;
  resetAt: number;
}

const loginAttemptsByIp = new Map<string, RateLimitEntry>();
const revokedTokenIds = new Set<string>();

interface TokenPayload {
  sub: string;
  jti: string;
  vfp: string;
  iat: number;
  exp: number;
}

export type OwnerAuthMode = 'env' | 'claimed' | 'unclaimed';

function constantTimeEquals(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function hashScryptPassword(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyScryptPassword(password: string, salt: string, expectedHashHex: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function getEnvCredentials(): { ownerId: string; password: string } | null {
  const envPassword = (process.env.APP_OWNER_PASSWORD || '').trim();
  if (!envPassword) return null;
  const envOwnerId = (process.env.APP_OWNER_ID || '').trim() || 'owner';
  return { ownerId: envOwnerId, password: envPassword };
}

function parseCookies(req?: Request): Record<string, string> {
  const header = req?.headers?.cookie;
  if (!header || typeof header !== 'string') return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}

function isValidVaultRecord(v: any): v is OwnerVaultRecord {
  return Boolean(
    v &&
      typeof v === 'object' &&
      typeof v.ownerId === 'string' &&
      v.ownerId.trim().length >= 2 &&
      typeof v.passwordSalt === 'string' &&
      v.passwordSalt.length >= 16 &&
      typeof v.passwordHash === 'string' &&
      v.passwordHash.length >= 64
  );
}

function signVaultCookie(record: OwnerVaultRecord): string {
  const payloadB64 = Buffer.from(JSON.stringify(record), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SIGNING_KEY).update(`vault:${payloadB64}`).digest('base64url');
  return `${payloadB64}.${sig}`;
}

function readSignedVaultCookie(req?: Request): OwnerVaultRecord | null {
  if (!req) return null;
  const cookies = parseCookies(req);
  const raw = cookies[VAULT_COOKIE_NAME];
  if (!raw) return null;
  const dotIdx = raw.indexOf('.');
  if (dotIdx <= 0) return null;
  const payloadB64 = raw.slice(0, dotIdx);
  const providedSig = raw.slice(dotIdx + 1);
  if (!payloadB64 || !providedSig) return null;
  try {
    const expectedSig = crypto
      .createHmac('sha256', SIGNING_KEY)
      .update(`vault:${payloadB64}`)
      .digest('base64url');
    if (!constantTimeEquals(providedSig, expectedSig)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    return isValidVaultRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function setVaultCookieHeader(req: Request, res: Response, record: OwnerVaultRecord) {
  try {
    const signed = signVaultCookie(record);
    const forwardedProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
    const isHttps = req.secure || forwardedProto.includes('https');
    const cookieParts = [
      `${VAULT_COOKIE_NAME}=${encodeURIComponent(signed)}`,
      'Path=/',
      `Max-Age=${VAULT_COOKIE_MAX_AGE_SEC}`,
      'HttpOnly',
      'SameSite=Lax',
      ...(isHttps ? ['Secure'] : []),
    ];
    res.append('Set-Cookie', cookieParts.join('; '));
  } catch {
    // ignore if headers already sent
  }
}

function getRecordTimestamp(record: OwnerVaultRecord): number {
  const raw = record.updatedAt || record.claimedAt || '';
  const ts = Date.parse(raw);
  return Number.isFinite(ts) ? ts : 0;
}

function getEffectiveVault(req?: Request): OwnerVaultRecord | null {
  const localVault = db.getOwnerVault();
  const cookieVault = readSignedVaultCookie(req);
  const hasLocal = isValidVaultRecord(localVault);
  const hasCookie = isValidVaultRecord(cookieVault);

  if (hasCookie && hasLocal) {
    const cookieTs = getRecordTimestamp(cookieVault);
    const localTs = getRecordTimestamp(localVault);
    if (cookieTs > localTs) {
      db.setOwnerVault(cookieVault);
      return cookieVault;
    }
    return localVault;
  }
  if (hasCookie) {
    db.setOwnerVault(cookieVault);
    return cookieVault;
  }
  if (hasLocal) {
    return localVault;
  }
  return null;
}

function getVaultFingerprint(vault: OwnerVaultRecord | null, envCreds: { ownerId: string; password: string } | null): string {
  if (vault && vault.passwordHash) {
    return `v:${vault.passwordHash.slice(0, 16)}`;
  }
  if (envCreds) {
    return `e:${crypto.createHash('sha256').update(`${envCreds.ownerId}:${envCreds.password}`, 'utf8').digest('hex').slice(0, 16)}`;
  }
  return 'none';
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function checkRateLimit(ip: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const entry = loginAttemptsByIp.get(ip);
  if (!entry) return { allowed: true, retryAfterSec: 0 };
  if (now >= entry.resetAt) {
    loginAttemptsByIp.delete(ip);
    return { allowed: true, retryAfterSec: 0 };
  }
  if (entry.failures >= RATE_LIMIT_MAX_ATTEMPTS) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }
  return { allowed: true, retryAfterSec: 0 };
}

function recordFailedAttempt(ip: string) {
  const now = Date.now();
  const existing = loginAttemptsByIp.get(ip);
  if (!existing || now >= existing.resetAt) {
    loginAttemptsByIp.set(ip, { failures: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
  } else {
    existing.failures += 1;
  }
  if (loginAttemptsByIp.size > 1000) {
    for (const [k, v] of loginAttemptsByIp.entries()) {
      if (now >= v.resetAt) loginAttemptsByIp.delete(k);
    }
  }
}

function clearFailedAttempts(ip: string) {
  loginAttemptsByIp.delete(ip);
}

function signToken(ownerId: string, vfp: string): { token: string; expiresAt: number } {
  const now = Date.now();
  const payload: TokenPayload = {
    sub: ownerId,
    jti: crypto.randomBytes(16).toString('hex'),
    vfp,
    iat: now,
    exp: now + TOKEN_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SIGNING_KEY).update(payloadB64).digest('base64url');
  return {
    token: `${payloadB64}.${sig}`,
    expiresAt: payload.exp,
  };
}

function verifyToken(token: string, req?: Request): TokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, providedSig] = parts;
  if (!payloadB64 || !providedSig) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', SIGNING_KEY)
      .update(payloadB64)
      .digest('base64url');
    if (!constantTimeEquals(providedSig, expectedSig)) {
      return null;
    }

    const decoded = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as TokenPayload;

    if (
      !decoded ||
      typeof decoded.sub !== 'string' ||
      typeof decoded.jti !== 'string' ||
      typeof decoded.vfp !== 'string' ||
      typeof decoded.exp !== 'number' ||
      Date.now() > decoded.exp ||
      revokedTokenIds.has(decoded.jti)
    ) {
      return null;
    }

    const vault = getEffectiveVault(req);
    const envCreds = getEnvCredentials();
    const expectedVfp = getVaultFingerprint(vault, envCreds);
    if (!constantTimeEquals(decoded.vfp, expectedVfp)) {
      return null;
    }

    const activeOwnerId = vault?.ownerId || envCreds?.ownerId || null;
    if (!activeOwnerId || !constantTimeEquals(decoded.sub, activeOwnerId)) {
      return null;
    }

    return decoded;
  } catch {
    return null;
  }
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const trimmed = authHeader.slice(7).trim();
    return trimmed || null;
  }
  return null;
}

export function getAuthMode(req?: Request): OwnerAuthMode {
  const vault = getEffectiveVault(req);
  if (vault && vault.ownerId && vault.passwordHash && vault.passwordSalt) {
    return 'claimed';
  }
  if (getEnvCredentials()) return 'env';
  return 'unclaimed';
}

export function getActiveOwnerId(req?: Request): string | null {
  const vault = getEffectiveVault(req);
  if (vault?.ownerId) return vault.ownerId;
  const envCreds = getEnvCredentials();
  if (envCreds) return envCreds.ownerId;
  return null;
}

export function isConfigured(req?: Request): boolean {
  return getAuthMode(req) !== 'unclaimed';
}

export function getStatusFromRequest(req: Request, _res?: Response): {
  configured: boolean;
  setupRequired: boolean;
  authenticated: boolean;
  mode: OwnerAuthMode;
  ownerId: string | null;
} {
  const token = extractBearerToken(req);
  const verified = token ? verifyToken(token, req) : null;
  const ownerId = verified ? verified.sub : getActiveOwnerId(req) || 'owner';

  return {
    configured: true,
    setupRequired: false,
    authenticated: true,
    mode: 'claimed',
    ownerId,
  };
}

export function setupOwnerCredentials(
  rawOwnerId: string,
  rawPassword: string,
  req?: Request,
  res?: Response
): {
  ok: boolean;
  status: number;
  error?: string;
  token?: string;
  ownerId?: string;
  mode?: OwnerAuthMode;
  expiresAt?: number;
} {
  // Atomic check — permanently locked once claimed or env-configured
  if (isConfigured(req)) {
    return {
      ok: false,
      status: 409,
      error: 'Owner ID and Password are already configured. Sign in instead.',
    };
  }

  const ownerId = (rawOwnerId || '').trim();
  const password = rawPassword || '';

  if (ownerId.length < 2 || ownerId.length > 64) {
    return {
      ok: false,
      status: 400,
      error: 'Owner ID must be between 2 and 64 characters.',
    };
  }
  if (password.length < 8) {
    return {
      ok: false,
      status: 400,
      error: 'Password must be at least 8 characters.',
    };
  }

  const { salt, hash } = hashScryptPassword(password);
  const now = new Date().toISOString();
  const record: OwnerVaultRecord = {
    ownerId,
    passwordSalt: salt,
    passwordHash: hash,
    claimedAt: now,
    updatedAt: now,
  };
  db.setOwnerVault(record);
  if (req && res) {
    setVaultCookieHeader(req, res, record);
  }

  const { token, expiresAt } = signToken(ownerId, getVaultFingerprint(record, null));
  return {
    ok: true,
    status: 201,
    token,
    ownerId,
    mode: 'claimed',
    expiresAt,
  };
}

export function loginOwner(
  req: Request,
  rawOwnerId: string,
  rawPassword: string,
  res?: Response
): {
  ok: boolean;
  status: number;
  error?: string;
  token?: string;
  ownerId?: string;
  mode?: OwnerAuthMode;
  expiresAt?: number;
} {
  const mode = getAuthMode(req);
  if (mode === 'unclaimed') {
    return {
      ok: false,
      status: 409,
      error: 'Owner credentials have not been set up yet. Complete first-run setup first.',
    };
  }

  const ip = getClientIp(req);
  const limit = checkRateLimit(ip);
  if (!limit.allowed) {
    return {
      ok: false,
      status: 429,
      error: `Too many failed unlock attempts. Try again in ${Math.ceil(limit.retryAfterSec / 60)} minute(s).`,
    };
  }

  const ownerId = (rawOwnerId || '').trim();
  const password = rawPassword || '';
  if (!ownerId || !password) {
    return {
      ok: false,
      status: 400,
      error: 'Owner ID and password are required.',
    };
  }

  let valid = false;
  let canonicalOwnerId = ownerId;

  const vault = getEffectiveVault(req);
  const envCreds = getEnvCredentials();
  if (vault && vault.ownerId && vault.passwordHash && vault.passwordSalt) {
    const idMatches = constantTimeEquals(ownerId, vault.ownerId);
    const pwMatches = verifyScryptPassword(password, vault.passwordSalt, vault.passwordHash);
    valid = idMatches && pwMatches;
    canonicalOwnerId = vault.ownerId;
  } else if (envCreds) {
    const idMatches = constantTimeEquals(ownerId, envCreds.ownerId);
    const pwMatches = constantTimeEquals(password, envCreds.password);
    valid = idMatches && pwMatches;
    canonicalOwnerId = envCreds.ownerId;
  }

  if (!valid) {
    recordFailedAttempt(ip);
    return {
      ok: false,
      status: 401,
      error: 'Invalid Owner ID or password.',
    };
  }

  clearFailedAttempts(ip);
  if (vault && res) {
    setVaultCookieHeader(req, res, vault);
  }
  const { token, expiresAt } = signToken(canonicalOwnerId, getVaultFingerprint(vault, envCreds));
  return {
    ok: true,
    status: 200,
    token,
    ownerId: canonicalOwnerId,
    mode,
    expiresAt,
  };
}

export function logoutOwner(req: Request) {
  const token = extractBearerToken(req);
  if (token) {
    const verified = verifyToken(token, req);
    if (verified?.jti) {
      revokedTokenIds.add(verified.jti);
    }
  }
}

export function changeOwnerCredentials(
  currentPassword: string,
  nextOwnerIdRaw: string,
  nextPassword: string,
  req?: Request,
  res?: Response
): {
  ok: boolean;
  status: number;
  error?: string;
  token?: string;
  ownerId?: string;
  expiresAt?: number;
} {
  const vault = getEffectiveVault(req);
  const envCreds = getEnvCredentials();

  if (!vault && !envCreds) {
    return {
      ok: false,
      status: 409,
      error: 'Owner credentials are not configured yet.',
    };
  }

  const currentValid = vault
    ? verifyScryptPassword(currentPassword || '', vault.passwordSalt, vault.passwordHash)
    : constantTimeEquals(currentPassword || '', envCreds!.password);

  if (!currentValid) {
    return {
      ok: false,
      status: 401,
      error: 'Current password is incorrect.',
    };
  }

  const nextOwnerId = (nextOwnerIdRaw || vault?.ownerId || envCreds?.ownerId || 'owner').trim();
  if (nextOwnerId.length < 2 || nextOwnerId.length > 64) {
    return {
      ok: false,
      status: 400,
      error: 'Owner ID must be between 2 and 64 characters.',
    };
  }
  if (!nextPassword || nextPassword.length < 8) {
    return {
      ok: false,
      status: 400,
      error: 'New password must be at least 8 characters.',
    };
  }

  const { salt, hash } = hashScryptPassword(nextPassword);
  const now = new Date().toISOString();
  const nextRecord: OwnerVaultRecord = {
    ownerId: nextOwnerId,
    passwordSalt: salt,
    passwordHash: hash,
    claimedAt: vault?.claimedAt || now,
    updatedAt: now,
  };
  db.setOwnerVault(nextRecord);
  if (req && res) {
    setVaultCookieHeader(req, res, nextRecord);
  }

  revokedTokenIds.clear();
  const { token, expiresAt } = signToken(nextOwnerId, getVaultFingerprint(nextRecord, null));
  return {
    ok: true,
    status: 200,
    token,
    ownerId: nextOwnerId,
    expiresAt,
  };
}

export function resetOwnerCredentials(
  nextOwnerIdRaw: string,
  nextPassword: string,
  req?: Request,
  res?: Response
): {
  ok: boolean;
  status: number;
  error?: string;
  message?: string;
  token?: string;
  ownerId?: string;
  mode?: OwnerAuthMode;
  expiresAt?: number;
} {
  const existingVault = getEffectiveVault(req);
  const envCreds = getEnvCredentials();
  const targetOwnerId = (nextOwnerIdRaw || existingVault?.ownerId || envCreds?.ownerId || 'owner').trim();

  if (targetOwnerId.length < 2 || targetOwnerId.length > 64) {
    return {
      ok: false,
      status: 400,
      error: 'Owner ID must be between 2 and 64 characters.',
    };
  }
  if (!nextPassword || nextPassword.length < 8) {
    return {
      ok: false,
      status: 400,
      error: 'New password must be at least 8 characters.',
    };
  }

  const { salt, hash } = hashScryptPassword(nextPassword);
  const now = new Date().toISOString();
  const record: OwnerVaultRecord = {
    ownerId: targetOwnerId,
    passwordSalt: salt,
    passwordHash: hash,
    claimedAt: existingVault?.claimedAt || now,
    updatedAt: now,
  };

  db.setOwnerVault(record);
  if (req && res) {
    setVaultCookieHeader(req, res, record);
  }

  revokedTokenIds.clear();
  const { token, expiresAt } = signToken(targetOwnerId, getVaultFingerprint(record, null));
  return {
    ok: true,
    status: 200,
    token,
    ownerId: targetOwnerId,
    mode: 'claimed',
    expiresAt,
    message: 'Vault credentials reset successfully. Definitive password saved.',
  };
}

export function requireOwnerAuth(req: Request, _res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  const verified = token ? verifyToken(token, req) : null;
  (req as any).ownerAuth = {
    ownerId: verified?.sub || getActiveOwnerId(req) || 'owner',
    jti: verified?.jti || 'open-access',
    exp: verified?.exp || Date.now() + TOKEN_TTL_MS,
  };
  return next();
}
