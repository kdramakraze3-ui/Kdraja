import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HDHUB_ADDON_ID,
  HDHUB_DYNAMIC_URL_TTL_DAYS,
  HDHUB_PORTAL_URL,
  computeDynamicUrlExpiry,
  formatRemainingDuration,
  getDynamicAddonExpiryStatus,
  isAddonStreamUrlExpiredError,
  isDynamicUrlAddon,
  isHdhubAddonInput,
  normalizeDynamicAddonUrl
} from './dynamicAddon.js';

test('identifies HdHub dynamic addon by ID, URL, name, and shortcut input', () => {
  assert.equal(isHdhubAddonInput('hdhub'), true);
  assert.equal(isHdhubAddonInput('HdHub'), true);
  assert.equal(isHdhubAddonInput(HDHUB_ADDON_ID), true);
  assert.equal(isHdhubAddonInput('https://hdhub.thevolecitor.qzz.io/abc123/manifest.json'), true);
  assert.equal(isHdhubAddonInput('https://torrentio.strem.fun/manifest.json'), false);

  assert.equal(isDynamicUrlAddon({ id: HDHUB_ADDON_ID }), true);
  assert.equal(isDynamicUrlAddon({ id: 'custom.test', isDynamicUrl: true }), true);
  assert.equal(isDynamicUrlAddon({ id: 'custom.other', manifest: { name: 'HdHub' } }), true);
  assert.equal(isDynamicUrlAddon({ id: 'com.stremio.torrentio.addon', manifest: { name: 'Torrentio' } }), false);
});

test('normalizes stremio://, /configure, quoted, and token-path dynamic URLs while rejecting root homepage', () => {
  const fromStremio = normalizeDynamicAddonUrl('  "stremio://hdhub.thevolecitor.qzz.io/tok123/manifest.json"  ');
  assert.deepEqual(fromStremio, {
    ok: true,
    url: 'https://hdhub.thevolecitor.qzz.io/tok123/manifest.json'
  });

  const fromConfigure = normalizeDynamicAddonUrl('https://hdhub.thevolecitor.qzz.io/tok123/configure');
  assert.deepEqual(fromConfigure, {
    ok: true,
    url: 'https://hdhub.thevolecitor.qzz.io/tok123/manifest.json'
  });

  const fromBareTokenPath = normalizeDynamicAddonUrl('hdhub.thevolecitor.qzz.io/tok123');
  assert.deepEqual(fromBareTokenPath, {
    ok: true,
    url: 'https://hdhub.thevolecitor.qzz.io/tok123/manifest.json'
  });

  const homepageRejected = normalizeDynamicAddonUrl('https://hdhub.thevolecitor.qzz.io/');
  assert.equal(homepageRejected.ok, false);

  const emptyRejected = normalizeDynamicAddonUrl('   ');
  assert.equal(emptyRejected.ok, false);

  const invalidRejected = normalizeDynamicAddonUrl('not a url');
  assert.equal(invalidRejected.ok, false);
});

