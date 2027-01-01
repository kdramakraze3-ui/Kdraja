import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = addr && typeof addr === 'object' ? addr.port : 0;
      srv.close(err => (err ? reject(err) : resolve(port)));
    });
    srv.on('error', reject);
  });
}

test('Android synced Node server boots standalone with CORS-safe loopback & unlocked auth', async () => {
  const androidNodeDir = path.resolve('android/app/src/main/assets/public/nodejs');
  const indexCjs = path.join(androidNodeDir, 'index.cjs');
  const bundleCjs = path.join(androidNodeDir, 'server.cjs');

  assert.equal(fs.existsSync(indexCjs), true, 'index.cjs must exist in Android assets');
  assert.equal(fs.existsSync(bundleCjs), true, 'server.cjs must exist in Android assets');

  // Guard against hardcoded /tmp paths that throw EACCES on Android devices
  const bundleSource = fs.readFileSync(bundleCjs, 'utf8');
  assert.equal(
    bundleSource.includes('/tmp/pineapple-'),
    false,
    'Android server.cjs must not hardcode /tmp/pineapple-* paths; use os.tmpdir() instead'
  );
  // Guard against unguarded fileURLToPath(import.meta.url) -> fileURLToPath(emptyObj.url)
  const unguardedFileUrlCalls = Array.from(
    bundleSource.matchAll(/fileURLToPath\)\(([A-Za-z0-9_$]+)\.url\)/g)
  ).filter(m => {
    const start = Math.max(0, (m.index ?? 0) - 80);
    const ctx = bundleSource.slice(start, m.index ?? 0);
    return !ctx.includes(`typeof ${m[1]}?.url=="string"`) && !ctx.includes(`typeof ${m[1]}.url=="string"`);
  });
  assert.equal(
    unguardedFileUrlCalls.length,
    0,
    `Android server.cjs contains unguarded fileURLToPath(*.url) calls: ${unguardedFileUrlCalls.map(m => m[0]).join(', ')}`
  );

  // Verify no bloated Screenshot_* captures leaked into seed-files
  const seedAssetsDir = path.join(androidNodeDir, 'seed-files', 'public', 'assets', 'aistudio');
  if (fs.existsSync(seedAssetsDir)) {
    const leaked = fs.readdirSync(seedAssetsDir).filter(f => f.startsWith('Screenshot_'));
    assert.equal(leaked.length, 0, `Unexpected Screenshot_* files in Android seed-files: ${leaked.join(', ')}`);
  }

  const tmpStage = fs.mkdtempSync(path.join(os.tmpdir(), 'pineapple-android-node-'));
  const stagedNodeDir = path.join(tmpStage, 'nodejs');
  fs.cpSync(androidNodeDir, stagedNodeDir, { recursive: true });
  // Remove pre-existing .runtime-data if any
  fs.rmSync(path.join(stagedNodeDir, '.runtime-data'), { recursive: true, force: true });

  const port = await getFreePort();
  const child = spawn(process.execPath, [path.join(stagedNodeDir, 'index.cjs')], {
    cwd: stagedNodeDir,
    env: {
      ...process.env,
      PORT: String(port),
      PINEAPPLE_MOBILE_NODE: '1',
      NODE_ENV: 'production'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let logs = '';
  child.stdout?.on('data', d => {
    logs += d.toString();
  });
  child.stderr?.on('data', d => {
    logs += d.toString();
  });

  try {
    const baseUrl = `http://127.0.0.1:${port}`;
    let healthy = false;
    for (let i = 0; i < 60; i++) {
      try {
        const res = await fetch(`${baseUrl}/api/health`);
        if (res.ok) {
          healthy = true;
          break;
        }
      } catch {}
      await new Promise(r => setTimeout(r, 200));
    }
    assert.equal(healthy, true, `Android Node failed to become healthy. Logs:\n${logs}`);

    // 1. Verify mobileNode + unlocked auth
    const healthRes = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'http://localhost' }
    });
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('access-control-allow-origin'), 'http://localhost');
    assert.equal(healthRes.headers.get('access-control-allow-credentials'), 'true');
    const health = (await healthRes.json()) as any;
    assert.equal(health.status, 'healthy');
    assert.equal(health.capabilities?.mobileNode, true);
    assert.equal(health.capabilities?.serverless, false);
    assert.equal(health.capabilities?.port, port);

    const authRes = await fetch(`${baseUrl}/api/owner-auth/status`, {
      headers: { Origin: 'http://localhost' }
    });
    assert.equal(authRes.status, 200);
    const authJson = (await authRes.json()) as any;
    assert.equal(authJson.authenticated, true);
    assert.equal(authJson.setupRequired, false);

    // 2. Verify proxy CORS does NOT clobber http://localhost with '*' when credentials=true
    const proxyCorsRes = await fetch(`${baseUrl}/api/proxy/hls?url=`, {
      headers: { Origin: 'http://localhost' }
    });
    assert.equal(proxyCorsRes.headers.get('access-control-allow-origin'), 'http://localhost');
    assert.equal(proxyCorsRes.headers.get('access-control-allow-credentials'), 'true');
  } finally {
    child.kill('SIGTERM');
    await new Promise(r => setTimeout(r, 200));
    if (!child.killed) child.kill('SIGKILL');
    fs.rmSync(tmpStage, { recursive: true, force: true });
  }
});

