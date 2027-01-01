import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { build as viteBuild } from 'vite';
import esbuild from 'esbuild';

const PUBLIC_SEED_SECRET_FIELDS = new Set([
  'tmdbApiKey',
  'tmdbReadAccessToken',
  'tvdbApiKey',
  'mdblistApiKey',
  'nuvioAccessToken',
  'traktAccessToken',
  'traktClientSecret',
  'supabaseAnonKey',
]);

const SERVER_SAFE_DATA_FILES = [
  'collections.config.json',
  'verified_essentials_cache.json',
  'news_hub_cache.json',
  'content_region_cache.json',
  'event_timeline_cache.json',
  'fribb_anime_lists_cache.json',
];

function readJsonIfExists(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function computeSeedStamp(localDb) {
  const payload = JSON.stringify({
    settings: localDb?.settings || {},
    installedAddons: localDb?.installedAddons || [],
    profiles: localDb?.profiles || [],
    pageLayouts: localDb?.pageLayouts || {},
    brandListsConfig: localDb?.brandListsConfig || {},
    manualHomeRows: localDb?.manualHomeRows || [],
  });
  return crypto.createHash('sha256').update(payload).digest('hex').slice(0, 16);
}

function sanitizeSettingsForPublicSeed(settings) {
  const out = {};
  if (!settings || typeof settings !== 'object') return out;
  for (const [k, v] of Object.entries(settings)) {
    if (PUBLIC_SEED_SECRET_FIELDS.has(k)) continue;
    if (k === 'oauthOverrides' && v && typeof v === 'object') {
      const sanitizedOAuth = {};
      for (const [svc, cfg] of Object.entries(v)) {
        if (!cfg || typeof cfg !== 'object') continue;
        const cleanCfg = { ...cfg };
        delete cleanCfg.clientSecret;
        sanitizedOAuth[svc] = cleanCfg;
      }
      out.oauthOverrides = sanitizedOAuth;
      continue;
    }
    out[k] = v;
  }
  return out;
}

function refreshPublicEmbeddedSeed(distSeedJson, androidSeedJson, localDb, seedStamp) {
  const baseSeed = readJsonIfExists(androidSeedJson) || readJsonIfExists(distSeedJson) || {};
  const existingDb = baseSeed.db && typeof baseSeed.db === 'object' ? baseSeed.db : {};
  const collections = readJsonIfExists('data/collections.config.json') || baseSeed.collections || [];
  const newsHub = readJsonIfExists('data/news_hub_cache.json') || baseSeed.newsHub || null;
  const verifiedEssentials =
    readJsonIfExists('data/verified_essentials_cache.json') || baseSeed.verifiedEssentials || {};

  const refreshedDb = {
    ...existingDb,
    settings: {
      ...(existingDb.settings || {}),
      ...sanitizeSettingsForPublicSeed(localDb?.settings),
    },
    profiles:
      Array.isArray(localDb?.profiles) && localDb.profiles.length > 0
        ? localDb.profiles
        : existingDb.profiles || [],
    currentProfileId: localDb?.currentProfileId || existingDb.currentProfileId || 'profile-pineapple',
    tracking: Array.isArray(localDb?.tracking) ? localDb.tracking : existingDb.tracking || [],
    continueWatching: Array.isArray(localDb?.continueWatching)
      ? localDb.continueWatching
      : existingDb.continueWatching || [],
    watchHistory: Array.isArray(localDb?.watchHistory) ? localDb.watchHistory : existingDb.watchHistory || [],
    lists: Array.isArray(localDb?.lists) ? localDb.lists : existingDb.lists || [],
    manualHomeRows: Array.isArray(localDb?.manualHomeRows)
      ? localDb.manualHomeRows
      : existingDb.manualHomeRows || [],
    installedAddons:
      Array.isArray(localDb?.installedAddons) && localDb.installedAddons.length > 0
        ? localDb.installedAddons
        : existingDb.installedAddons || [],
    pageLayouts: localDb?.pageLayouts || existingDb.pageLayouts || {},
    brandListsConfig:
      localDb?.brandListsConfig && Object.keys(localDb.brandListsConfig).length > 0
        ? localDb.brandListsConfig
        : existingDb.brandListsConfig || {},
    editorialCodes: localDb?.editorialCodes || existingDb.editorialCodes || {},
    permanentQuotes: localDb?.permanentQuotes || existingDb.permanentQuotes || {},
    quoteSelections: localDb?.quoteSelections || existingDb.quoteSelections || {},
    idMappings: Array.isArray(localDb?.idMappings) ? localDb.idMappings : existingDb.idMappings || [],
  };
  delete refreshedDb.ownerVault;

  const refreshedSeed = {
    ...baseSeed,
    version: Math.max(3, Number(baseSeed.version || 0)),
    seedStamp,
    generatedAt: new Date().toISOString(),
    db: refreshedDb,
    collections,
    newsHub,
    verifiedEssentials,
  };

  fs.mkdirSync(path.dirname(distSeedJson), { recursive: true });
  fs.writeFileSync(distSeedJson, JSON.stringify(refreshedSeed), 'utf8');
}

function copySafeServerAssets(targetDir) {
  const lockSrc = path.resolve('server/collections.lock.json');
  if (fs.existsSync(lockSrc)) {
    fs.mkdirSync(path.join(targetDir, 'server'), { recursive: true });
    fs.copyFileSync(lockSrc, path.join(targetDir, 'server/collections.lock.json'));
  }

  const aistudioSrc = path.resolve('public/assets/aistudio');
  if (fs.existsSync(aistudioSrc)) {
    const aistudioDest = path.join(targetDir, 'public/assets/aistudio');
    fs.mkdirSync(aistudioDest, { recursive: true });
    for (const file of fs.readdirSync(aistudioSrc)) {
      if (file.endsWith('.json')) {
        fs.copyFileSync(path.join(aistudioSrc, file), path.join(aistudioDest, file));
      }
    }
  }

  const dataDest = path.join(targetDir, 'data');
  fs.mkdirSync(dataDest, { recursive: true });
  for (const dataFile of SERVER_SAFE_DATA_FILES) {
    const src = path.resolve('data', dataFile);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(dataDest, dataFile));
    }
  }
}

