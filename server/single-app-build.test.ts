import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { getAndroidNativeLibDirs, resetFfmpegResolutionCache } from './stream-transmux.ts';

const ROOT = process.cwd();

test('package.json uses unified single-app build and start scripts without separate server app scripts', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.ok(pkg.scripts.build);
  assert.ok(pkg.scripts['build:app']);
  assert.equal(pkg.scripts.start, 'node dist/server.mjs');
  assert.equal(pkg.scripts['build:server'], undefined);
  assert.equal(pkg.scripts['build:server-app'], undefined);
  assert.equal(pkg.scripts['start:server'], undefined);
});

test('separate server APK workflow and server-ui are removed while single APK workflow bundles Node.js and FFmpeg', () => {
  assert.equal(fs.existsSync(path.join(ROOT, '.github/workflows/build-server-app.yml')), false);
  assert.equal(fs.existsSync(path.join(ROOT, 'server-ui/index.html')), false);

  const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows/build-apk.yml'), 'utf8');
  assert.match(workflow, /@capawesome\/capacitor-nodejs/);
  assert.match(workflow, /--with-android-node/);
  assert.match(workflow, /--with-nodejs/);
  assert.match(workflow, /libffmpeg\.so/);
  assert.match(workflow, /jniLibs/);
  assert.match(workflow, /com\.pineapple\.nuvio/);
  assert.doesNotMatch(workflow, /com\.pineapple\.nuvio\.server/);
});

test('Android config locks applicationId to com.pineapple.nuvio and keeps Node.js plugin classes in ProGuard', () => {
  const buildGradle = fs.readFileSync(path.join(ROOT, 'android/app/build.gradle'), 'utf8');
  assert.match(buildGradle, /applicationId\s+"com\.pineapple\.nuvio"/);
  assert.doesNotMatch(buildGradle, /PINEAPPLE_APP_ID/);

  const proguard = fs.readFileSync(path.join(ROOT, 'android/app/proguard-rules.pro'), 'utf8');
  assert.match(proguard, /io\.capawesome\.capacitorjs\.plugins\.nodejs\.\*\*/);
});

test('unified --with-android-node build bundles main app UI and nodejs/server.cjs without duplicate web dir or node_modules', () => {
  const nodejsOutDir = path.join(ROOT, 'dist/public/nodejs');
  const androidPublicDir = path.join(ROOT, 'android/app/src/main/assets/public');
  try {
    execFileSync('node', ['scripts/build.mjs', '--with-android-node'], {
      cwd: ROOT,
      stdio: 'pipe',
    });
    execFileSync('node', ['scripts/android-configure.mjs', '--with-nodejs'], {
      cwd: ROOT,
      stdio: 'pipe',
    });

    assert.equal(fs.existsSync(path.join(nodejsOutDir, 'server.cjs')), true);
    assert.equal(fs.existsSync(path.join(nodejsOutDir, 'node_modules')), false);
    assert.equal(fs.existsSync(path.join(nodejsOutDir, 'web')), false);
    assert.equal(fs.existsSync(path.join(ROOT, 'dist/server-app')), false);
    assert.equal(fs.existsSync(path.join(ROOT, 'dist/server-apk-ui')), false);

    const capConfig = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'android/app/src/main/assets/capacitor.config.json'), 'utf8')
    );
    assert.equal(capConfig.appId, 'com.pineapple.nuvio');
    assert.equal(capConfig.appName, 'PINEAPPLE+');
    assert.equal(capConfig.plugins?.Nodejs?.nodeDir, 'nodejs');
    assert.equal(capConfig.plugins?.Nodejs?.startMode, 'manual');

    const rootIndexHtml = fs.readFileSync(path.join(androidPublicDir, 'index.html'), 'utf8');
    assert.doesNotMatch(rootIndexHtml, /PINEAPPLE\+ SERVER/i);
    assert.equal(fs.existsSync(path.join(androidPublicDir, 'nodejs/server.cjs')), true);
  } finally {
    fs.rmSync(nodejsOutDir, { recursive: true, force: true });
    execFileSync('node', ['scripts/android-configure.mjs'], {
      cwd: ROOT,
      stdio: 'pipe',
    });
  }
});

test('embeddedLocalServer forwards nativeLibraryDir FFmpeg env and starts ServerService foreground service', () => {
  const source = fs.readFileSync(path.join(ROOT, 'src/services/embeddedLocalServer.ts'), 'utf8');
  assert.match(source, /bootEmbeddedNodeIfAvailable/);
  assert.doesNotMatch(source, /bootServerApkNodeIfAvailable/);
  assert.match(source, /ServerService/);
  assert.match(source, /getRuntimeInfo/);
  assert.match(source, /PINEAPPLE_NATIVE_LIB_DIR/);
  assert.match(source, /FFMPEG_PATH/);
  assert.match(source, /serverService\.start\(\{\s*port:\s*3000\s*\}\)/);
});

test('stream-transmux resolves PINEAPPLE_NATIVE_LIB_DIR', () => {
  const fakeLibDir = path.join(os.tmpdir(), `pineapple-lib-${Date.now()}`);
  const prevDir = process.env.PINEAPPLE_NATIVE_LIB_DIR;
  try {
    process.env.PINEAPPLE_NATIVE_LIB_DIR = fakeLibDir;
    resetFfmpegResolutionCache();
    const dirs = getAndroidNativeLibDirs();
    assert.equal(dirs.includes(fakeLibDir), true);
  } finally {
    if (prevDir === undefined) {
      delete process.env.PINEAPPLE_NATIVE_LIB_DIR;
    } else {
      process.env.PINEAPPLE_NATIVE_LIB_DIR = prevDir;
    }
    resetFfmpegResolutionCache();
  }
});

test('unified dist/server.mjs reports architecture unified and has no /api/server-console/info endpoint', async () => {
  const serverEntry = path.join(ROOT, 'dist/server.mjs');
  assert.equal(fs.existsSync(serverEntry), true, 'Run npm run build before this test');

  const port = 3400 + Math.floor(Math.random() * 200);
  const child = spawn(process.execPath, [serverEntry], {
    cwd: ROOT,
    env: { ...process.env, NODE_ENV: 'production', PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    let healthy = false;
    let healthJson: any = null;
    for (let i = 0; i < 40; i++) {
      try {
        const res = await fetch(`http://127.0.0.1:${port}/api/health`);
        if (res.ok) {
          healthJson = await res.json();
          healthy = true;
          break;
        }
      } catch {
        // wait for startup
      }
      await new Promise((r) => setTimeout(r, 200));
    }

    assert.equal(healthy, true, 'Unified server did not become healthy');
    assert.equal(healthJson?.architecture, 'unified');
    assert.equal(healthJson?.service, 'Nuvio Companion Backend');

    const consoleInfoRes = await fetch(`http://127.0.0.1:${port}/api/server-console/info`);
    const contentType = consoleInfoRes.headers.get('content-type') || '';
    if (consoleInfoRes.ok) {
      assert.doesNotMatch(contentType, /application\/json/i);
    }
  } finally {
    child.kill('SIGTERM');
  }
});