test('Android Node server recovers cleanly when target port is occupied by another socket', async () => {
  const androidNodeDir = path.resolve('android/app/src/main/assets/public/nodejs');
  const tmpStage = fs.mkdtempSync(path.join(os.tmpdir(), 'pineapple-android-port-'));
  const stagedNodeDir = path.join(tmpStage, 'nodejs');
  fs.cpSync(androidNodeDir, stagedNodeDir, { recursive: true });

  // Occupy a non-HTTP TCP socket on occupiedPort
  const blocker = net.createServer(sock => sock.destroy());
  await new Promise<void>(resolve => blocker.listen(0, '127.0.0.1', () => resolve()));
  const occupiedPort = (blocker.address() as net.AddressInfo).port;

  const child = spawn(process.execPath, [path.join(stagedNodeDir, 'index.cjs')], {
    cwd: stagedNodeDir,
    env: {
      ...process.env,
      PORT: String(occupiedPort),
      PINEAPPLE_MOBILE_NODE: '1',
      NODE_ENV: 'production'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let stdout = '';
  child.stdout?.on('data', d => {
    stdout += d.toString();
  });

  try {
    let fallbackUrl = '';
    for (let i = 0; i < 60; i++) {
      const m = stdout.match(/Express server ready at (http:\/\/127\.0\.0\.1:\d+)/);
      if (m?.[1]) {
        fallbackUrl = m[1];
        break;
      }
      await new Promise(r => setTimeout(r, 200));
    }
    assert.ok(fallbackUrl, `Expected fallback server-ready URL, got stdout:\n${stdout}`);
    assert.notEqual(fallbackUrl, `http://127.0.0.1:${occupiedPort}`);

    const res = await fetch(`${fallbackUrl}/api/health`);
    assert.equal(res.status, 200);
    const json = (await res.json()) as any;
    assert.equal(json.capabilities?.mobileNode, true);
  } finally {
    child.kill('SIGTERM');
    await new Promise(r => setTimeout(r, 200));
    if (!child.killed) child.kill('SIGKILL');
    await new Promise<void>(resolve => blocker.close(() => resolve()));
    fs.rmSync(tmpStage, { recursive: true, force: true });
  }
});

test('Android APK seed bundles poster URL, all addons, and upgrades older installs once per seedStamp', async () => {
  const androidPublicDir = path.resolve('android/app/src/main/assets/public');
  const androidNodeDir = path.join(androidPublicDir, 'nodejs');
  const seedMetaPath = path.join(androidNodeDir, 'seed-files', 'seed-meta.json');
  const seedDbPath = path.join(androidNodeDir, 'seed-files', 'data', 'local_db.json');
  const seedMergePath = path.join(androidNodeDir, 'seed-merge.cjs');
  const publicSeedPath = path.join(androidPublicDir, 'embedded-seed.json');

  assert.equal(fs.existsSync(seedMetaPath), true, 'seed-meta.json must be generated in Android seed-files');
  assert.equal(fs.existsSync(seedDbPath), true, 'local_db.json must be bundled in Android seed-files');
  assert.equal(fs.existsSync(seedMergePath), true, 'seed-merge.cjs must be synced into Android nodejs dir');
  assert.equal(fs.existsSync(publicSeedPath), true, 'embedded-seed.json must be synced into Android public assets');

  const sourceDb = JSON.parse(fs.readFileSync(path.resolve('data/local_db.json'), 'utf8'));
  const seedDb = JSON.parse(fs.readFileSync(seedDbPath, 'utf8'));
  const seedMeta = JSON.parse(fs.readFileSync(seedMetaPath, 'utf8'));
  const publicSeed = JSON.parse(fs.readFileSync(publicSeedPath, 'utf8'));

  assert.equal(seedDb.settings?.posterUrlPattern, sourceDb.settings?.posterUrlPattern);
  assert.equal(seedDb.installedAddons?.length, sourceDb.installedAddons?.length);
  assert.ok(seedMeta.seedStamp && typeof seedMeta.seedStamp === 'string');

  // Public embedded-seed.json must include posterUrlPattern and all addons without exposing secret API keys
  assert.equal(publicSeed.seedStamp, seedMeta.seedStamp);
  assert.equal(publicSeed.db?.settings?.posterUrlPattern, sourceDb.settings?.posterUrlPattern);
  assert.equal(publicSeed.db?.installedAddons?.length, sourceDb.installedAddons?.length);
  for (const secretField of [
    'tmdbApiKey',
    'tmdbReadAccessToken',
    'tvdbApiKey',
    'mdblistApiKey',
    'nuvioAccessToken',
    'traktAccessToken',
    'traktClientSecret',
    'supabaseAnonKey',
  ]) {
    assert.equal(publicSeed.db?.settings?.[secretField], undefined, `embedded-seed.json must omit ${secretField}`);
  }
  assert.equal(publicSeed.db?.ownerVault, undefined, 'embedded-seed.json must omit ownerVault');
  assert.equal(
    publicSeed.db?.settings?.oauthOverrides?.simkl?.clientSecret,
    undefined,
    'embedded-seed.json must omit oauth clientSecret'
  );

  // Verify seed-merge.cjs transfers poster URL, addons, keys, and OAuth configs once per seedStamp
  const { createRequire } = await import('node:module');
  const req = createRequire(import.meta.url);
  const { mergeLocalDbWithSeed } = req(seedMergePath);

  const oldDeviceDb = {
    settings: {
      posterUrlPattern: '',
      tmdbApiKey: '',
      posterOrientation: 'portrait',
      oauthOverrides: { trakt: { clientId: '' } },
    },
    installedAddons: [sourceDb.installedAddons[0]],
    profiles: [],
    tracking: [],
    continueWatching: [],
    watchHistory: [],
    lists: [],
  };

  const firstMerge = mergeLocalDbWithSeed(oldDeviceDb, seedDb, seedMeta.seedStamp);
  assert.equal(firstMerge.changed, true);
  assert.equal(firstMerge.db.settings.posterUrlPattern, sourceDb.settings.posterUrlPattern);
  assert.equal(firstMerge.db.settings.tmdbApiKey, sourceDb.settings.tmdbApiKey);
  assert.equal(firstMerge.db.installedAddons.length, sourceDb.installedAddons.length);
  assert.equal(firstMerge.db.settings.posterOrientation, 'portrait', 'existing user preference must be preserved');
  assert.equal(
    firstMerge.db.settings.oauthOverrides?.trakt?.clientId,
    sourceDb.settings.oauthOverrides?.trakt?.clientId
  );
  assert.equal(firstMerge.db.__seedStamp, seedMeta.seedStamp);

  // Simulate user removing an addon afterward: same seedStamp must NOT resurrect it
  const afterUserRemoval = {
    ...firstMerge.db,
    installedAddons: firstMerge.db.installedAddons.slice(0, 2),
  };
  const secondMerge = mergeLocalDbWithSeed(afterUserRemoval, seedDb, seedMeta.seedStamp);
  assert.equal(secondMerge.changed, false);
  assert.equal(secondMerge.db.installedAddons.length, 2);
});

test('getTorrentEngineLimits keeps Android embedded Node memory and buffer budgets lean', async () => {
  const { getTorrentEngineLimits } = await import('./torrent-engine.js');
  const mobile = getTorrentEngineLimits(true);
  const desktop = getTorrentEngineLimits(false);

  assert.equal(mobile.maxActiveEngines, 1);
  assert.ok(mobile.maxActiveEngines < desktop.maxActiveEngines);
  assert.ok(mobile.headPrewarmBytes < desktop.headPrewarmBytes);
  assert.ok(mobile.readaheadBytes < desktop.readaheadBytes);
  assert.ok(mobile.engineIdleTtlMs < desktop.engineIdleTtlMs);
  assert.equal(mobile.tailPrewarmBytes, desktop.tailPrewarmBytes, 'tail prewarm must stay 1 MB for MP4 moov/MKV Cues');
});


