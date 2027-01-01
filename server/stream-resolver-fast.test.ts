import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  TwoTierSwrCache,
  fanOutWithSoftGrace,
  withHedgedRetry,
  MirrorHealthTracker,
  MemoryRangeCache,
} from './stream-resolver-fast.ts';

test('TwoTierSwrCache serves fresh hits, stale SWR hits with deduplicated revalidate, and persists to disk', async () => {
  const tmpFile = path.join(os.tmpdir(), `pineapple-swr-${Date.now()}-${Math.random()}.json`);
  try {
    const cache = new TwoTierSwrCache<{ id: string }[]>({
      name: 'test_swr',
      freshTtlMs: 1_000,
      staleTtlMs: 10_000,
      maxRamEntries: 4,
      maxDiskEntries: 8,
      diskFilePath: tmpFile,
      debounceWriteMs: 50,
    });

    const t0 = 100_000;
    assert.equal(cache.lookup('k1', t0).state, 'miss');

    cache.set('k1', [{ id: 'a' }], { now: t0, freshUntil: t0 + 1_000, staleUntil: t0 + 10_000 });
    const fresh = cache.lookup('k1', t0 + 500);
    assert.equal(fresh.state, 'fresh');
    assert.deepEqual(fresh.value, [{ id: 'a' }]);

    const stale = cache.lookup('k1', t0 + 2_000);
    assert.equal(stale.state, 'stale');
    assert.deepEqual(stale.value, [{ id: 'a' }]);

    let revalCount = 0;
    cache.triggerBackgroundRevalidate('k1', async () => {
      revalCount += 1;
      await new Promise((r) => setTimeout(r, 30));
    });
    // Duplicate trigger while active should be ignored
    cache.triggerBackgroundRevalidate('k1', async () => {
      revalCount += 1;
    });
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(revalCount, 1);

    // Expired beyond staleUntil returns miss
    assert.equal(cache.lookup('k1', t0 + 20_000).state, 'miss');

    // Disk persistence across instances
    cache.set('warm', [{ id: 'persisted' }]);
    cache.flushSync();
    const cache2 = new TwoTierSwrCache<{ id: string }[]>({
      name: 'test_swr',
      freshTtlMs: 1_000,
      staleTtlMs: 10_000,
      diskFilePath: tmpFile,
    });
    const loaded = cache2.lookup('warm');
    assert.equal(loaded.state, 'fresh');
    assert.deepEqual(loaded.value, [{ id: 'persisted' }]);
  } finally {
    fs.rmSync(tmpFile, { force: true });
  }
});

test('fanOutWithSoftGrace returns fast results after soft grace without waiting on hung providers', async () => {
  const result = await fanOutWithSoftGrace(
    [
      {
        id: 'fast',
        run: async () => {
          await new Promise((r) => setTimeout(r, 20));
          return ['stream-1'];
        },
      },
      {
        id: 'medium',
        run: async () => {
          await new Promise((r) => setTimeout(r, 50));
          return ['stream-2'];
        },
      },
      {
        id: 'slow',
        run: async () => {
          await new Promise((r) => setTimeout(r, 2_000));
          return ['stream-late'];
        },
      },
    ],
    {
      softGraceMs: 120,
      hardDeadlineMs: 1_500,
      minResultsForGrace: 1,
    }
  );

  assert.equal(result.exitedEarlyByGrace, true);
  assert.equal(result.timedOut, false);
  assert.deepEqual(result.items.sort(), ['stream-1', 'stream-2']);
  assert.ok(result.elapsedMs < 600, `Expected early exit under 600ms, got ${result.elapsedMs}ms`);
});

