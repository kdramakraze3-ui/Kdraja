'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

let bridge = null;
try {
  bridge = require('bridge');
} catch (err) {
  console.warn('[MobileNode] bridge module unavailable (non-mobile runtime):', err && err.message);
}

const PORT = Number(process.env.PORT || 3000);
let activePort = PORT;
let serverReady = false;
let serverUrl = 'http://127.0.0.1:' + activePort;
let nodeStage = 'starting';
let lastError = null;

function postBridgeEvent(eventName, payload) {
  try {
    if (bridge && bridge.channel && typeof bridge.channel.post === 'function') {
      bridge.channel.post(eventName, payload);
    }
  } catch (err) {
    console.warn('[MobileNode] bridge post failed:', eventName, err && err.message);
  }
}

function serializeError(err) {
  if (!err) return 'Unknown error';
  if (typeof err === 'string') return err;
  const code = err.code ? '[' + err.code + '] ' : '';
  const msg = err.message || String(err);
  return (code + msg).slice(0, 600);
}

function recordNodeError(stage, err) {
  const message = serializeError(err);
  const stack = err && err.stack ? String(err.stack).slice(0, 1200) : '';
  console.error('[MobileNode] Error during ' + stage + ':', message, stack);
  if (!serverReady || stage === 'listen' || stage === 'require-bundle' || stage === 'seed-copy') {
    nodeStage = 'error';
    lastError = message;
  }
  postBridgeEvent('server-error', {
    stage,
    error: message,
    stack,
    ready: serverReady,
    port: activePort,
    url: serverUrl,
    nodeVersion: process.version,
    writableDir,
  });
}

const DEFERRED_SEED_FILES = new Set([
  'fribb_anime_lists_cache.json',
  'news_hub_cache.json',
  'content_region_cache.json',
  'event_timeline_cache.json',
  'verified_essentials_cache.json',
  'xperience-doom1-2-collections_a71ca4b6.json',
  'xperience-doom1-2-collections__1__58fb5e2c.json',
]);

function copyDirMissing(srcDir, destDir, deferFiles) {
  if (!fs.existsSync(srcDir)) return;
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirMissing(srcPath, destPath, deferFiles);
    } else if (!fs.existsSync(destPath)) {
      if (DEFERRED_SEED_FILES.has(entry.name) && Array.isArray(deferFiles)) {
        deferFiles.push([srcPath, destPath]);
      } else {
        try {
          fs.copyFileSync(srcPath, destPath);
        } catch (copyErr) {
          console.warn('[MobileNode] Skipped seed file:', entry.name, copyErr && copyErr.message);
        }
      }
    }
  }
}