test('computes 7-day expiry and transitions cleanly across needs-setup, active, expiring-soon, and expired states', () => {
  const baseMs = Date.parse('2026-12-01T00:00:00.000Z');
  const updatedAt = new Date(baseMs).toISOString();
  const expiresAt = computeDynamicUrlExpiry(updatedAt, HDHUB_DYNAMIC_URL_TTL_DAYS);
  assert.equal(expiresAt, '2026-12-08T00:00:00.000Z');

  // Unconfigured placeholder
  const setupStatus = getDynamicAddonExpiryStatus(
    { id: HDHUB_ADDON_ID, manifestUrl: '', isDynamicUrl: true, needsConfiguration: true },
    baseMs
  );
  assert.equal(setupStatus.state, 'needs-setup');
  assert.equal(setupStatus.needsRenewal, true);
  assert.equal(setupStatus.progressPercent, 0);
  assert.equal(setupStatus.portalUrl, HDHUB_PORTAL_URL);

  // Active right after setup
  const activeStatus = getDynamicAddonExpiryStatus(
    {
      id: HDHUB_ADDON_ID,
      manifestUrl: 'https://hdhub.thevolecitor.qzz.io/tok/manifest.json',
      isDynamicUrl: true,
      urlUpdatedAt: updatedAt,
      expiresAt
    },
    baseMs + 2 * 60 * 60 * 1000 // 2h elapsed -> 6d 22h left
  );
  assert.equal(activeStatus.state, 'active');
  assert.equal(activeStatus.needsRenewal, false);
  assert.equal(activeStatus.remainingLabel, '6d 22h left');
  assert.equal(activeStatus.progressPercent, 99);

  // Expiring soon (< 24h left)
  const soonStatus = getDynamicAddonExpiryStatus(
    {
      id: HDHUB_ADDON_ID,
      manifestUrl: 'https://hdhub.thevolecitor.qzz.io/tok/manifest.json',
      isDynamicUrl: true,
      urlUpdatedAt: updatedAt,
      expiresAt
    },
    baseMs + (6 * 24 + 12) * 60 * 60 * 1000 // 12h left
  );
  assert.equal(soonStatus.state, 'expiring-soon');
  assert.equal(soonStatus.needsRenewal, false);
  assert.equal(soonStatus.remainingLabel, '12h left');

  // Expired past 7 days
  const expiredStatus = getDynamicAddonExpiryStatus(
    {
      id: HDHUB_ADDON_ID,
      manifestUrl: 'https://hdhub.thevolecitor.qzz.io/tok/manifest.json',
      isDynamicUrl: true,
      urlUpdatedAt: updatedAt,
      expiresAt
    },
    baseMs + 7 * 24 * 60 * 60 * 1000 + 60_000
  );
  assert.equal(expiredStatus.state, 'expired');
  assert.equal(expiredStatus.needsRenewal, true);
  assert.equal(expiredStatus.progressPercent, 0);
  assert.equal(expiredStatus.remainingLabel, 'Expired');

  // Runtime expired flag overrides clock
  const runtimeExpired = getDynamicAddonExpiryStatus(
    {
      id: HDHUB_ADDON_ID,
      manifestUrl: 'https://hdhub.thevolecitor.qzz.io/tok/manifest.json',
      isDynamicUrl: true,
      urlUpdatedAt: updatedAt,
      expiresAt,
      lastStatus: 'expired'
    },
    baseMs + 1000
  );
  assert.equal(runtimeExpired.state, 'expired');
  assert.equal(runtimeExpired.needsRenewal, true);

  // Permanent Discord login link never expires on 7-day clock
  const permanentStatus = getDynamicAddonExpiryStatus(
    {
      id: HDHUB_ADDON_ID,
      manifestUrl: 'https://hdhub.thevolecitor.qzz.io/discord-perm/manifest.json',
      isDynamicUrl: true,
      urlMode: 'permanent',
      urlUpdatedAt: updatedAt
    },
    baseMs + 365 * 24 * 60 * 60 * 1000
  );
  assert.equal(permanentStatus.state, 'permanent');
  assert.equal(permanentStatus.urlMode, 'permanent');
  assert.equal(permanentStatus.needsRenewal, false);
  assert.equal(permanentStatus.progressPercent, 100);
  assert.equal(permanentStatus.expiresAt, undefined);
  assert.equal(permanentStatus.remainingLabel, 'Permanent · Discord');

  // Permanent link still surfaces an explicit upstream expired/revoked error
  const permanentRevoked = getDynamicAddonExpiryStatus(
    {
      id: HDHUB_ADDON_ID,
      manifestUrl: 'https://hdhub.thevolecitor.qzz.io/discord-perm/manifest.json',
      isDynamicUrl: true,
      urlMode: 'permanent',
      lastStatus: 'expired'
    },
    baseMs + 1000
  );
  assert.equal(permanentRevoked.state, 'expired');
  assert.equal(permanentRevoked.needsRenewal, true);
});

test('formats remaining durations and detects expired dynamic token responses', () => {
  assert.equal(formatRemainingDuration(0), 'Expired');
  assert.equal(formatRemainingDuration(45 * 60_000), '45m left');
  assert.equal(formatRemainingDuration(5 * 3600_000 + 15 * 60_000), '5h 15m left');
  assert.equal(formatRemainingDuration(3 * 86400_000), '3d left');

  assert.equal(isAddonStreamUrlExpiredError(401, ''), true);
  assert.equal(isAddonStreamUrlExpiredError(403, 'Forbidden'), true);
  assert.equal(isAddonStreamUrlExpiredError(410, ''), true);
  assert.equal(isAddonStreamUrlExpiredError(200, '{"error":"Token expired, solve captcha"}'), true);
  assert.equal(isAddonStreamUrlExpiredError(404, 'Invalid token'), true);
  assert.equal(isAddonStreamUrlExpiredError(500, 'Internal Server Error'), false);
  assert.equal(isAddonStreamUrlExpiredError(200, '{"streams":[]}'), false);
});
