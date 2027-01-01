import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { CustomCollectionRecord } from './custom-collections.js';
import {
  NuvioImportStats,
  parseNuvioCollectionJson
} from '../shared/nuvioCollectionParser.js';

const __filename =
  typeof import.meta?.url === 'string' && import.meta.url
    ? fileURLToPath(import.meta.url)
    : path.resolve(process.cwd(), 'server', 'manual-collections.cjs');
const __dirname = path.dirname(__filename);

const USER_IMPORTED_FILE = 'nuvio_custom_collections.json';
const BUNDLED_NUVIO_FILENAME = 'nuvio_custom_collection_2027-01-01_0ac7ecde.json';

function resolveDataFilePath(filename: string): string {
  return path.resolve(process.cwd(), 'data', filename);
}

function findBundledNuvioJsonPath(): string | null {
  const candidates = [
    path.resolve(process.cwd(), 'public', 'assets', 'aistudio', BUNDLED_NUVIO_FILENAME),
    path.resolve(process.cwd(), 'seed-files', 'public', 'assets', 'aistudio', BUNDLED_NUVIO_FILENAME),
    path.resolve(__dirname, '..', 'public', 'assets', 'aistudio', BUNDLED_NUVIO_FILENAME),
    path.resolve(__dirname, 'public', 'assets', 'aistudio', BUNDLED_NUVIO_FILENAME),
    path.resolve(__dirname, 'seed-files', 'public', 'assets', 'aistudio', BUNDLED_NUVIO_FILENAME),
    path.resolve(__dirname, '..', 'seed-files', 'public', 'assets', 'aistudio', BUNDLED_NUVIO_FILENAME)
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {}
  }
  return null;
}

export interface LoadedCollectionsBundle {
  collections: CustomCollectionRecord[];
  stats: NuvioImportStats;
  sourceMode: 'user-import' | 'bundled-nuvio' | 'empty';
  sourcePath: string | null;
}

export function loadCollectionsBundle(): LoadedCollectionsBundle {
  const userOverridePath = resolveDataFilePath(USER_IMPORTED_FILE);
  if (fs.existsSync(userOverridePath)) {
    try {
      const rawText = fs.readFileSync(userOverridePath, 'utf8');
      const parsed = parseNuvioCollectionJson(rawText);
      return {
        collections: parsed.collections as unknown as CustomCollectionRecord[],
        stats: parsed.stats,
        sourceMode: 'user-import',
        sourcePath: userOverridePath
      };
    } catch (err) {
      console.warn('[ManualCollections] Failed to load user override file, falling back to bundled Nuvio JSON:', err);
    }
  }

  const bundledPath = findBundledNuvioJsonPath();
  if (bundledPath) {
    try {
      const rawText = fs.readFileSync(bundledPath, 'utf8');
      const parsed = parseNuvioCollectionJson(rawText);
      return {
        collections: parsed.collections as unknown as CustomCollectionRecord[],
        stats: parsed.stats,
        sourceMode: 'bundled-nuvio',
        sourcePath: bundledPath
      };
    } catch (err) {
      console.error('[ManualCollections] Failed to parse bundled Nuvio JSON:', err);
    }
  }

  return {
    collections: [],
    stats: {
      totalCollections: 0,
      totalFolders: 0,
      totalSources: 0,
      byProvider: { tmdb: 0, mdblist: 0, trakt: 0, addon: 0 },
      byMediaType: { MOVIE: 0, TV: 0, ALL: 0 }
    },
    sourceMode: 'empty',
    sourcePath: null
  };
}

export function buildManualCollections(): CustomCollectionRecord[] {
  return loadCollectionsBundle().collections;
}

export function saveImportedCollectionsJson(rawInput: unknown): LoadedCollectionsBundle {
  const parsed = parseNuvioCollectionJson(rawInput);
  const targetPath = resolveDataFilePath(USER_IMPORTED_FILE);
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const serialized = typeof rawInput === 'string' ? rawInput : JSON.stringify(rawInput);
  const tempPath = `${targetPath}.tmp`;
  fs.writeFileSync(tempPath, serialized, 'utf8');
  fs.renameSync(tempPath, targetPath);

  return {
    collections: parsed.collections as unknown as CustomCollectionRecord[],
    stats: parsed.stats,
    sourceMode: 'user-import',
    sourcePath: targetPath
  };
}

export function resetImportedCollectionsJson(): LoadedCollectionsBundle {
  const targetPath = resolveDataFilePath(USER_IMPORTED_FILE);
  if (fs.existsSync(targetPath)) {
    fs.unlinkSync(targetPath);
  }
  return loadCollectionsBundle();
}