async function buildClientApp() {
  console.log('Building unified web app with Vite (dist/public)...');
  await viteBuild();

  fs.rmSync(path.resolve('dist/public/nodejs'), { recursive: true, force: true });
  fs.rmSync(path.resolve('dist/nodejs'), { recursive: true, force: true });
  fs.rmSync(path.resolve('dist/server-app'), { recursive: true, force: true });
  fs.rmSync(path.resolve('dist/server-apk-ui'), { recursive: true, force: true });

  const localDb = readJsonIfExists('data/local_db.json');
  const seedStamp = computeSeedStamp(localDb);
  const androidSeedJson = path.resolve('android/app/src/main/assets/public/embedded-seed.json');
  const distSeedJson = path.resolve('dist/public/embedded-seed.json');
  refreshPublicEmbeddedSeed(distSeedJson, androidSeedJson, localDb, seedStamp);

  console.log(
    `Web app build completed (dist/public, seedStamp=${seedStamp}, addons=${Array.isArray(localDb?.installedAddons) ? localDb.installedAddons.length : 0}).`
  );
}

async function buildAndroidEmbeddedNodeAssets() {
  const nodejsDir = path.resolve('dist/public/nodejs');
  fs.rmSync(nodejsDir, { recursive: true, force: true });
  fs.mkdirSync(nodejsDir, { recursive: true });

  console.log('Building unified Android APK embedded Node runtime (dist/public/nodejs/server.cjs)...');
  await esbuild.build({
    entryPoints: ['server.ts'],
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'cjs',
    outfile: path.join(nodejsDir, 'server.cjs'),
    banner: {
      js: [
        'process.env.PINEAPPLE_MOBILE_NODE = process.env.PINEAPPLE_MOBILE_NODE || "1";',
        'process.env.NODE_ENV = process.env.NODE_ENV || "production";',
        'const __pineappleCjsPath = typeof __filename === "string" ? __filename : require("path").resolve(process.cwd(), "server.cjs");',
        'const __pineappleImportMetaUrl = require("url").pathToFileURL(__pineappleCjsPath).href;',
        'try { process.chdir(require("path").dirname(__pineappleCjsPath)); } catch {}',
        'let __pineappleBridge = null;',
        'try { __pineappleBridge = require("bridge"); } catch {}',
        'globalThis.__pineappleMobileServerReady = function(port) {',
        '  try { __pineappleBridge && __pineappleBridge.channel && __pineappleBridge.channel.post("server-log", { type: "ready", port: port }); } catch {}',
        '};',
        'globalThis.__pineappleMobileServerError = function(err, stage) {',
        '  try { __pineappleBridge && __pineappleBridge.channel && __pineappleBridge.channel.post("server-log", { type: "error", stage: stage || "boot", message: String(err && err.message || err || "Unknown server error") }); } catch {}',
        '};',
      ].join('\n'),
    },
    define: {
      'import.meta.url': '__pineappleImportMetaUrl',
    },
    external: [
      'ffmpeg-static',
      'dashjs',
      'hls.js',
      'mpegts.js',
      'canvas-confetti',
      'vite',
      '@vitejs/devtools/config',
      'lightningcss',
      'bridge',
    ],
    sourcemap: false,
  });

  const rootPkg = readJsonIfExists(path.resolve('package.json')) || {};
  const mobileServerPkg = {
    name: 'pineapple-android-embedded-server',
    version: rootPkg.version && rootPkg.version !== '0.0.0' ? rootPkg.version : '1.2.0',
    private: true,
    main: 'server.cjs',
    scripts: {
      start: 'node server.cjs',
    },
  };
  fs.writeFileSync(path.join(nodejsDir, 'package.json'), JSON.stringify(mobileServerPkg, null, 2) + '\n', 'utf8');
  copySafeServerAssets(nodejsDir);

  // Remove dotfiles/empty directories so Android AssetManager copyAssetDirectory never fails
  const pruneEmptyOrHidden = dirPath => {
    if (!fs.existsSync(dirPath)) return;
    for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
      const full = path.join(dirPath, entry.name);
      if (entry.name.startsWith('.')) {
        fs.rmSync(full, { recursive: true, force: true });
        continue;
      }
      if (entry.isDirectory()) {
        pruneEmptyOrHidden(full);
        if (fs.readdirSync(full).length === 0) {
          fs.rmdirSync(full);
        }
      }
    }
  };
  pruneEmptyOrHidden(nodejsDir);

  console.log('Embedded Node runtime ready (dist/public/nodejs/server.cjs).');
}

async function buildServerBundle() {
  console.log('Building unified backend server with esbuild (dist/server.mjs)...');
  await esbuild.build({
    entryPoints: ['server.ts'],
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'esm',
    outfile: 'dist/server.mjs',
    external: [
      'express',
      'dotenv',
      'torrent-stream',
      'dashjs',
      'hls.js',
      'mpegts.js',
      'ffmpeg-static',
      '@ffmpeg/ffmpeg',
      '@ffmpeg/util',
      '@google/genai',
      'canvas-confetti',
      'vite',
      '@vitejs/devtools/config',
      'lightningcss',
    ],
    sourcemap: true,
  });
  console.log('Unified backend server ready (dist/server.mjs).');
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const clientOnly = args.has('--client-only') || args.has('--app-only');
  const withAndroidNode = args.has('--with-android-node') || args.has('--with-nodejs');

  await buildClientApp();
  if (!clientOnly) {
    await buildServerBundle();
  }
  if (withAndroidNode) {
    await buildAndroidEmbeddedNodeAssets();
  }
}

main().catch(err => {
  console.error('Build failed:', err);
  process.exit(1);
});
