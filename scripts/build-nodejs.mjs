import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const DESKTOP_ONLY_STUBS = new Map([
  [
    'vite',
    `module.exports = {
  createServer: async () => { throw new Error('Vite dev server is disabled in the embedded mobile Node.js runtime.'); },
  build: async () => { throw new Error('Vite build is disabled in the embedded mobile Node.js runtime.'); },
  defineConfig: cfg => cfg,
};`,
  ],
  ['@vitejs/plugin-react', 'module.exports = () => ({ name: "stub-react" });'],
  ['@vitejs/devtools/config', 'module.exports = {};'],
  ['lightningcss', 'module.exports = {};'],
  ['ffmpeg-static', 'module.exports = null;'],
  ['@ffmpeg/ffmpeg', 'module.exports = {};'],
  ['@ffmpeg/util', 'module.exports = {};'],
  ['canvas-confetti', 'module.exports = () => {};'],
  ['bufferutil', 'module.exports = {};'],
  ['utf-8-validate', 'module.exports = {};'],
  ['fsevents', 'module.exports = {};'],
  ['esbuild', 'module.exports = {};'],
  ['tsx', 'module.exports = {};'],
]);

function matchDesktopOnlyStub(specifier) {
  if (DESKTOP_ONLY_STUBS.has(specifier)) return specifier;
  for (const pkg of DESKTOP_ONLY_STUBS.keys()) {
    if (specifier.startsWith(`${pkg}/`)) return pkg;
  }
  return null;
}

function createDesktopStubPlugin() {
  return {
    name: 'stub-desktop-deps',
    setup(build) {
      build.onResolve({ filter: /.*/ }, args => {
        const matched = matchDesktopOnlyStub(args.path);
        if (!matched) return null;
        return { path: matched, namespace: 'desktop-stub' };
      });

      build.onLoad({ filter: /.*/, namespace: 'desktop-stub' }, args => {
        const contents = DESKTOP_ONLY_STUBS.get(args.path) || 'module.exports = {};';
        return { contents, loader: 'js' };
      });
    },
  };
}

export async function buildNodejsBundle({ copyToPublic = true } = {}) {
  const outDir = path.resolve(rootDir, 'dist/nodejs');
  const outFile = path.join(outDir, 'server.cjs');
  fs.mkdirSync(outDir, { recursive: true });

  console.log('Building embedded Node.js server bundle (dist/nodejs/server.cjs)...');
  await esbuild.build({
    entryPoints: [path.resolve(rootDir, 'server.ts')],
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'cjs',
    outfile: outFile,
    minify: true,
    plugins: [createDesktopStubPlugin()],
    logLevel: 'info',
  });

  if (copyToPublic) {
    const publicNodeDir = path.resolve(rootDir, 'dist/public/nodejs');
    fs.mkdirSync(publicNodeDir, { recursive: true });
    // Remove legacy duplicate bundle name so the APK only ships one server bundle
    fs.rmSync(path.join(publicNodeDir, 'server-bundle.cjs'), { force: true });
    fs.copyFileSync(outFile, path.join(publicNodeDir, 'server.cjs'));
  }

  return outFile;
}

const isDirectExecution =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === __filename;

if (isDirectExecution) {
  buildNodejsBundle().catch(err => {
    console.error('Embedded Node.js build failed:', err);
    process.exit(1);
  });
}
