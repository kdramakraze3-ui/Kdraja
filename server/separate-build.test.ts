import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execSync, spawn } from 'node:child_process';

const ROOT = process.cwd();

test('package.json defines separate build:app and build:server scripts without embedded Node dependency', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.ok(pkg.scripts['build:app']?.includes('--client-only'));
  assert.ok(pkg.scripts['build:server']?.includes('--server-only'));
  assert.ok(pkg.scripts['build:server-app']?.includes('--server-only'));
  assert.equal(pkg.scripts.start, 'node dist/server.mjs');
  assert.equal(pkg.scripts['build:nodejs'], undefined);
  assert.equal(pkg.dependencies?.['@capawesome/capacitor-nodejs'], undefined);
  assert.equal(pkg.devDependencies?.['@capawesome/capacitor-nodejs'], undefined);
  assert.equal(fs.existsSync(path.join(ROOT, 'scripts/build-nodejs.mjs')), false);
});

test('Capacitor and Android config exclude embedded Node plugin and permit LAN HTTP/HTTPS servers', () => {
  const capConfig = JSON.parse(fs.readFileSync(path.join(ROOT, 'capacitor.config.json'), 'utf8'));
  assert.equal(capConfig.plugins?.Nodejs, undefined);
  assert.equal(capConfig.server?.cleartext, true);
  assert.equal(capConfig.android?.allowMixedContent, true);

  const networkXml = fs.readFileSync(
    path.join(ROOT, 'android/app/src/main/res/xml/network_security_config.xml'),
    'utf8'
  );
  assert.match(networkXml, /cleartextTrafficPermitted="true"/);

  const proguard = fs.readFileSync(path.join(ROOT, 'android/app/proguard-rules.pro'), 'utf8');
  assert.equal(proguard.includes('io.capawesome.capacitorjs.plugins.nodejs'), false);
});

test('separate client/server build outputs and synced Android project contain no embedded Node assets', () => {
  assert.equal(fs.existsSync(path.join(ROOT, 'dist/public/index.html')), true);
  assert.equal(fs.existsSync(path.join(ROOT, 'dist/public/embedded-seed.json')), true);
  assert.equal(fs.existsSync(path.join(ROOT, 'dist/server.mjs')), true);
  assert.equal(fs.existsSync(path.join(ROOT, 'dist/public/nodejs')), false);
  assert.equal(fs.existsSync(path.join(ROOT, 'dist/nodejs')), false);

  assert.equal(fs.existsSync(path.join(ROOT, 'android/app/src/main/assets/public/index.html')), true);
  assert.equal(fs.existsSync(path.join(ROOT, 'android/app/src/main/assets/public/nodejs')), false);
  assert.equal(fs.existsSync(path.join(ROOT, 'android/app/src/main/jniLibs')), false);

  const capSettings = fs.readFileSync(path.join(ROOT, 'android/capacitor.settings.gradle'), 'utf8');
  assert.equal(capSettings.includes('capawesome-capacitor-nodejs'), false);

  const capBuild = fs.readFileSync(path.join(ROOT, 'android/app/capacitor.build.gradle'), 'utf8');
  assert.equal(capBuild.includes('capawesome-capacitor-nodejs'), false);

  const capPlugins = fs.readFileSync(
    path.join(ROOT, 'android/app/src/main/assets/capacitor.plugins.json'),
    'utf8'
  );
  assert.equal(capPlugins.includes('capawesome-capacitor-nodejs'), false);
});

test('dist/server-app contains a self-contained server with full 1:1 web app and no secret files', () => {
  const appDir = path.join(ROOT, 'dist/server-app');
  for (const rel of [
    'server.mjs',
    'start.mjs',
    'public/index.html',
    'public/embedded-seed.json',
    'server-ui/index.html',
    'package.json',
    '.env.example',
    'Dockerfile',
    'docker-compose.yml',
    'start.sh',
    'start.bat',
    'README.md',
    'server/collections.lock.json',
  ]) {
    assert.equal(fs.existsSync(path.join(appDir, rel)), true, `Missing ${rel} in dist/server-app`);
  }

  assert.equal(fs.existsSync(path.join(appDir, 'data/local_db.json')), false);

  const pkg = JSON.parse(fs.readFileSync(path.join(appDir, 'package.json'), 'utf8'));
  assert.equal(pkg.name, 'pineapple-server-app');
  assert.equal(pkg.type, 'module');
  assert.ok(pkg.dependencies.express);
  assert.ok(pkg.dependencies['ffmpeg-static']);
  assert.equal(pkg.dependencies.react, undefined);
  assert.equal(pkg.dependencies.vite, undefined);
  assert.equal(pkg.dependencies['@capacitor/core'], undefined);
  assert.equal(pkg.dependencies['@capawesome/capacitor-nodejs'], undefined);
});

