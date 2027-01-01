import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const androidDir = path.resolve(rootDir, 'android');
const androidAppDir = path.resolve(androidDir, 'app');
const androidAssetsDir = path.resolve(androidAppDir, 'src/main/assets');
const androidPublicDir = path.resolve(androidAssetsDir, 'public');

function toUnixPath(p) {
  return p.split(path.sep).join('/');
}

function getGradlePackageName(pkgId) {
  return pkgId.replace(/^@/, '').replace(/\//g, '-');
}

function findJavaFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...findJavaFiles(fullPath));
    } else if (entry.isFile() && (entry.name.endsWith('.java') || entry.name.endsWith('.kt'))) {
      results.push(fullPath);
    }
  }
  return results;
}

function discoverCapacitorPlugins(pkgJson, { includeNodejs = false } = {}) {
  const deps = {
    ...(pkgJson.dependencies || {}),
    ...(pkgJson.devDependencies || {}),
  };
  const pkgNames = new Set(Object.keys(deps));
  if (includeNodejs) {
    pkgNames.add('@capawesome/capacitor-nodejs');
  } else {
    pkgNames.delete('@capawesome/capacitor-nodejs');
  }
  const plugins = [];

  for (const pkgName of pkgNames) {
    if (pkgName === '@capawesome/capacitor-nodejs' && !includeNodejs) continue;
    const pkgRoot = path.resolve(rootDir, 'node_modules', pkgName);
    const pluginPkgPath = path.join(pkgRoot, 'package.json');
    if (!fs.existsSync(pluginPkgPath)) continue;

    let pluginPkg;
    try {
      pluginPkg = JSON.parse(fs.readFileSync(pluginPkgPath, 'utf8'));
    } catch {
      continue;
    }

    if (!pluginPkg?.capacitor?.android) continue;
    let androidSubPath = pluginPkg.capacitor.android.src || 'android';
    const nestedCompatPath = path.join(pkgRoot, androidSubPath, pkgName);
    if (fs.existsSync(nestedCompatPath)) {
      androidSubPath = path.join('android', pkgName);
    }

    const srcMainDir = path.join(pkgRoot, androidSubPath, 'src/main');
    const sourceFiles = findJavaFiles(srcMainDir);
    const classRegex = /@CapacitorPlugin[\s\S]*?\bclass\s+(\w+)/m;
    const packageRegex = /^package\s+([\w.]+)\s*;?$/m;
    const classpaths = [];

    for (const srcFile of sourceFiles) {
      const content = fs.readFileSync(srcFile, 'utf8');
      const classMatch = classRegex.exec(content);
      if (!classMatch) continue;
      const pkgMatch = packageRegex.exec(content.slice(0, classMatch.index));
      if (!pkgMatch) continue;
      classpaths.push(`${pkgMatch[1]}.${classMatch[1]}`);
    }

    plugins.push({
      id: pkgName,
      rootPath: pkgRoot,
      androidPath: toUnixPath(androidSubPath),
      classpaths,
    });
  }

  return plugins;
}

function collectReferencedAiStudioAssets() {
  const referenced = new Set([
    'jeff_beal_monk_theme_14d4fdba.mp3',
  ]);
  const pattern = /(?:\/assets\/aistudio\/|['"`])([A-Za-z0-9._-]+\.(?:png|jpe?g|webp|gif|svg|mp3|wav|ogg|json))['"`]?/gi;

  function scanDir(dir) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        scanDir(fullPath);
      } else if (entry.isFile() && /\.(?:tsx?|jsx?|mjs|cjs|html|css)$/i.test(entry.name)) {
        let content = '';
        try {
          content = fs.readFileSync(fullPath, 'utf8');
        } catch {
          continue;
        }
        if (!content.includes('aistudio')) continue;
        let match;
        pattern.lastIndex = 0;
        while ((match = pattern.exec(content)) !== null) {
          referenced.add(match[1]);
        }
      }
    }
  }

  scanDir(path.resolve(rootDir, 'src'));
  scanDir(path.resolve(rootDir, 'server'));
  const indexHtml = path.resolve(rootDir, 'index.html');
  if (fs.existsSync(indexHtml)) {
    const content = fs.readFileSync(indexHtml, 'utf8');
    let match;
    pattern.lastIndex = 0;
    while ((match = pattern.exec(content)) !== null) {
      referenced.add(match[1]);
    }
  }
  return referenced;
}