test('fanOutWithSoftGrace delays grace window until shouldStartGrace accepts collected items', async () => {
  const result = await fanOutWithSoftGrace(
    [
      {
        id: 'fast-magnet',
        run: async () => {
          await new Promise((r) => setTimeout(r, 15));
          return [{ kind: 'magnet' }];
        },
      },
      {
        id: 'direct-http',
        run: async () => {
          await new Promise((r) => setTimeout(r, 160));
          return [{ kind: 'direct' }];
        },
      },
      {
        id: 'hung',
        run: async () => {
          await new Promise((r) => setTimeout(r, 2_000));
          return [{ kind: 'late' }];
        },
      },
    ],
    {
      softGraceMs: 60,
      hardDeadlineMs: 1_500,
      minResultsForGrace: 1,
      shouldStartGrace: (collected) => collected.some((item) => item.kind === 'direct'),
    }
  );

  assert.equal(result.exitedEarlyByGrace, true);
  assert.deepEqual(
    result.items.map((x) => x.kind).sort(),
    ['direct', 'magnet']
  );
});

test('withHedgedRetry launches secondary attempt when primary stalls and resolves fastest useful result', async () => {
  const attempts: number[] = [];
  const value = await withHedgedRetry(
    async (attemptIndex) => {
      attempts.push(attemptIndex);
      if (attemptIndex === 0) {
        await new Promise((r) => setTimeout(r, 400));
        return 'slow-primary';
      }
      await new Promise((r) => setTimeout(r, 20));
      return 'fast-hedge';
    },
    { hedgeDelayMs: 40, isUseful: (v) => Boolean(v) }
  );

  assert.equal(value, 'fast-hedge');
  assert.deepEqual(attempts, [0, 1]);
});

test('MirrorHealthTracker ranks healthy fast hosts above degraded/cooling hosts and recovers after success', () => {
  const tracker = new MirrorHealthTracker();
  const now = 500_000;

  tracker.recordSuccess('https://fast.example/a.mp4', 80, now);
  tracker.recordSuccess('https://slow.example/b.mp4', 1200, now);
  tracker.recordFailure('https://bad.example/c.mp4', now);
  tracker.recordFailure('https://bad.example/c.mp4', now);

  assert.equal(tracker.isCoolingDown('https://bad.example/c.mp4', now + 1_000), true);
  const ordered = tracker.orderByHealth(
    ['https://bad.example/c.mp4', 'https://slow.example/b.mp4', 'https://fast.example/a.mp4'],
    (u) => u,
    now + 1_000
  );
  assert.deepEqual(ordered, [
    'https://fast.example/a.mp4',
    'https://slow.example/b.mp4',
    'https://bad.example/c.mp4',
  ]);

  tracker.recordSuccess('https://bad.example/c.mp4', 90, now + 5_000);
  assert.equal(tracker.isCoolingDown('https://bad.example/c.mp4', now + 5_000), false);
});

test('MemoryRangeCache enforces byte cap via LRU eviction and expires stale entries', () => {
  const cache = new MemoryRangeCache({
    maxTotalBytes: 256 * 1024,
    maxEntryBytes: 128 * 1024,
    ttlMs: 5_000,
  });
  const now = 1_000_000;
  const bufA = Buffer.alloc(100 * 1024, 1);
  const bufB = Buffer.alloc(100 * 1024, 2);
  const bufC = Buffer.alloc(100 * 1024, 3);
  const tooBig = Buffer.alloc(200 * 1024, 4);

  assert.equal(cache.set('big', tooBig, 206, {}, now), false);
  assert.equal(cache.set('a', bufA, 206, { 'content-type': 'video/mp4' }, now), true);
  assert.equal(cache.set('b', bufB, 206, { 'content-type': 'video/mp4' }, now), true);
  // Touch 'a' so 'b' becomes LRU and gets evicted when 'c' arrives
  assert.ok(cache.get('a', now + 100));
  assert.equal(cache.set('c', bufC, 206, { 'content-type': 'video/mp4' }, now + 200), true);

  assert.equal(cache.get('b', now + 300), null);
  assert.ok(cache.get('a', now + 300));
  assert.ok(cache.get('c', now + 300));
  // TTL expiry
  assert.equal(cache.get('a', now + 10_000), null);

  const stats = cache.getStats();
  assert.ok(stats.evictions >= 1);
  assert.ok(stats.totalBytes <= 256 * 1024);
});
