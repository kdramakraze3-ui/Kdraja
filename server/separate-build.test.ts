import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('package.json defines separate build:app and build:server scripts without embedded Node dependency', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.ok(pkg.scripts['build:app']?.includes('--client-only'));
  assert.ok(pkg.scripts['build:server']?.includes('--server-only'));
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