function main() {
  if (!fs.existsSync(androidDir)) {
    throw new Error('android/ directory not found.');
  }

  const cliArgs = new Set(process.argv.slice(2));
  const includeNodejs = cliArgs.has('--with-nodejs') || process.env.PINEAPPLE_WITH_NODEJS === '1';

  const pkgJson = JSON.parse(fs.readFileSync(path.resolve(rootDir, 'package.json'), 'utf8'));
  const capConfig = JSON.parse(fs.readFileSync(path.resolve(rootDir, 'capacitor.config.json'), 'utf8'));
  const syncedCapConfig = JSON.parse(JSON.stringify(capConfig));
  if (includeNodejs) {
    syncedCapConfig.appId = process.env.PINEAPPLE_APP_ID || 'com.pineapple.nuvio.server';
    syncedCapConfig.appName = process.env.PINEAPPLE_APP_NAME || 'PINEAPPLE+ Server';
    syncedCapConfig.plugins = {
      ...(syncedCapConfig.plugins || {}),
      Nodejs: { nodeDir: 'nodejs', startMode: 'manual' },
    };
  }
  const webDirRel = includeNodejs ? 'dist/server-apk-ui' : (capConfig.webDir || 'dist/public');
  const webDirAbs = includeNodejs
    ? (fs.existsSync(path.resolve(rootDir, 'dist/server-apk-ui/index.html'))
        ? path.resolve(rootDir, 'dist/server-apk-ui')
        : path.resolve(rootDir, 'server-ui'))
    : path.resolve(rootDir, webDirRel);
  const referencedAiStudioAssets = collectReferencedAiStudioAssets();

  fs.mkdirSync(androidAssetsDir, { recursive: true });

  if (fs.existsSync(webDirAbs)) {
    fs.rmSync(androidPublicDir, { recursive: true, force: true });
    fs.cpSync(webDirAbs, androidPublicDir, {
      recursive: true,
      filter: srcPath => {
        const rel = toUnixPath(path.relative(webDirAbs, srcPath));
        if (!includeNodejs && (rel === 'nodejs' || rel.startsWith('nodejs/'))) {
          return false;
        }
        const base = path.basename(srcPath);
        if (base.startsWith('Screenshot_')) return false;
        if (base.startsWith('xperience-doom1-2-collections')) return false;
        if (rel.startsWith('assets/aistudio/')) {
          try {
            if (fs.statSync(srcPath).isDirectory()) return true;
          } catch {
            return false;
          }
          return referencedAiStudioAssets.has(base);
        }
        return true;
      }
    });

    if (includeNodejs) {
      const nodejsSrc = path.resolve(rootDir, 'dist/public/nodejs');
      if (fs.existsSync(nodejsSrc)) {
        fs.cpSync(nodejsSrc, path.join(androidPublicDir, 'nodejs'), { recursive: true });
      }
    }

    console.log(
      `[Android Configure] Synced web assets: ${includeNodejs ? 'server-ui + nodejs(web+runtime)' : webDirRel} -> android/app/src/main/assets/public (nodejs=${includeNodejs ? 'included' : 'excluded'})`
    );
  } else {
    console.warn(`[Android Configure] Warning: ${webDirRel} does not exist yet. Run "npm run build" before packaging APK/AAB.`);
  }

  fs.writeFileSync(
    path.join(androidAssetsDir, 'capacitor.config.json'),
    `${JSON.stringify(syncedCapConfig, null, 2)}\n`,
    'utf8'
  );

  const plugins = discoverCapacitorPlugins(pkgJson, { includeNodejs });
  const pluginRegistry = [];
  for (const plugin of plugins) {
    for (const classpath of plugin.classpaths) {
      pluginRegistry.push({ pkg: plugin.id, classpath });
    }
  }

  fs.writeFileSync(
    path.join(androidAssetsDir, 'capacitor.plugins.json'),
    `${JSON.stringify(pluginRegistry, null, '\t')}\n`,
    'utf8'
  );

  const capAndroidPath = path.resolve(rootDir, 'node_modules/@capacitor/android/capacitor');
  const relCapAndroid = toUnixPath(path.relative(androidDir, capAndroidPath));

  const settingsLines = [
    '// DO NOT EDIT THIS FILE! GENERATED BY android-configure / capacitor update',
    `include ':capacitor-android'`,
    `project(':capacitor-android').projectDir = new File('${relCapAndroid}')`,
    '',
    ...plugins.flatMap(plugin => {
      const gradleName = getGradlePackageName(plugin.id);
      const relPluginPath = toUnixPath(path.relative(androidDir, plugin.rootPath));
      return [
        `include ':${gradleName}'`,
        `project(':${gradleName}').projectDir = new File('${relPluginPath}/${plugin.androidPath}')`,
        '',
      ];
    }),
  ].join('\n');

  fs.writeFileSync(path.join(androidDir, 'capacitor.settings.gradle'), `${settingsLines}\n`, 'utf8');

  const buildLines = [
    '// DO NOT EDIT THIS FILE! GENERATED BY android-configure / capacitor update',
    '',
    'android {',
    '  compileOptions {',
    '      sourceCompatibility JavaVersion.VERSION_21',
    '      targetCompatibility JavaVersion.VERSION_21',
    '  }',
    '}',
    '',
    'dependencies {',
    ...plugins.map(plugin => `    implementation project(':${getGradlePackageName(plugin.id)}')`),
    '}',
    '',
    "if (hasProperty('postBuildExtras')) {",
    '  postBuildExtras()',
    '}',
    '',
  ].join('\n');

  fs.writeFileSync(path.join(androidAppDir, 'capacitor.build.gradle'), buildLines, 'utf8');
  console.log(`[Android Configure] Configured ${plugins.length} Capacitor Android plugin(s): ${plugins.map(p => p.id).join(', ')}`);
}

main();
