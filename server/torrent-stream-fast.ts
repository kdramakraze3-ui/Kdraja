import fs from 'fs';
import path from 'path';
import vm from 'vm';
import Module, { createRequire } from 'module';
import torrentStream, { TorrentEngine, TorrentStreamOptions } from 'torrent-stream';

type TorrentStreamFactory = (
  magnetOrTorrent: string | Buffer,
  options?: TorrentStreamOptions
) => TorrentEngine;

let cachedFastFactory: TorrentStreamFactory | null = null;

/**
 * Loads torrent-stream with tuned streaming constants (in-memory only, no node_modules edits):
 * - MAX_REQUESTS: 5 -> 32 (512 KB in-flight per wire instead of 80 KB, eliminating high-RTT throttling)
 * - CHOKE_TIMEOUT: 5000 -> 2500ms (faster rotation off choked peers)
 * - REQUEST_TIMEOUT: 30000 -> 12000ms (faster recovery from stalled wires)
 * - SPEED_THRESHOLD: 3 -> 10 blocks (160 KB/s threshold for hotswapping slow peers)
 */
function getFastTorrentStreamFactory(): TorrentStreamFactory {
  if (cachedFastFactory) return cachedFastFactory;
  if (process.env.PINEAPPLE_MOBILE_NODE === '1') {
    cachedFastFactory = torrentStream;
    return cachedFastFactory;
  }

  try {
    if (typeof import.meta?.url !== 'string' || !import.meta.url) {
      cachedFastFactory = torrentStream;
      return cachedFastFactory;
    }
    const require = createRequire(import.meta.url);
    const tsPath = require.resolve('torrent-stream');
    let src = fs.readFileSync(tsPath, 'utf8');

    const patched = src
      .replace('var MAX_REQUESTS = 5', 'var MAX_REQUESTS = 32')
      .replace('var CHOKE_TIMEOUT = 5000', 'var CHOKE_TIMEOUT = 2500')
      .replace('var REQUEST_TIMEOUT = 30000', 'var REQUEST_TIMEOUT = 12000')
      .replace('var SPEED_THRESHOLD = 3 * piece.BLOCK_LENGTH', 'var SPEED_THRESHOLD = 10 * piece.BLOCK_LENGTH');

    const mod = new Module(tsPath);
    mod.filename = tsPath;
    mod.paths = (Module as any)._nodeModulePaths(path.dirname(tsPath));
    const localRequire = createRequire(tsPath);
    const wrapper = vm.runInThisContext(
      `(function(exports, require, module, __filename, __dirname) {\n${patched}\n})`,
      { filename: tsPath }
    );
    wrapper(mod.exports, localRequire, mod, tsPath, path.dirname(tsPath));
    if (typeof mod.exports === 'function') {
      cachedFastFactory = mod.exports as TorrentStreamFactory;
      return cachedFastFactory;
    }
  } catch (err: any) {
    console.warn('[TorrentStreamFast] Falling back to default torrent-stream:', err?.message || err);
  }

  cachedFastFactory = torrentStream;
  return cachedFastFactory;
}

export function createFastTorrentEngine(
  magnetOrTorrent: string | Buffer,
  options?: TorrentStreamOptions
): TorrentEngine {
  const factory = getFastTorrentStreamFactory();
  const engine = factory(magnetOrTorrent, options);
  const swarmAny = engine.swarm as any;
  if (swarmAny) {
    // Tuned connect & handshake timeouts so slow/NAT peers have enough time to establish handshake
    swarmAny.connectTimeout = 4000;
    swarmAny.handshakeTimeout = 6000;
  }
  return engine;
}