function normalizePersistedLocalDb(dbFile) {
  try {
    if (!fs.existsSync(dbFile)) return;
    const raw = fs.readFileSync(dbFile, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return;
    let changed = false;
    if (!Array.isArray(parsed.idMappings)) {
      parsed.idMappings =
        parsed.idMappings && typeof parsed.idMappings === 'object'
          ? Object.values(parsed.idMappings).filter(v => v && typeof v === 'object')
          : [];
      changed = true;
    }
    if (!parsed.sessions || typeof parsed.sessions !== 'object' || Array.isArray(parsed.sessions)) {
      parsed.sessions = {};
      changed = true;
    }
    if (changed) {
      fs.writeFileSync(dbFile, JSON.stringify(parsed), 'utf8');
    }
  } catch (err) {
    console.warn('[MobileNode] Warning normalizing local_db.json:', err && err.message);
  }
}

const writableDir =
  bridge && bridge.app && typeof bridge.app.datadir === 'function'
    ? bridge.app.datadir()
    : path.join(__dirname, '.runtime-data');

function emitStatusSnapshot() {
  postBridgeEvent('server-status', {
    ready: serverReady,
    stage: nodeStage,
    port: activePort,
    url: serverUrl,
    error: lastError,
    nodeVersion: process.version,
    writableDir,
  });
}

postBridgeEvent('server-starting', {
  ready: false,
  stage: 'starting',
  port: activePort,
  url: serverUrl,
  nodeVersion: process.version,
  writableDir,
});

let mergeLocalDbWithSeed = null;
try {
  ({ mergeLocalDbWithSeed } = require(path.join(__dirname, 'seed-merge.cjs')));
} catch (err) {
  console.warn('[MobileNode] seed-merge helper unavailable:', err && err.message);
}

function applySeedUpgradeIfNeeded(seedRoot, dataRoot) {
  if (typeof mergeLocalDbWithSeed !== 'function') return;
  const seedDbFile = path.join(seedRoot, 'data', 'local_db.json');
  const seedMetaFile = path.join(seedRoot, 'seed-meta.json');
  const targetDbFile = path.join(dataRoot, 'data', 'local_db.json');
  if (!fs.existsSync(seedDbFile) || !fs.existsSync(targetDbFile)) return;

  try {
    let seedStamp = '';
    if (fs.existsSync(seedMetaFile)) {
      const meta = JSON.parse(fs.readFileSync(seedMetaFile, 'utf8'));
      if (meta && typeof meta.seedStamp === 'string') seedStamp = meta.seedStamp;
    }
    const existing = JSON.parse(fs.readFileSync(targetDbFile, 'utf8'));
    const seed = JSON.parse(fs.readFileSync(seedDbFile, 'utf8'));
    const result = mergeLocalDbWithSeed(existing, seed, seedStamp);
    if (result.changed) {
      fs.mkdirSync(path.dirname(targetDbFile), { recursive: true });
      fs.writeFileSync(targetDbFile, JSON.stringify(result.db), 'utf8');
      console.log('[MobileNode] Merged updated APK seed:', JSON.stringify(result.summary));
    }
  } catch (err) {
    console.warn('[MobileNode] Warning merging updated seed:', err && err.message);
  }
}

const deferredSeedCopies = [];
try {
  fs.mkdirSync(writableDir, { recursive: true });
} catch (err) {
  recordNodeError('mkdir-datadir', err);
}
try {
  process.chdir(writableDir);
} catch (err) {
  recordNodeError('chdir-datadir', err);
}
try {
  const seedRoot = path.join(__dirname, 'seed-files');
  copyDirMissing(seedRoot, writableDir, deferredSeedCopies);
  applySeedUpgradeIfNeeded(seedRoot, writableDir);
  normalizePersistedLocalDb(path.join(writableDir, 'data', 'local_db.json'));
} catch (err) {
  console.warn('[MobileNode] Seed copy warning (continuing boot):', err && err.message);
}

process.env.NODE_ENV = 'production';
process.env.PORT = String(PORT);
process.env.PINEAPPLE_MOBILE_NODE = '1';
if (!process.env.UV_THREADPOOL_SIZE) {
  process.env.UV_THREADPOOL_SIZE = '4';
}

function pruneStaleTorrentTempDirs() {
  const maxAgeMs = 24 * 60 * 60 * 1000;
  const now = Date.now();
  const roots = [
    path.join(os.tmpdir(), 'pineapple-torrents'),
    path.join(writableDir, '.tmp', 'pineapple-torrents'),
  ];
  for (const root of roots) {
    try {
      if (!fs.existsSync(root)) continue;
      for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
        const fullPath = path.join(root, entry.name);
        try {
          const stat = fs.statSync(fullPath);
          if (now - stat.mtimeMs > maxAgeMs) {
            fs.rmSync(fullPath, { recursive: true, force: true });
          }
        } catch {}
      }
    } catch {}
  }
}

if (bridge && bridge.app && typeof bridge.app.on === 'function') {
  bridge.app.on('pause', pauseLock => {
    try {
      if (pauseLock && typeof pauseLock.release === 'function') pauseLock.release();
    } catch {}
  });
}

if (bridge && bridge.channel && typeof bridge.channel.on === 'function') {
  bridge.channel.on('ping-server', () => {
    emitStatusSnapshot();
  });
  bridge.channel.on('set-runtime-env', envObj => {
    if (envObj && typeof envObj === 'object') {
      for (const [k, v] of Object.entries(envObj)) {
        if (typeof v === 'string' && v.trim()) {
          process.env[k] = v.trim();
        }
      }
    }
  });
}

globalThis.__pineappleMobileServerError = function (err, stage) {
  recordNodeError(stage || 'server-start', err);
};

globalThis.__pineappleMobileServerReady = function (boundPort) {
  activePort = Number(boundPort) || PORT;
  serverReady = true;
  nodeStage = 'ready';
  lastError = null;
  serverUrl = 'http://127.0.0.1:' + activePort;
  console.log('[MobileNode] Express server ready at ' + serverUrl);
  postBridgeEvent('server-ready', {
    ready: true,
    stage: 'ready',
    port: activePort,
    url: serverUrl,
    nodeVersion: process.version,
    writableDir,
  });
  setImmediate(() => {
    pruneStaleTorrentTempDirs();
    for (const [srcPath, destPath] of deferredSeedCopies) {
      try {
        if (!fs.existsSync(destPath)) {
          fs.mkdirSync(path.dirname(destPath), { recursive: true });
          fs.copyFileSync(srcPath, destPath);
        }
      } catch {}
    }
  });
};

process.on('uncaughtException', err => {
  recordNodeError('uncaughtException', err);
});
process.on('unhandledRejection', err => {
  if (!serverReady) {
    recordNodeError('unhandledRejection', err);
  } else {
    console.error('[MobileNode] unhandledRejection:', err);
  }
});

try {
  const serverCjsPath = path.join(__dirname, 'server.cjs');
  const legacyBundlePath = path.join(__dirname, 'server-bundle.cjs');
  const entryPath = fs.existsSync(serverCjsPath) ? serverCjsPath : legacyBundlePath;
  require(entryPath);
} catch (err) {
  recordNodeError('require-bundle', err);
}
