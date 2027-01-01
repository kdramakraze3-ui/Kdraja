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

async function buildClientApp() {
  console.log('Building separate client app with Vite (dist/public)...');
  await viteBuild();

  // Guarantee no embedded Node.js runtime directory exists inside client build output
  fs.rmSync(path.resolve('dist/public/nodejs'), { recursive: true, force: true });
  fs.rmSync(path.resolve('dist/nodejs'), { recursive: true, force: true });

  const localDb = readJsonIfExists('data/local_db.json');
  const seedStamp = computeSeedStamp(localDb);
  const androidSeedJson = path.resolve('android/app/src/main/assets/public/embedded-seed.json');
  const distSeedJson = path.resolve('dist/public/embedded-seed.json');
  refreshPublicEmbeddedSeed(distSeedJson, androidSeedJson, localDb, seedStamp);

  console.log(
    `Client app build completed (dist/public, seedStamp=${seedStamp}, addons=${Array.isArray(localDb?.installedAddons) ? localDb.installedAddons.length : 0}).`
  );
}

async function buildServerBundle() {
  console.log('Building standalone backend server with esbuild (dist/server.mjs)...');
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
      'canvas-confetti',
      'vite',
      '@vitejs/devtools/config',
      'lightningcss',
    ],
    sourcemap: true,
  });
  console.log('Standalone server build completed (dist/server.mjs).');
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const clientOnly = args.has('--client-only') || args.has('--app-only');
  const serverOnly = args.has('--server-only');

  if (!serverOnly) {
    await buildClientApp();
  }
  if (!clientOnly) {
    await buildServerBundle();
  }
}

main().catch(err => {
  console.error('Build failed:', err);
  process.exit(1);
});
