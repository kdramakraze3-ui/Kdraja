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

const SERVER_RUNTIME_PACKAGES = [
  'express',
  'dotenv',
  'ffmpeg-static',
  'torrent-stream',
  '@google/genai',
];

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

function getServerRuntimeDependencies() {
  const rootPkg = readJsonIfExists(path.resolve('package.json')) || {};
  const rootDeps = rootPkg.dependencies || {};
  const serverDeps = {};
  for (const pkgName of SERVER_RUNTIME_PACKAGES) {
    if (rootDeps[pkgName]) {
      serverDeps[pkgName] = rootDeps[pkgName];
    }
  }
  return { rootPkg, serverDeps };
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
  fs.writeFileSync(path.join(dataDest, '.gitkeep'), '', 'utf8');
  for (const dataFile of SERVER_SAFE_DATA_FILES) {
    const src = path.resolve('data', dataFile);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(dataDest, dataFile));
    }
  }
}

async function buildClientApp() {
  console.log('Building separate client app with Vite (dist/public)...');
  await viteBuild();

  // Guarantee no embedded Node.js runtime directory exists inside pure client build output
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

function generateStandaloneServerAppPackage(serverAppDir) {
  const { rootPkg, serverDeps } = getServerRuntimeDependencies();

  fs.rmSync(serverAppDir, { recursive: true, force: true });
  fs.mkdirSync(serverAppDir, { recursive: true });

  // Copy compiled ESM server entrypoint
  fs.copyFileSync(path.resolve('dist/server.mjs'), path.join(serverAppDir, 'server.mjs'));

  // Copy full 1:1 web app static bundle into dist/server-app/public
  const distPublicDir = path.resolve('dist/public');
  if (fs.existsSync(path.join(distPublicDir, 'index.html'))) {
    fs.cpSync(distPublicDir, path.join(serverAppDir, 'public'), {
      recursive: true,
      filter: srcPath => !srcPath.endsWith(`${path.sep}nodejs`) && !srcPath.includes(`${path.sep}nodejs${path.sep}`),
    });
  }

  // Copy dedicated Server On/Off Console UI for /server-console
  const serverUiSrc = path.resolve('server-ui');
  if (fs.existsSync(path.join(serverUiSrc, 'index.html'))) {
    fs.cpSync(serverUiSrc, path.join(serverAppDir, 'server-ui'), { recursive: true });
  }

  // Cross-platform starter wrapper running unified 1:1 web app + playback APIs
  fs.writeFileSync(
    path.join(serverAppDir, 'start.mjs'),
    `process.env.NODE_ENV = process.env.NODE_ENV || 'production';\nawait import('./server.mjs');\n`,
    'utf8'
  );

  // Clean server-only package.json (zero React/Vite/Capacitor bloat)
  const serverPkg = {
    name: 'pineapple-server-app',
    version: rootPkg.version && rootPkg.version !== '0.0.0' ? rootPkg.version : '1.2.0',
    private: true,
    type: 'module',
    description: 'Standalone PINEAPPLE+ Server App with full 1:1 Web App, Playback Proxy, Transmux, and Torrent APIs',
    main: 'server.mjs',
    engines: {
      node: '>=20.0.0',
    },
    scripts: {
      start: 'node start.mjs',
      'start:api-only': 'PINEAPPLE_SERVER_ONLY=1 node start.mjs',
    },
    dependencies: serverDeps,
  };
  fs.writeFileSync(path.join(serverAppDir, 'package.json'), JSON.stringify(serverPkg, null, 2) + '\n', 'utf8');

  // Server environment template
  fs.writeFileSync(
    path.join(serverAppDir, '.env.example'),
    [
      '# PINEAPPLE+ Standalone Server App Configuration',
      'PORT=3000',
      '',
      '# Set PINEAPPLE_SERVER_ONLY=1 only if you want API-only mode without the 1:1 web UI',
      '# PINEAPPLE_SERVER_ONLY=1',
      '',
      '# Security & Owner Vault Auth',
      'SESSION_SECRET=',
      'APP_OWNER_ID=owner',
      'APP_OWNER_PASSWORD=',
      '',
      '# Metadata & Integrations',
      'TMDB_API_KEY=',
      'TMDB_READ_ACCESS_TOKEN=',
      'TVDB_API_KEY=',
      'MDBLIST_API_KEY=',
      'GEMINI_API_KEY=',
      'TRAKT_CLIENT_ID=',
      'TRAKT_CLIENT_SECRET=',
      'SIMKL_CLIENT_ID=',
      'SIMKL_CLIENT_SECRET=',
      'SUPABASE_URL=',
      'SUPABASE_ANON_KEY=',
      '',
      '# Optional comma-separated extra client origins allowed via CORS',
      'CORS_ALLOWED_ORIGINS=',
      '',
    ].join('\n'),
    'utf8'
  );

  // Dockerfile & docker-compose.yml for containerized deployment
  fs.writeFileSync(
    path.join(serverAppDir, 'Dockerfile'),
    [
      'FROM node:22-alpine',
      'RUN apk add --no-cache ffmpeg',
      'WORKDIR /app',
      'COPY package.json ./',
      'RUN npm install --omit=dev --no-audit --no-fund',
      'COPY . .',
      'ENV NODE_ENV=production',
      'ENV PORT=3000',
      'EXPOSE 3000',
      'VOLUME ["/app/data"]',
      'CMD ["npm", "start"]',
      '',
    ].join('\n'),
    'utf8'
  );

  fs.writeFileSync(
    path.join(serverAppDir, 'docker-compose.yml'),
    [
      'services:',
      '  pineapple-server:',
      '    build: .',
      '    container_name: pineapple-server-app',
      '    restart: unless-stopped',
      '    ports:',
      '      - "${PORT:-3000}:3000"',
      '    env_file:',
      '      - path: .env',
      '        required: false',
      '    environment:',
      '      - NODE_ENV=production',
      '    volumes:',
      '      - ./data:/app/data',
      '',
    ].join('\n'),
    'utf8'
  );

  // One-click Unix/macOS/Termux launcher
  const startShPath = path.join(serverAppDir, 'start.sh');
  fs.writeFileSync(
    startShPath,
    [
      '#!/usr/bin/env bash',
      'set -euo pipefail',
      'cd "$(dirname "$0")"',
      '',
      'if [ ! -f ".env" ] && [ -f ".env.example" ]; then',
      '  cp .env.example .env',
      '  echo "Created .env from .env.example"',
      'fi',
      '',
      'if [ ! -d "node_modules" ]; then',
      '  echo "Installing server runtime dependencies..."',
      '  npm install --omit=dev --no-audit --no-fund',
      'fi',
      '',
      'PORT_VAL="${PORT:-3000}"',
      'LAN_IP=$(hostname -I 2>/dev/null | awk \'{print $1}\' || true)',
      'echo "Starting PINEAPPLE+ Standalone Server App (1:1 Web App + Playback APIs) on port ${PORT_VAL}..."',
      'echo "Local Web App: http://127.0.0.1:${PORT_VAL}"',
      'if [ -n "${LAN_IP:-}" ]; then',
      '  echo "Client APK / LAN Web App URL: http://${LAN_IP}:${PORT_VAL}"',
      'fi',
      'exec node start.mjs',
      '',
    ].join('\n'),
    'utf8'
  );
  fs.chmodSync(startShPath, 0o755);

  // One-click Windows launcher
  fs.writeFileSync(
    path.join(serverAppDir, 'start.bat'),
    [
      '@echo off',
      'cd /d "%~dp0"',
      'if not exist ".env" if exist ".env.example" copy ".env.example" ".env" >nul',
      'if not exist "node_modules" (',
      '  echo Installing server runtime dependencies...',
      '  call npm install --omit=dev --no-audit --no-fund',
      ')',
      'echo Starting PINEAPPLE+ Standalone Server App (1:1 Web App + Playback APIs)...',
      'node start.mjs',
      '',
    ].join('\r\n'),
    'utf8'
  );

  // README
  fs.writeFileSync(
    path.join(serverAppDir, 'README.md'),
    [
      '# PINEAPPLE+ Standalone Server App',
      '',
      'Dedicated Node.js Server App bundling the complete **1:1 PINEAPPLE+ Web App** plus full **Playback, Stream Proxy, FFmpeg Transmux, Torrent, and Companion APIs**.',
      '',
      '## Quick Start (Node.js 20+)',
      '1. Copy `.env.example` to `.env` and add your server API keys (optional).',
      '2. Run `./start.sh` (Linux/macOS/Termux) or `start.bat` (Windows), or manually:',
      '   ```bash',
      '   npm install --omit=dev',
      '   npm start',
      '   ```',
      '3. Open `http://localhost:3000` in any browser for the 1:1 Web App, and enter `http://<LAN-IP>:3000` in **Settings -> Separate Backend Server** on your PINEAPPLE+ Android Client APK.',
      '',
      '## Docker',
      '```bash',
      'docker compose up -d --build',
      '```',
      '',
    ].join('\n'),
    'utf8'
  );

  copySafeServerAssets(serverAppDir);
}

async function buildAndroidMobileServerAssets() {
  const nodejsDir = path.resolve('dist/public/nodejs');
  fs.rmSync(nodejsDir, { recursive: true, force: true });
  fs.mkdirSync(nodejsDir, { recursive: true });

  console.log('Building Android Server APK Node runtime bundle (dist/public/nodejs/server.cjs)...');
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

  const { rootPkg } = getServerRuntimeDependencies();
  const mobileServerPkg = {
    name: 'pineapple-android-server',
    version: rootPkg.version && rootPkg.version !== '0.0.0' ? rootPkg.version : '1.2.0',
    private: true,
    main: 'server.cjs',
    scripts: {
      start: 'node server.cjs',
    },
  };
  fs.writeFileSync(path.join(nodejsDir, 'package.json'), JSON.stringify(mobileServerPkg, null, 2) + '\n', 'utf8');
  copySafeServerAssets(nodejsDir);
  // Android AssetManager strips dotfiles (.gitkeep) and fails copyAssetDirectory on empty directories
  fs.rmSync(path.join(nodejsDir, 'data', '.gitkeep'), { force: true });

  // Bundle the full 1:1 Web App inside nodejs/web so http://127.0.0.1:3000/ serves the complete 1:1 app
  // while the Server APK Capacitor WebView opens the dedicated On/Off Server Console UI.
  const distPublicDir = path.resolve('dist/public');
  const nodejsWebDir = path.join(nodejsDir, 'web');
  if (fs.existsSync(path.join(distPublicDir, 'index.html'))) {
    fs.mkdirSync(nodejsWebDir, { recursive: true });
    for (const entry of fs.readdirSync(distPublicDir)) {
      if (entry === 'nodejs') continue;
      fs.cpSync(path.join(distPublicDir, entry), path.join(nodejsWebDir, entry), { recursive: true });
    }
  }

  // Stage dedicated Server On/Off UI for android-configure.mjs --with-nodejs
  const serverUiSrc = path.resolve('server-ui');
  const serverApkUiStage = path.resolve('dist/server-apk-ui');
  fs.rmSync(serverApkUiStage, { recursive: true, force: true });
  if (fs.existsSync(path.join(serverUiSrc, 'index.html'))) {
    fs.cpSync(serverUiSrc, path.join(nodejsDir, 'server-ui'), { recursive: true });
    fs.cpSync(serverUiSrc, serverApkUiStage, { recursive: true });
  }

  // Remove any dotfiles/empty directories in nodejsDir so Android copyAssetDirectory never hits empty dir errors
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

  console.log('Android Server APK Node runtime + 1:1 web assets created (dist/public/nodejs/web + dist/server-apk-ui/).');
}

async function buildServerBundle(options = {}) {
  const { includeAndroidServerCjs = false } = options;

  // Always ensure dist/public exists so dist/server-app includes the full 1:1 web app copy
  if (!fs.existsSync(path.resolve('dist/public/index.html'))) {
    await buildClientApp();
  }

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
      '@google/genai',
      'canvas-confetti',
      'vite',
      '@vitejs/devtools/config',
      'lightningcss',
    ],
    sourcemap: true,
  });

  const serverAppDir = path.resolve('dist/server-app');
  generateStandaloneServerAppPackage(serverAppDir);
  console.log('Standalone server app generated (dist/server.mjs + dist/server-app/ with 1:1 public/ web app).');

  if (includeAndroidServerCjs) {
    await buildAndroidMobileServerAssets();
  }
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const clientOnly = args.has('--client-only') || args.has('--app-only');
  const serverOnly = args.has('--server-only');
  const androidServerApk = args.has('--android-server-apk');

  if (!serverOnly) {
    await buildClientApp();
  }
  if (!clientOnly || androidServerApk) {
    await buildServerBundle({ includeAndroidServerCjs: androidServerApk });
  }
}

main().catch(err => {
  console.error('Build failed:', err);
  process.exit(1);
});
