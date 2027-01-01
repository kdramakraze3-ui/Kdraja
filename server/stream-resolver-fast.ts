import fs from 'fs';
import os from 'os';
import path from 'path';

export interface SwrCacheLookup<T> {
  state: 'fresh' | 'stale' | 'miss';
  value?: T;
  ageMs?: number;
}

export interface TwoTierSwrCacheOptions<T> {
  name: string;
  freshTtlMs: number;
  staleTtlMs: number;
  maxRamEntries?: number;
  maxDiskEntries?: number;
  diskFilePath?: string | null;
  debounceWriteMs?: number;
  isExpired?: (value: T) => boolean;
}

interface CacheEnvelope<T> {
  value: T;
  storedAt: number;
  freshUntil: number;
  staleUntil: number;
}

export interface SwrCacheStats {
  ramEntries: number;
  diskEntries: number;
  freshHits: number;
  staleHits: number;
  misses: number;
  revalidations: number;
  diskWrites: number;
}

function defaultCacheFilePath(name: string): string {
  const safeName = name.replace(/[^a-zA-Z0-9_-]/g, '_');
  const baseDir =
    process.env.VERCEL === '1'
      ? path.join(os.tmpdir(), 'pineapple-data')
      : path.resolve(process.cwd(), 'data');
  return path.join(baseDir, `${safeName}.json`);
}

/**
 * Two-tier cache modeled on DashMap (RAM) + persistent WAL (disk) with Stale-While-Revalidate.
 * - L1 RAM Map returns repeat lookups in sub-millisecond time with LRU eviction.
 * - L2 atomic JSON disk store keeps cache warm across restarts without blocking request paths.
 */
export class TwoTierSwrCache<T> {
  private readonly freshTtlMs: number;
  private readonly staleTtlMs: number;
  private readonly maxRamEntries: number;
  private readonly maxDiskEntries: number;
  private readonly diskFilePath: string | null;
  private readonly debounceWriteMs: number;
  private readonly isExpired?: (value: T) => boolean;

  private readonly ram = new Map<string, CacheEnvelope<T>>();
  private readonly disk = new Map<string, CacheEnvelope<T>>();
  private readonly activeRevalidations = new Set<string>();
  private diskLoaded = false;
  private writeTimer: ReturnType<typeof setTimeout> | null = null;
  private dirty = false;

  private freshHits = 0;
  private staleHits = 0;
  private misses = 0;
  private revalidations = 0;
  private diskWrites = 0;

  constructor(options: TwoTierSwrCacheOptions<T>) {
    this.freshTtlMs = Math.max(1_000, options.freshTtlMs);
    this.staleTtlMs = Math.max(this.freshTtlMs, options.staleTtlMs);
    this.maxRamEntries = Math.max(16, options.maxRamEntries ?? 250);
    this.maxDiskEntries = Math.max(this.maxRamEntries, options.maxDiskEntries ?? 500);
    this.diskFilePath =
      options.diskFilePath === null
        ? null
        : options.diskFilePath || defaultCacheFilePath(options.name);
    this.debounceWriteMs = Math.max(50, options.debounceWriteMs ?? 2_000);
    this.isExpired = options.isExpired;
  }

  private ensureDiskLoaded(): void {
    if (this.diskLoaded) return;
    this.diskLoaded = true;
    if (!this.diskFilePath) return;
    try {
      if (!fs.existsSync(this.diskFilePath)) return;
      const raw = fs.readFileSync(this.diskFilePath, 'utf8');
      if (!raw.trim()) return;
      const parsed = JSON.parse(raw) as Record<string, CacheEnvelope<T>>;
      const now = Date.now();
      for (const [key, env] of Object.entries(parsed || {})) {
        if (!env || typeof env !== 'object' || typeof env.staleUntil !== 'number') continue;
        if (env.staleUntil <= now) continue;
        if (this.isExpired && this.isExpired(env.value)) continue;
        this.disk.set(key, env);
      }
      this.pruneMapToMax(this.disk, this.maxDiskEntries);
    } catch {
      // Corrupt or unreadable cache file is ignored cleanly
    }
  }

  private pruneMapToMax<V>(map: Map<string, V>, max: number): void {
    while (map.size > max) {
      const oldestKey = map.keys().next().value;
      if (oldestKey === undefined) break;
      map.delete(oldestKey);
    }
  }

  private touchRam(key: string, env: CacheEnvelope<T>): void {
    this.ram.delete(key);
    this.ram.set(key, env);
    this.pruneMapToMax(this.ram, this.maxRamEntries);
  }