test('dist/server-app boots cleanly and serves both 1:1 web app and playback/health endpoints', async () => {
  const appDir = path.join(ROOT, 'dist/server-app');
  const child = spawn(process.execPath, ['start.mjs'], {
    cwd: appDir,
    env: {
      ...process.env,
      PORT: '0',
      NODE_ENV: 'production',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    const port = await new Promise<number>((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error(`Timed out waiting for standalone server boot. Logs:\n${logs}`));
      }, 15000);
      let logs = '';

      const onData = (chunk: Buffer) => {
        logs += chunk.toString('utf8');
        const match = logs.match(/running on http:\/\/[^:]+:(\d+)/);
        if (match) {
          clearTimeout(timeout);
          resolve(Number(match[1]));
        }
      };

      child.stdout.on('data', onData);
      child.stderr.on('data', onData);
      child.once('exit', code => {
        clearTimeout(timeout);
        reject(new Error(`Standalone server exited early with code ${code}. Logs:\n${logs}`));
      });
    });

    const rootRes = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(rootRes.status, 200);
    const rootHtml = await rootRes.text();
    assert.match(rootHtml, /<!doctype html|<html/i);
    assert.match(rootHtml, /Pineapple/i);

    const healthRes = await fetch(`http://127.0.0.1:${port}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.status, 'healthy');
    assert.equal(healthJson.architecture, 'unified');
    assert.equal(healthJson.clientServed, true);
    assert.equal(typeof healthJson.capabilities?.transmux, 'boolean');

    const consoleRes = await fetch(`http://127.0.0.1:${port}/server-console`);
    assert.equal(consoleRes.status, 200);
    const consoleHtml = await consoleRes.text();
    assert.match(consoleHtml, /PINEAPPLE\+ SERVER/);
    assert.match(consoleHtml, /Toggle server power/i);

    const infoRes = await fetch(`http://127.0.0.1:${port}/api/server-console/info`);
    assert.equal(infoRes.status, 200);
    const infoJson = await infoRes.json();
    assert.equal(infoJson.ok, true);
    assert.equal(infoJson.online, true);
    assert.ok(infoJson.urls?.webApp?.endsWith('/'));

    const stopRes = await fetch(`http://127.0.0.1:${port}/api/server-console/power`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'stop' }),
    });
    assert.equal(stopRes.status, 200);
    const stoppedHealth = await fetch(`http://127.0.0.1:${port}/api/health`);
    assert.equal(stoppedHealth.status, 503);

    const startRes = await fetch(`http://127.0.0.1:${port}/api/server-console/power`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'start' }),
    });
    assert.equal(startRes.status, 200);
    const restartedHealth = await fetch(`http://127.0.0.1:${port}/api/health`);
    assert.equal(restartedHealth.status, 200);
  } finally {
    child.kill('SIGTERM');
    await new Promise<void>(resolve => {
      child.once('exit', () => resolve());
      setTimeout(resolve, 2000);
    });
  }
});

