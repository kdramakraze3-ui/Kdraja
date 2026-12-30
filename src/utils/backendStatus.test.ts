import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatBackendConnectionError,
  getBackendBadgePresentation,
  resolveBackendModePure,
  resolveDisplayBackendUrlPure,
} from './backendStatus';

test('native Android without remote URL or JS fallback stays in embedded-node mode even before ready', () => {
  assert.equal(
    resolveBackendModePure({
      isNativeApp: true,
      preferEmbedded: false,
      hasDedicatedRemote: false,
      detectedNoBackendServer: false,
      isStandaloneRuntime: true,
    }),
    'embedded-node'
  );
});

test('explicit JS fallback returns embedded-local mode and embedded://local URL', () => {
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
      mobileNodeUrl: 'http://127.0.0.1:3000',
      windowOrigin: 'http://localhost',
    }),
    'embedded://local'
  );
});

test('badge presentation never contradicts itself between OFFLINE and Embedded Local Active', () => {
  const offlineNode = getBackendBadgePresentation({
    status: 'offline',
    mode: 'embedded-node',
    mobileNodeStage: 'error',
    isNativeApp: true,
  });
  assert.equal(offlineNode.badgeLabel, 'NODE OFFLINE');
  assert.equal(offlineNode.badgeTone, 'offline');
  assert.equal(offlineNode.fallbackButtonActive, false);
  assert.equal(offlineNode.showRetryNodeButton, true);

  const fallback = getBackendBadgePresentation({
    status: 'online',
    mode: 'embedded-local',
    mobileNodeStage: 'error',
    isNativeApp: true,
  });
  assert.equal(fallback.badgeLabel, 'IN-APP JS FALLBACK');
  assert.equal(fallback.badgeTone, 'online');
  assert.equal(fallback.fallbackButtonActive, true);
  assert.equal(fallback.showRetryNodeButton, false);

  const readyNode = getBackendBadgePresentation({
    status: 'online',
    mode: 'embedded-node',
    mobileNodeStage: 'ready',
    isNativeApp: true,
  });
  assert.equal(readyNode.badgeLabel, 'ON-DEVICE NODE ONLINE');
  assert.equal(readyNode.badgeTone, 'online');
  assert.equal(readyNode.fallbackButtonActive, false);
});

test('loopback Failed to fetch surfaces native Node error or actionable hint', () => {
  const withNodeErr = formatBackendConnectionError({
    rawError: 'Failed to fetch',
    baseUrl: 'http://127.0.0.1:3000',
    isNativeApp: true,
    mobileNodeError: 'EACCES permission denied',
  });
  assert.match(withNodeErr, /EACCES permission denied/);

  const withoutNodeErr = formatBackendConnectionError({
    rawError: 'Failed to fetch',
    baseUrl: 'http://127.0.0.1:3000',
    isNativeApp: true,
    mobileNodeError: null,
  });
  assert.match(withoutNodeErr, /127\.0\.0\.1:3000/);
  assert.match(withoutNodeErr, /Retry Node Server/);
});