  private scheduleDiskFlush(): void {
    if (!this.diskFilePath) return;
    this.dirty = true;
    if (this.writeTimer) return;
    this.writeTimer = setTimeout(() => {
      this.writeTimer = null;
      this.flushSync();
    }, this.debounceWriteMs);
    if (typeof (this.writeTimer as any).unref === 'function') {
      (this.writeTimer as any).unref();
    }
  }

  flushSync(): void {
    if (!this.dirty || !this.diskFilePath) return;
    this.dirty = false;
    try {
      const dir = path.dirname(this.diskFilePath);
      fs.mkdirSync(dir, { recursive: true });
      const now = Date.now();
      const obj: Record<string, CacheEnvelope<T>> = {};
      for (const [key, env] of this.disk.entries()) {
        if (env.staleUntil > now && (!this.isExpired || !this.isExpired(env.value))) {
          obj[key] = env;
        } else {
          this.disk.delete(key);
        }
      }
      const tmpPath = `${this.diskFilePath}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(obj), 'utf8');
      fs.renameSync(tmpPath, this.diskFilePath);
      this.diskWrites += 1;
    } catch {
      // Disk persistence is best-effort
    }
  }

  lookup(key: string, now = Date.now()): SwrCacheLookup<T> {
    this.ensureDiskLoaded();

    let env = this.ram.get(key);
    if (!env) {
      env = this.disk.get(key);
      if (env) {
        this.touchRam(key, env);
      }
    }

    if (!env) {
      this.misses += 1;
      return { state: 'miss' };
    }

    if (env.staleUntil <= now || (this.isExpired && this.isExpired(env.value))) {
      this.ram.delete(key);
      this.disk.delete(key);
      this.scheduleDiskFlush();
      this.misses += 1;
      return { state: 'miss' };
    }

    // Refresh LRU position
    this.touchRam(key, env);
    const ageMs = Math.max(0, now - env.storedAt);
    if (env.freshUntil > now) {
      this.freshHits += 1;
      return { state: 'fresh', value: env.value, ageMs };
    }

    this.staleHits += 1;
    return { state: 'stale', value: env.value, ageMs };
  }

  set(key: string, value: T, opts?: { freshUntil?: number; staleUntil?: number; now?: number }): void {
    this.ensureDiskLoaded();
    const now = opts?.now ?? Date.now();
    const freshUntil = opts?.freshUntil ?? now + this.freshTtlMs;
    const staleUntil = Math.max(freshUntil, opts?.staleUntil ?? now + this.staleTtlMs);
    if (staleUntil <= now) return;

    const env: CacheEnvelope<T> = {
      value,
      storedAt: now,
      freshUntil,
      staleUntil,
    };
    this.touchRam(key, env);
    this.disk.delete(key);
    this.disk.set(key, env);
    this.pruneMapToMax(this.disk, this.maxDiskEntries);
    this.scheduleDiskFlush();
  }

  delete(key: string): void {
    this.ensureDiskLoaded();
    const existed = this.ram.delete(key) || this.disk.delete(key);
    if (existed) this.scheduleDiskFlush();
  }

  clear(): void {
    this.ram.clear();
    this.disk.clear();
    this.activeRevalidations.clear();
    if (this.writeTimer) {
      clearTimeout(this.writeTimer);
      this.writeTimer = null;
    }
    this.dirty = false;
    if (this.diskFilePath) {
      try {
        if (fs.existsSync(this.diskFilePath)) fs.unlinkSync(this.diskFilePath);
      } catch {}
    }
  }

  triggerBackgroundRevalidate(key: string, task: () => Promise<void>): void {
    if (this.activeRevalidations.has(key)) return;
    this.activeRevalidations.add(key);
    this.revalidations += 1;
    Promise.resolve()
      .then(task)
      .catch(() => {})
      .finally(() => {
        this.activeRevalidations.delete(key);
      });
  }

  getStats(): SwrCacheStats {
    this.ensureDiskLoaded();
    return {
      ramEntries: this.ram.size,
      diskEntries: this.disk.size,
      freshHits: this.freshHits,
      staleHits: this.staleHits,
      misses: this.misses,
      revalidations: this.revalidations,
      diskWrites: this.diskWrites,
    };
  }
}

export interface FanOutTask<T> {
  id: string;
  run: () => Promise<T[]>;
}

export interface FanOutOptions<T = unknown> {
  softGraceMs: number;
  hardDeadlineMs: number;
  minResultsForGrace?: number;
  shouldStartGrace?: (collected: T[]) => boolean;
  onTaskSettled?: (taskId: string, outcome: { ok: boolean; count: number; latencyMs: number }) => void;
}

export interface FanOutResult<T> {
  items: T[];
  completedTasks: number;
  totalTasks: number;
  exitedEarlyByGrace: boolean;
  timedOut: boolean;
  elapsedMs: number;
}

/**
 * Runs provider/addon lookups concurrently.
 * Once at least `minResultsForGrace` items have arrived (and `shouldStartGrace` passes if provided),
 * opens a soft-grace window so sibling addons can join without letting a single dead addon stall the response.
 */
export async function fanOutWithSoftGrace<T>(
  tasks: FanOutTask<T>[],
  options: FanOutOptions<T>
): Promise<FanOutResult<T>> {
  const startMs = Date.now();
  const totalTasks = tasks.length;
  if (totalTasks === 0) {
    return {
      items: [],
      completedTasks: 0,
      totalTasks: 0,
      exitedEarlyByGrace: false,
      timedOut: false,
      elapsedMs: 0,
    };
  }

  const minResultsForGrace = Math.max(1, options.minResultsForGrace ?? 1);
  const softGraceMs = Math.max(0, options.softGraceMs);
  const hardDeadlineMs = Math.max(50, options.hardDeadlineMs);

  const collected: T[] = [];
  let completedTasks = 0;
  let settled = false;
  let graceTimer: ReturnType<typeof setTimeout> | null = null;
  let hardTimer: ReturnType<typeof setTimeout> | null = null;

  return new Promise<FanOutResult<T>>((resolve) => {
    const finish = (exitedEarlyByGrace: boolean, timedOut: boolean) => {
      if (settled) return;
      settled = true;
      if (graceTimer) {
        clearTimeout(graceTimer);
        graceTimer = null;
      }
      if (hardTimer) {
        clearTimeout(hardTimer);
        hardTimer = null;
      }
      resolve({
        items: collected,
        completedTasks,
        totalTasks,
        exitedEarlyByGrace,
        timedOut,
        elapsedMs: Date.now() - startMs,
      });
    };

    hardTimer = setTimeout(() => {
      finish(false, true);
    }, hardDeadlineMs);

    for (const task of tasks) {
      const taskStart = Date.now();
      Promise.resolve()
        .then(() => task.run())
        .then((res) => {
          const latencyMs = Math.max(1, Date.now() - taskStart);
          const list = Array.isArray(res) ? res : [];
          options.onTaskSettled?.(task.id, { ok: true, count: list.length, latencyMs });
          if (!settled && list.length > 0) {
            collected.push(...list);
            const graceAllowed = options.shouldStartGrace ? options.shouldStartGrace(collected) : true;
            if (!graceTimer && graceAllowed && collected.length >= minResultsForGrace && completedTasks + 1 < totalTasks) {
              graceTimer = setTimeout(() => {
                finish(true, false);
              }, softGraceMs);
            }
          }
        })
        .catch(() => {
          const latencyMs = Math.max(1, Date.now() - taskStart);
          options.onTaskSettled?.(task.id, { ok: false, count: 0, latencyMs });
        })
        .finally(() => {
          completedTasks += 1;
          if (completedTasks >= totalTasks) {
            finish(false, false);
          }
        });
    }
  });
}

/**
 * Fires a secondary hedged attempt if the primary call has not produced a non-empty result
 * within `hedgeDelayMs`, returning whichever resolves first with valid data.
 */
export async function withHedgedRetry<T>(
  runAttempt: (attemptIndex: number) => Promise<T>,
  options: { hedgeDelayMs: number; isUseful?: (val: T) => boolean }
): Promise<T> {
  const isUseful = options.isUseful ?? ((v: T) => v !== null && v !== undefined);
  const hedgeDelayMs = Math.max(10, options.hedgeDelayMs);

  return new Promise<T>((resolve, reject) => {
    let done = false;
    let hedgeTimer: ReturnType<typeof setTimeout> | null = null;
    let lastError: unknown = null;
    let fallbackResult: { has: boolean; value?: T } = { has: false };
    let startedCount = 0;
    let finishedCount = 0;

    const cleanup = () => {
      if (hedgeTimer) {
        clearTimeout(hedgeTimer);
        hedgeTimer = null;
      }
    };

    const launch = (attemptIndex: number) => {
      startedCount += 1;
      Promise.resolve()
        .then(() => runAttempt(attemptIndex))
        .then((val) => {
          finishedCount += 1;
          if (done) return;
          if (isUseful(val)) {
            done = true;
            cleanup();
            resolve(val);
            return;
          }
          fallbackResult = { has: true, value: val };
          if (attemptIndex === 0 && startedCount === 1) {
            cleanup();
            launch(1);
            return;
          }
          if (finishedCount >= startedCount) {
            done = true;
            cleanup();
            resolve(val);
          }
        })
        .catch((err) => {
          finishedCount += 1;
          lastError = err;
          if (done) return;
          if (attemptIndex === 0 && startedCount === 1) {
            cleanup();
            launch(1);
            return;
          }
          if (finishedCount >= startedCount) {
            done = true;
            cleanup();
            if (fallbackResult.has) {
              resolve(fallbackResult.value as T);
            } else {
              reject(lastError);
            }
          }
        });
    };

    hedgeTimer = setTimeout(() => {
      if (!done && startedCount === 1) {
        launch(1);
      }
    }, hedgeDelayMs);

    launch(0);
  });
}

export interface MirrorHealthRecord {
  host: string;
  successes: number;
  failures: number;
  consecutiveFailures: number;
  avgLatencyMs: number;
  cooldownUntil: number;
  lastUpdatedAt: number;
}

/**
 * Tracks per-mirror health, EMA latency, and circuit-breaker cooldowns
 * so automatic failover prefers healthy, fast hosts within the same quality tier.
 */
export class MirrorHealthTracker {
  private readonly records = new Map<string, MirrorHealthRecord>();
  private readonly maxHosts: number;

  constructor(maxHosts = 300) {
    this.maxHosts = Math.max(20, maxHosts);
  }

  private normalizeHost(urlOrHost: string): string {
    if (!urlOrHost) return '';
    try {
      if (urlOrHost.includes('://')) {
        return new URL(urlOrHost).hostname.toLowerCase();
      }
    } catch {}
    return urlOrHost.trim().toLowerCase().replace(/:\d+$/, '');
  }

  private getOrCreate(host: string): MirrorHealthRecord {
    let rec = this.records.get(host);
    if (!rec) {
      rec = {
        host,
        successes: 0,
        failures: 0,
        consecutiveFailures: 0,
        avgLatencyMs: 0,
        cooldownUntil: 0,
        lastUpdatedAt: Date.now(),
      };
      this.records.set(host, rec);
      while (this.records.size > this.maxHosts) {
        const oldest = this.records.keys().next().value;
        if (oldest === undefined) break;
        this.records.delete(oldest);
      }
    }
    return rec;
  }

  recordSuccess(urlOrHost: string, latencyMs?: number, now = Date.now()): void {
    const host = this.normalizeHost(urlOrHost);
    if (!host) return;
    const rec = this.getOrCreate(host);
    rec.successes += 1;
    rec.consecutiveFailures = 0;
    rec.cooldownUntil = 0;
    rec.lastUpdatedAt = now;
    if (typeof latencyMs === 'number' && Number.isFinite(latencyMs) && latencyMs >= 0) {
      rec.avgLatencyMs =
        rec.avgLatencyMs <= 0 ? latencyMs : rec.avgLatencyMs * 0.7 + latencyMs * 0.3;
    }
  }

  recordFailure(urlOrHost: string, now = Date.now()): void {
    const host = this.normalizeHost(urlOrHost);
    if (!host) return;
    const rec = this.getOrCreate(host);
    rec.failures += 1;
    rec.consecutiveFailures += 1;
    rec.lastUpdatedAt = now;
    if (rec.consecutiveFailures >= 3) {
      rec.cooldownUntil = now + 180_000;
    } else if (rec.consecutiveFailures === 2) {
      rec.cooldownUntil = now + 60_000;
    }
  }

  isCoolingDown(urlOrHost: string, now = Date.now()): boolean {
    const host = this.normalizeHost(urlOrHost);
    if (!host) return false;
    const rec = this.records.get(host);
    if (!rec) return false;
    return rec.cooldownUntil > now;
  }

  /**
   * Returns a comparable score where HIGHER is healthier & faster.
   * Unknown hosts score 0 (neutral); cooling-down hosts score heavily negative.
   */
  getHealthScore(urlOrHost: string, now = Date.now()): number {
    const host = this.normalizeHost(urlOrHost);
    if (!host) return 0;
    const rec = this.records.get(host);
    if (!rec) return 0;
    if (rec.cooldownUntil > now) return -1_000 - rec.consecutiveFailures * 100;
    const total = rec.successes + rec.failures;
    const successRate = total > 0 ? rec.successes / total : 0.5;
    const latencyBonus = rec.avgLatencyMs > 0 ? Math.max(0, 100 - rec.avgLatencyMs / 25) : 0;
    return Math.round(successRate * 100 + latencyBonus - rec.consecutiveFailures * 30);
  }

  orderByHealth<T>(items: T[], getUrl: (item: T) => string, now = Date.now()): T[] {
    return items
      .map((item, idx) => ({ item, idx, score: this.getHealthScore(getUrl(item), now) }))
      .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx))
      .map((entry) => entry.item);
  }

  getSnapshot(limit = 20, now = Date.now()): {
    trackedHosts: number;
    coolingDownHosts: number;
    topHosts: Array<MirrorHealthRecord & { coolingDown: boolean; score: number }>;
  } {
    const all = Array.from(this.records.values());
    const coolingDownHosts = all.filter((r) => r.cooldownUntil > now).length;
    const topHosts = all
      .map((r) => ({
        ...r,
        coolingDown: r.cooldownUntil > now,
        score: this.getHealthScore(r.host, now),
      }))
      .sort((a, b) => b.lastUpdatedAt - a.lastUpdatedAt)
      .slice(0, limit);
    return {
      trackedHosts: all.length,
      coolingDownHosts,
      topHosts,
    };
  }

  clear(): void {
    this.records.clear();
  }
}

export interface MemoryRangeEntry {
  body: Buffer;
  status: number;
  headers: Record<string, string>;
  expiresAt: number;
}

/**
 * Pure RAM byte-range chunk cache (zero disk writes) with strict memory bounds.
 * Accelerates repeated probes, MP4 header/moov seeks, and small HLS/DASH segment replays.
 */
export class MemoryRangeCache {
  private readonly maxTotalBytes: number;
  private readonly maxEntryBytes: number;
  private readonly ttlMs: number;
  private readonly entries = new Map<string, MemoryRangeEntry>();
  private totalBytes = 0;
  private hits = 0;
  private misses = 0;
  private evictions = 0;

  constructor(options?: { maxTotalBytes?: number; maxEntryBytes?: number; ttlMs?: number }) {
    this.maxTotalBytes = Math.max(256 * 1024, options?.maxTotalBytes ?? 32 * 1024 * 1024);
    this.maxEntryBytes = Math.max(64 * 1024, options?.maxEntryBytes ?? 4 * 1024 * 1024);
    this.ttlMs = Math.max(5_000, options?.ttlMs ?? 90_000);
  }

  get(key: string, now = Date.now()): MemoryRangeEntry | null {
    const entry = this.entries.get(key);
    if (!entry) {
      this.misses += 1;
      return null;
    }
    if (entry.expiresAt <= now) {
      this.delete(key);
      this.misses += 1;
      return null;
    }
    this.entries.delete(key);
    this.entries.set(key, entry);
    this.hits += 1;
    return entry;
  }

  set(
    key: string,
    body: Buffer,
    status: number,
    headers: Record<string, string>,
    now = Date.now()
  ): boolean {
    if (!Buffer.isBuffer(body) || body.length === 0 || body.length > this.maxEntryBytes) {
      return false;
    }
    if (this.entries.has(key)) {
      this.delete(key);
    }
    while (this.totalBytes + body.length > this.maxTotalBytes && this.entries.size > 0) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey === undefined) break;
      this.delete(oldestKey);
      this.evictions += 1;
    }
    this.entries.set(key, {
      body,
      status,
      headers,
      expiresAt: now + this.ttlMs,
    });
    this.totalBytes += body.length;
    return true;
  }

  delete(key: string): void {
    const existing = this.entries.get(key);
    if (!existing) return;
    this.entries.delete(key);
    this.totalBytes = Math.max(0, this.totalBytes - existing.body.length);
  }

  clear(): void {
    this.entries.clear();
    this.totalBytes = 0;
  }

  getStats(): {
    entries: number;
    totalBytes: number;
    maxTotalBytes: number;
    hits: number;
    misses: number;
    evictions: number;
  } {
    return {
      entries: this.entries.size,
      totalBytes: this.totalBytes,
      maxTotalBytes: this.maxTotalBytes,
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
    };
  }
}

export const mirrorHealthTracker = new MirrorHealthTracker();
export const memoryRangeCache = new MemoryRangeCache();
