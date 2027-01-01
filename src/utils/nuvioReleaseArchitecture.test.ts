import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MergeableAddon,
  NUVIO_APK_ABIS,
  NUVIO_MIRRORED_RELEASES,
  detectRecommendedAbi,
  isValidUpdateChannel,
  loadNuvioUpdateChannel,
  mergeAddonListPreservingLocalEdits,
  parseRetryAfterHeader,
  resolveApkArtifactName,
  sanitizeManifestBehaviorHints,
  saveNuvioUpdateChannel
} from './nuvioReleaseArchitecture.js';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    }
  };
}

describe('nuvioReleaseArchitecture', () => {
  it('validates and persists update channels safely', () => {
    assert.equal(isValidUpdateChannel('stable'), true);
    assert.equal(isValidUpdateChannel('beta'), true);
    assert.equal(isValidUpdateChannel('nightly'), false);

    const storage = createMemoryStorage();
    assert.equal(loadNuvioUpdateChannel(storage), 'stable');

    saveNuvioUpdateChannel('beta', storage);
    assert.equal(loadNuvioUpdateChannel(storage), 'beta');

    const corruptStorage = createMemoryStorage({
      pineapple_nuvio_update_channel_v1: 'invalid'
    });
    assert.equal(loadNuvioUpdateChannel(corruptStorage), 'stable');
  });

  it('lists all 4 Android ABIs plus universal matching Nuvio releases', () => {
    const ids = NUVIO_APK_ABIS.map(a => a.id);
    assert.deepEqual(ids, ['arm64-v8a', 'armeabi-v7a', 'x86_64', 'x86', 'universal']);
    assert.equal(NUVIO_APK_ABIS.filter(a => a.recommended).length, 1);
    assert.equal(NUVIO_APK_ABIS.find(a => a.recommended)?.id, 'arm64-v8a');
  });

  it('detects recommended ABI from userAgent and platform', () => {
    assert.equal(
      detectRecommendedAbi('Mozilla/5.0 (Linux; Android 14; Pixel 8) arm64-v8a', 'Linux aarch64'),
      'arm64-v8a'
    );
    assert.equal(
      detectRecommendedAbi('Mozilla/5.0 (Linux; Android 10; SM-T510)', 'Linux armv7l'),
      'armeabi-v7a'
    );
    assert.equal(
      detectRecommendedAbi('Mozilla/5.0 (X11; Linux x86_64)', 'Linux x86_64'),
      'x86_64'
    );
    assert.equal(
      detectRecommendedAbi('Mozilla/5.0 (Linux; Android 13; Mobile)', ''),
      'arm64-v8a'
    );
    assert.equal(detectRecommendedAbi('UnknownBrowser/1.0', ''), 'universal');
  });

  it('builds canonical APK artifact names per channel and build type', () => {
    assert.equal(
      resolveApkArtifactName({
        versionName: '1.2.0',
        abi: 'arm64-v8a',
        channel: 'stable',
        buildType: 'release'
      }),
      'pineapple-nuvio-1.2.0-arm64-v8a.apk'
    );
    assert.equal(
      resolveApkArtifactName({
        versionName: '1.2.1',
        abi: 'universal',
        channel: 'beta',
        buildType: 'debug'
      }),
      'pineapple-nuvio-1.2.1-beta-universal-debug.apk'
    );
  });

  it('parses Retry-After numeric seconds and HTTP-date headers with clamping', () => {
    const now = Date.parse('2027-01-01T00:00:00.000Z');
    assert.equal(parseRetryAfterHeader('5', now), 5000);
    assert.equal(parseRetryAfterHeader('0', now), null);
    assert.equal(parseRetryAfterHeader('999', now, { maxMs: 60_000 }), 60_000);
    assert.equal(parseRetryAfterHeader('Fri, 01 Jan 2027 00:00:12 GMT', now), 12_000);
    assert.equal(parseRetryAfterHeader('Thu, 31 Dec 2026 23:59:50 GMT', now), null);
    assert.equal(parseRetryAfterHeader(null, now), null);
    assert.equal(parseRetryAfterHeader('not-a-date', now), null);
  });

  it('handles null and malformed manifest behaviorHints safely', () => {
    assert.deepEqual(sanitizeManifestBehaviorHints(null), {});
    assert.deepEqual(sanitizeManifestBehaviorHints(undefined), {});
    assert.deepEqual(sanitizeManifestBehaviorHints(['bad']), {});
    assert.deepEqual(sanitizeManifestBehaviorHints({ configurable: true }), { configurable: true });
  });

  it('merges local addon edits with remote list and optionally prunes removed items', () => {
    const local: MergeableAddon[] = [
      { id: 'b', enabled: false, manifest: { name: 'Old B', behaviorHints: null } },
      { id: 'removed', enabled: true, isBuiltIn: false },
      { id: 'builtin', enabled: true, isBuiltIn: true },
      { id: 'a', enabled: true }
    ];
    const remote: MergeableAddon[] = [
      { id: 'a', enabled: true, manifest: { name: 'Fresh A', behaviorHints: null } },
      { id: 'b', enabled: true, manifest: { name: 'Fresh B', behaviorHints: { configurable: true } } },
      { id: 'c', enabled: true, manifest: { name: 'New C', behaviorHints: null } }
    ];

    const kept = mergeAddonListPreservingLocalEdits(local, remote, { pruneRemovedRemote: false });
    assert.deepEqual(
      kept.map(x => x.id),
      ['b', 'removed', 'builtin', 'a', 'c']
    );
    assert.equal(kept.find(x => x.id === 'b')?.enabled, false);
    assert.equal(kept.find(x => x.id === 'b')?.manifest?.name, 'Fresh B');
    assert.deepEqual(kept.find(x => x.id === 'a')?.manifest?.behaviorHints, {});

    const pruned = mergeAddonListPreservingLocalEdits(local, remote, { pruneRemovedRemote: true });
    assert.deepEqual(
      pruned.map(x => x.id),
      ['b', 'builtin', 'a', 'c']
    );
  });

  it('exposes structured parity notes for NuvioMobile 1.1.0 and NuvioTV 1.2.0', () => {
    assert.ok(NUVIO_MIRRORED_RELEASES.some(r => r.source === 'NuvioMobile' && r.version === '1.1.0'));
    assert.ok(NUVIO_MIRRORED_RELEASES.some(r => r.source === 'NuvioTV' && r.version === '1.2.0'));
  });
});