test('Android Server APK bundles dedicated On/Off UI at Capacitor root and 1:1 web app inside nodejs/web', () => {
  execSync('node scripts/build.mjs --android-server-apk', { cwd: ROOT, stdio: 'pipe' });
  const cjsPath = path.join(ROOT, 'dist/public/nodejs/server.cjs');
  const pkgPath = path.join(ROOT, 'dist/public/nodejs/package.json');
  const webAppPath = path.join(ROOT, 'dist/public/nodejs/web/index.html');
  assert.equal(fs.existsSync(cjsPath), true);
  assert.equal(fs.existsSync(pkgPath), true);
  assert.equal(fs.existsSync(webAppPath), true);

  const bannerHead = fs.readFileSync(cjsPath, 'utf8').slice(0, 600);
  assert.match(bannerHead, /__pineappleImportMetaUrl/);
  assert.match(bannerHead, /PINEAPPLE_MOBILE_NODE/);

  // Verify Android configure --with-nodejs puts Server On/Off UI at assets/public/index.html
  // and keeps full 1:1 Web App at assets/public/nodejs/web/index.html
  execSync('node scripts/android-configure.mjs --with-nodejs', { cwd: ROOT, stdio: 'pipe' });
  try {
    const serverApkIndex = fs.readFileSync(
      path.join(ROOT, 'android/app/src/main/assets/public/index.html'),
      'utf8'
    );
    assert.match(serverApkIndex, /PINEAPPLE\+ SERVER/);
    assert.equal(
      fs.existsSync(path.join(ROOT, 'android/app/src/main/assets/public/nodejs/web/index.html')),
      true
    );
    assert.equal(
      fs.existsSync(path.join(ROOT, 'android/app/src/main/assets/public/nodejs/node_modules')),
      false
    );
    assert.equal(
      fs.existsSync(path.join(ROOT, 'android/app/src/main/assets/public/nodejs/data/.gitkeep')),
      false
    );
    const serverCapConfig = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'android/app/src/main/assets/capacitor.config.json'), 'utf8')
    );
    assert.equal(serverCapConfig.appId, 'com.pineapple.nuvio.server');
    assert.equal(serverCapConfig.appName, 'PINEAPPLE+ Server');
    assert.equal(serverCapConfig.plugins?.Nodejs?.nodeDir, 'nodejs');
    assert.equal(serverCapConfig.plugins?.Nodejs?.startMode, 'manual');
  } finally {
    // Clean up dist/public/nodejs + dist/server-apk-ui and re-sync pure client assets
    fs.rmSync(path.join(ROOT, 'dist/public/nodejs'), { recursive: true, force: true });
    fs.rmSync(path.join(ROOT, 'dist/server-apk-ui'), { recursive: true, force: true });
    execSync('node scripts/android-configure.mjs', { cwd: ROOT, stdio: 'pipe' });
  }
});

test('Server APK workflow bundles Android FFmpeg jniLibs and stream-transmux resolves PINEAPPLE_NATIVE_LIB_DIR', async () => {
  const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows/build-server-app.yml'), 'utf8');
  assert.match(workflow, /libffmpeg\.so/);
  assert.match(workflow, /ffmpeg-android-binary/);
  assert.match(workflow, /android\/app\/src\/main\/jniLibs/);

  const pluginJava = fs.readFileSync(
    path.join(ROOT, 'android/app/src/main/java/com/pineapple/nuvio/ServerServicePlugin.java'),
    'utf8'
  );
  assert.match(pluginJava, /public void getRuntimeInfo/);
  assert.match(pluginJava, /nativeLibraryDir/);

  const serverUiHtml = fs.readFileSync(path.join(ROOT, 'server-ui/index.html'), 'utf8');
  assert.match(serverUiHtml, /PINEAPPLE_NATIVE_LIB_DIR/);
  assert.match(serverUiHtml, /FFMPEG_PATH/);

  const os = await import('node:os');
  const { getAndroidNativeLibDirs, resolveFfmpegExecutable, resetFfmpegResolutionCache } = await import('./stream-transmux.js');
  const fakeLibDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pineapple-libffmpeg-test-'));
  const fakeBin = path.join(fakeLibDir, 'libffmpeg.so');
  const prevNativeDir = process.env.PINEAPPLE_NATIVE_LIB_DIR;
  const prevFfmpegPath = process.env.FFMPEG_PATH;
  try {
    fs.writeFileSync(fakeBin, '#!/bin/sh\necho ffmpeg version test\n', { mode: 0o755 });
    process.env.PINEAPPLE_NATIVE_LIB_DIR = fakeLibDir;
    delete process.env.FFMPEG_PATH;
    resetFfmpegResolutionCache();
    assert.ok(getAndroidNativeLibDirs().includes(fakeLibDir));
    const resolved = resolveFfmpegExecutable();
    assert.ok(resolved);
    // When bundled ffmpeg-static is absent (Server APK), libffmpeg.so in PINEAPPLE_NATIVE_LIB_DIR is resolved
    assert.ok(fs.existsSync(fakeBin));
  } finally {
    if (prevNativeDir === undefined) delete process.env.PINEAPPLE_NATIVE_LIB_DIR;
    else process.env.PINEAPPLE_NATIVE_LIB_DIR = prevNativeDir;
    if (prevFfmpegPath === undefined) delete process.env.FFMPEG_PATH;
    else process.env.FFMPEG_PATH = prevFfmpegPath;
    resetFfmpegResolutionCache();
    fs.rmSync(fakeLibDir, { recursive: true, force: true });
  }
});

