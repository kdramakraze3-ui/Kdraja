import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => {
    store.set(k, String(v));
  },
  removeItem: (k: string) => {
    store.delete(k);
  },
  clear: () => store.clear(),
};

(globalThis as any).window = {
  location: {
    origin: 'http://localhost:3000',
    protocol: 'http:',
  },
  dispatchEvent: () => true,
};

(globalThis as any).CustomEvent = class CustomEvent {
  type: string;
  detail: any;
  constructor(type: string, init?: { detail?: any }) {
    this.type = type;
    this.detail = init?.detail;
  }
};

import {
  apiFetch,
  getBackendConnectivity,
  setCustomRemoteServerUrl,
  switchToEmbeddedBackendMode,
} from '../src/services/embeddedLocalServer.ts';

test('switching to embedded local server sets mode to embedded-local and serves local APIs', async () => {
  store.clear();
  switchToEmbeddedBackendMode(true);
  const conn = getBackendConnectivity();
  assert.equal(conn.mode, 'embedded-local');
  assert.equal(conn.backendUrl, 'embedded://local');

  const healthRes = await apiFetch('/api/health');
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.status, 'ok');
  assert.equal(health.mode, 'embedded-local');
  assert.ok(health.counts.embedServers >= 8);
  assert.equal(health.counts.asianHubCountries, 7);

  const asianRes = await apiFetch('/api/asian-hub/catalogs');
  assert.equal(asianRes.status, 200);
  const asian = await asianRes.json();
  assert.equal(asian.totalCountries, 7);
  assert.equal(asian.countries.length, 7);

  const embedRes = await apiFetch('/api/streams/embed-servers');
  assert.equal(embedRes.status, 200);
  const embed = await embedRes.json();
  assert.ok(Array.isArray(embed.servers) && embed.servers.length >= 8);
});

test('switching back to default and remote server updates connectivity mode cleanly', () => {
  store.clear();
  switchToEmbeddedBackendMode(true);
  assert.equal(getBackendConnectivity().mode, 'embedded-local');

  switchToEmbeddedBackendMode(false);
  assert.equal(getBackendConnectivity().mode, 'same-origin');

  setCustomRemoteServerUrl('https://my-pineapple.example.com/');
  const remoteConn = getBackendConnectivity();
  assert.equal(remoteConn.mode, 'dedicated-remote');
  assert.equal(remoteConn.backendUrl, 'https://my-pineapple.example.com');
});

test('embedded local addon catalog forwards genre/search/skip and normalizes Asian Drama items', async () => {
  store.clear();
  switchToEmbeddedBackendMode(true);

  const originalFetch = globalThis.fetch;
  let requestedUrl = '';
  globalThis.fetch = (async (input: any) => {
    requestedUrl = String(input);
    return new Response(
      JSON.stringify({
        metas: [
          {
            id: 'tt9990001',
            type: 'series',
            name: 'Seoul Test Romance',
            poster: 'https://example.com/poster.jpg',
            releaseInfo: '2024',
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const res = await apiFetch(
      '/api/addons/catalog/com.putrinaqibah.asian-drama/series/kr-popular?genre=Romance&skip=20'
    );
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(requestedUrl.includes('/catalog/series/kr-popular/'));
    assert.ok(requestedUrl.includes('genre=Romance'));
    assert.ok(requestedUrl.includes('skip=20'));
    assert.equal(data.items.length, 1);
    assert.equal(data.items[0].title, 'Seoul Test Romance');
    assert.equal(data.items[0].imdbId, 'tt9990001');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
