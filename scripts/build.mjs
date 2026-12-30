import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { build as viteBuild } from 'vite';
import esbuild from 'esbuild';
import { buildNodejsBundle } from './build-nodejs.mjs';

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

function copyRecursiveIfExists(src, dest, options = {}) {
  if (!fs.existsSync(src)) return false;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src, dest, {
    recursive: true,
    force: true,
    filter: options.filter
  });
  return true;
}

function buildEmbeddedSeedFiles(nodejsSeedDir) {
  fs.rmSync(nodejsSeedDir, { recursive: true, force: true });
  fs.mkdirSync(nodejsSeedDir, { recursive: true });

  // Copy local runtime JSON databases & caches into seed-files/data/
  if (fs.existsSync('data')) {
    copyRecursiveIfExists('data', path.join(nodejsSeedDir, 'data'));
  }

  // Stamp seed-meta.json so Android APK upgrades know when to merge updated settings/addons/keys once
  const localDb = readJsonIfExists('data/local_db.json');
  const seedStamp = computeSeedStamp(localDb);
  fs.writeFileSync(
    path.join(nodejsSeedDir, 'seed-meta.json'),
    JSON.stringify(
      {
        seedStamp,
        generatedAt: new Date().toISOString(),
        addonCount: Array.isArray(localDb?.installedAddons) ? localDb.installedAddons.length : 0,
        hasPosterUrlPattern: Boolean(String(localDb?.settings?.posterUrlPattern || '').trim()),
      },
      null,
      2
    ) + '\n',
    'utf8'
  );

  // Copy collections lock file if present
  if (fs.existsSync('server/collections.lock.json')) {
    copyRecursiveIfExists(
      'server/collections.lock.json',
      path.join(nodejsSeedDir, 'server/collections.lock.json')
    );
  }

  // Copy public assets & manifest (omit large Screenshot_* reference captures from Node seed-files)
  if (fs.existsSync('public/manifest.json')) {
    copyRecursiveIfExists('public/manifest.json', path.join(nodejsSeedDir, 'public/manifest.json'));
  }
  if (fs.existsSync('public/assets')) {
    copyRecursiveIfExists('public/assets', path.join(nodejsSeedDir, 'public/assets'), {
      filter: srcPath => {
        const base = path.basename(srcPath);
        if (base.startsWith('Screenshot_')) return false;
        try {
          if (fs.statSync(srcPath).isDirectory()) return true;
        } catch {
          return false;
        }
        return base.toLowerCase().endsWith('.json');
      }
    });
  }

  return { localDb, seedStamp };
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

async function main() {
  console.log('Building frontend with Vite...');
  await viteBuild();

  console.log('Building server with esbuild...');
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

  // Build self-contained embedded Node.js server bundle (dist/nodejs/server.cjs -> dist/public/nodejs/server.cjs)
  const nodejsOutDir = path.resolve('dist/public/nodejs');
  fs.mkdirSync(nodejsOutDir, { recursive: true });
  await buildNodejsBundle({ copyToPublic: true });

  // Copy embedded Node entrypoint, seed-merge helper & package.json + seed files
  const androidNodeDir = path.resolve('android/app/src/main/assets/public/nodejs');
  const indexCjsSrc = path.join(androidNodeDir, 'index.cjs');
  const seedMergeSrc = path.join(androidNodeDir, 'seed-merge.cjs');
  const pkgJsonSrc = path.join(androidNodeDir, 'package.json');

  if (fs.existsSync(indexCjsSrc)) {
    fs.copyFileSync(indexCjsSrc, path.join(nodejsOutDir, 'index.cjs'));
  }
  if (fs.existsSync(seedMergeSrc)) {
    fs.copyFileSync(seedMergeSrc, path.join(nodejsOutDir, 'seed-merge.cjs'));
  }
  if (fs.existsSync(pkgJsonSrc)) {
    fs.copyFileSync(pkgJsonSrc, path.join(nodejsOutDir, 'package.json'));
  } else {
    fs.writeFileSync(
      path.join(nodejsOutDir, 'package.json'),
      JSON.stringify(
        {
          name: 'pineapple-mobile-server',
          version: '1.0.0',
          private: true,
          main: 'index.cjs',
        },
        null,
        2
      ) + '\n',
      'utf8'
    );
  }

  const { localDb, seedStamp } = buildEmbeddedSeedFiles(path.join(nodejsOutDir, 'seed-files'));

  // Refresh embedded-seed.json with latest posterUrlPattern, addons, preferences & layouts
  const androidSeedJson = path.resolve('android/app/src/main/assets/public/embedded-seed.json');
  const distSeedJson = path.resolve('dist/public/embedded-seed.json');
  refreshPublicEmbeddedSeed(distSeedJson, androidSeedJson, localDb, seedStamp);

  console.log(
    `Build completed successfully (web + server + embedded local Node bundle, seedStamp=${seedStamp}, addons=${Array.isArray(localDb?.installedAddons) ? localDb.installedAddons.length : 0}).`
  );
}

main().catch(err => {
  console.error('Build failed:', err);
  process.exit(1);
});
