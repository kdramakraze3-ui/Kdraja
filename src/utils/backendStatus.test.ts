import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatBackendConnectionError,
  getBackendBadgePresentation,
  resolveBackendModePure,
  resolveDisplayBackendUrlPure,
} from './backendStatus';

test('native Android without remote URL resolves to embedded-local (STANDALONE CLIENT) mode', () => {
  assert.equal(
    resolveBackendModePure({
      isNativeApp: true,
      preferEmbedded: false,
      hasDedicatedRemote: false,
      detectedNoBackendServer: false,
      isStandaloneRuntime: true,
    }),
    'embedded-local'
  );
  assert.equal(
    resolveDisplayBackendUrlPure({
      preferEmbedded: false,
      dedicatedRemoteUrl: '',
      isNativeApp: true,
      windowOrigin: 'http://localhost',
    }),
    'embedded://local'
  );
});

test('native Android with separate server URL resolves to dedicated-remote mode', () => {
  assert.equal(
    resolveBackendModePure({
      isNativeApp: true,
      preferEmbedded: false,
      hasDedicatedRemote: true,
      detectedNoBackendServer: false,
      isStandaloneRuntime: true,
    }),
    'dedicated-remote'
  );
  assert.equal(
    resolveDisplayBackendUrlPure({
      preferEmbedded: false,
      dedicatedRemoteUrl: 'http://192.168.1.50:3000',
      isNativeApp: true,
      windowOrigin: 'http://localhost',
    }),
    'http://192.168.1.50:3000'
  );
});

test('explicit standalone client fallback overrides dedicated remote URL', () => {
  assert.equal(
    resolveBackendModePure({
      isNativeApp: true,
      preferEmbedded: true,
      hasDedicatedRemote: true,
      detectedNoBackendServer: false,
      isStandaloneRuntime: true,
    }),
    'embedded-local'
  );
  assert.equal(
    resolveDisplayBackendUrlPure({
      preferEmbedded: true,
      dedicatedRemoteUrl: 'https://example.com',
      isNativeApp: true,
      windowOrigin: 'http://localhost',
    }),
    'embedded://local'
  );
});

test('badge presentation reflects STANDALONE CLIENT, SEPARATE SERVER, SERVER OFFLINE, and SAME-ORIGIN cleanly', () => {
  const standalone = getBackendBadgePresentation({
    status: 'online',
    mode: 'embedded-local',
    isNativeApp: true,
  });
  assert.equal(standalone.badgeLabel, 'STANDALONE CLIENT');
  assert.equal(standalone.badgeTone, 'online');
  assert.equal(standalone.fallbackButtonLabel, 'Use Remote Server');
  assert.equal(standalone.fallbackButtonActive, true);

  const remoteOffline = getBackendBadgePresentation({
    status: 'offline',
    mode: 'dedicated-remote',
    isNativeApp: true,
  });
  assert.equal(remoteOffline.badgeLabel, 'SERVER OFFLINE');
  assert.equal(remoteOffline.badgeTone, 'offline');
  assert.equal(remoteOffline.fallbackButtonActive, false);

  const remoteOnline = getBackendBadgePresentation({
    status: 'online',
    mode: 'dedicated-remote',
    isNativeApp: true,
  });
  assert.equal(remoteOnline.badgeLabel, 'SEPARATE SERVER');
  assert.equal(remoteOnline.badgeTone, 'online');

  const sameOrigin = getBackendBadgePresentation({
    status: 'online',
    mode: 'same-origin',
    isNativeApp: false,
  });
  assert.equal(sameOrigin.badgeLabel, 'SAME-ORIGIN');
  assert.equal(sameOrigin.badgeTone, 'neutral');
});

test('network failure on separate server surfaces URL and Standalone Client hint', () => {
  const formatted = formatBackendConnectionError({
    rawError: 'Failed to fetch',
    baseUrl: 'http://192.168.1.50:3000',
  });
  assert.match(formatted, /192\.168\.1\.50:3000/);
  assert.match(formatted, /Standalone Client/);
});
