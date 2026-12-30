import type HlsType from 'hls.js';
import type {
  Loader,
  LoaderCallbacks,
  LoaderConfiguration,
  LoaderContext,
  LoaderStats,
} from 'hls.js';
import { apiFetch, resolveApiUrl } from '../services/embeddedLocalServer.js';

const SERVERLESS_HLS_CHUNK_BYTES = 16 * 1024 * 1024;

function createEmptyStats(): LoaderStats {
  const now = performance.now();
  return {
    aborted: false,
    loaded: 0,
    retry: 0,
    total: 0,
    chunkCount: 0,
    bwEstimate: 0,
    loading: { start: now, first: 0, end: 0 },
    parsing: { start: 0, end: 0, dataOffset: 0 } as any,
    buffering: { start: 0, first: 0, end: 0 },
  };
}

function parseContentRangeTotal(contentRange: string | null): { start: number; end: number; total?: number } | null {
  if (!contentRange) return null;
  const m = contentRange.match(/^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i);
  if (!m) return null;
  const start = parseInt(m[1], 10);
  const end = parseInt(m[2], 10);
  const total = m[3] === '*' ? undefined : parseInt(m[3], 10);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return {
    start,
    end,
    total: Number.isFinite(total) ? total : undefined,
  };
}

function concatChunks(chunks: Uint8Array[], totalBytes: number): ArrayBuffer {
  if (chunks.length === 1) {
    const single = chunks[0];
    return single.buffer.slice(single.byteOffset, single.byteOffset + single.byteLength) as ArrayBuffer;
  }
  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged.buffer;
}

export function createHlsChunkLoaderClass(
  HlsClass: typeof HlsType,
  options: { isServerlessBackend: boolean }
) {
  const DefaultLoader = HlsClass.DefaultConfig.loader as unknown as {
    new (config: any): Loader<LoaderContext>;
  };

  return class PineappleHlsLoader extends DefaultLoader {
    private chunkAbortController: AbortController | null = null;
    private chunkDestroyed = false;

    constructor(config: any) {
      super(config);
    }

    public destroy(): void {
      this.chunkDestroyed = true;
      if (this.chunkAbortController) {
        try {
          this.chunkAbortController.abort();
        } catch {}
        this.chunkAbortController = null;
      }
      if (typeof super.destroy === 'function') {
        super.destroy();
      }
    }

    public abort(): void {
      if (this.chunkAbortController) {
        if (this.stats) this.stats.aborted = true;
        try {
          this.chunkAbortController.abort();
        } catch {}
        this.chunkAbortController = null;
      }
      if (typeof super.abort === 'function') {
        super.abort();
      }
    }

    public load(
      context: LoaderContext,
      config: LoaderConfiguration,
      callbacks: LoaderCallbacks<LoaderContext>
    ): void {
      const resolvedUrl = resolveApiUrl(context.url);
      const nextContext: LoaderContext =
        resolvedUrl !== context.url ? { ...context, url: resolvedUrl } : context;

      const shouldChunkProxySegment =
        options.isServerlessBackend &&
        nextContext.responseType === 'arraybuffer' &&
        nextContext.url.includes('/api/proxy/stream') &&
        (nextContext.url.includes('hlsSeg=1') || nextContext.type === 'media-fragment');

      if (!shouldChunkProxySegment) {
        super.load(nextContext, config, callbacks);
        return;
      }

      this.context = nextContext;
      this.stats = createEmptyStats();
      void this.loadInRangeChunks(nextContext, config, callbacks);
    }

    private async loadInRangeChunks(
      context: LoaderContext,
      config: LoaderConfiguration,
      callbacks: LoaderCallbacks<LoaderContext>
    ): Promise<void> {
      const controller = new AbortController();
      this.chunkAbortController = controller;
      const startTime = performance.now();
      this.stats.loading.start = startTime;

      const requestedStart = typeof context.rangeStart === 'number' ? Math.max(0, context.rangeStart) : 0;
      const requestedEnd =
        typeof context.rangeEnd === 'number' && context.rangeEnd >= requestedStart
          ? context.rangeEnd
          : undefined;

      const maxLoadMs =
        config?.loadPolicy?.maxLoadTimeMs || config?.timeout || 60000;
      const timeoutTimer = window.setTimeout(() => {
        if (!this.stats.aborted && !this.chunkDestroyed) {
          controller.abort('timeout');
        }
      }, maxLoadMs);

      const collected: Uint8Array[] = [];
      let totalLoaded = 0;
      let cursor = requestedStart;
      let knownTotal = requestedEnd !== undefined ? requestedEnd + 1 : undefined;
      let abortedByTimeout = false;

      const origAbort = controller.abort.bind(controller);
      controller.abort = (reason?: any) => {
        if (reason === 'timeout') abortedByTimeout = true;
        origAbort(reason);
      };

      try {
        // Fetch first chunk sequentially to discover total size via Content-Range
        const firstEnd =
          requestedEnd !== undefined
            ? Math.min(requestedEnd, cursor + SERVERLESS_HLS_CHUNK_BYTES - 1)
            : cursor + SERVERLESS_HLS_CHUNK_BYTES - 1;

        const firstHeaders: Record<string, string> = {
          ...(context.headers || {}),
          Range: `bytes=${cursor}-${firstEnd}`,
        };

        let firstRes = await apiFetch(context.url, {
          method: 'GET',
          headers: firstHeaders,
          signal: controller.signal,
        });

        // If upstream rejects Range at offset 0 (416/501), fall back once to unbounded GET
        if ((firstRes.status === 416 || firstRes.status === 501) && cursor === requestedStart && requestedEnd === undefined) {
          const plainHeaders = { ...(context.headers || {}) };
          firstRes = await apiFetch(context.url, {
            method: 'GET',
            headers: plainHeaders,
            signal: controller.signal,
          });
        }

        if (!firstRes.ok && firstRes.status !== 206) {
          const errText = await firstRes.text().catch(() => firstRes.statusText || 'Segment load error');
          callbacks.onError(
            { code: firstRes.status || 0, text: errText },
            context,
            firstRes,
            this.stats
          );
          return;
        }

        const firstBuf = await firstRes.arrayBuffer();
        const firstChunk = new Uint8Array(firstBuf);
        if (this.stats.loading.first === 0) {
          this.stats.loading.first = performance.now();
        }

        collected.push(firstChunk);
        totalLoaded += firstChunk.byteLength;
        this.stats.loaded = totalLoaded;
        this.stats.chunkCount = collected.length;

        const firstParsedRange = parseContentRangeTotal(firstRes.headers.get('Content-Range'));
        if (firstParsedRange?.total !== undefined) {
          knownTotal =
            requestedEnd !== undefined
              ? Math.min(requestedEnd + 1, firstParsedRange.total)
              : firstParsedRange.total;
          this.stats.total = knownTotal - requestedStart;
        } else if (firstRes.status === 200) {
          knownTotal = requestedStart + firstChunk.byteLength;
          this.stats.total = firstChunk.byteLength;
        } else if (this.stats.total < totalLoaded) {
          this.stats.total = totalLoaded;
        }

        if (context.progressData && callbacks.onProgress) {
          callbacks.onProgress(this.stats, context, firstBuf, firstRes);
        }

        const firstDone =
          firstRes.status === 200 ||
          firstChunk.byteLength === 0 ||
          (firstParsedRange
            ? ((knownTotal !== undefined && firstParsedRange.end + 1 >= knownTotal) ||
               (firstParsedRange.end - firstParsedRange.start + 1 < SERVERLESS_HLS_CHUNK_BYTES && knownTotal === undefined))
            : ((requestedEnd !== undefined && cursor + firstChunk.byteLength > requestedEnd) ||
               firstChunk.byteLength < SERVERLESS_HLS_CHUNK_BYTES));

        cursor = firstParsedRange ? firstParsedRange.end + 1 : cursor + firstChunk.byteLength;

        if (!firstDone && !this.chunkDestroyed && !this.stats.aborted) {
          if (knownTotal !== undefined && cursor < knownTotal) {
            // Parallel batch fetching when total range length is known
            const ranges: Array<{ start: number; end: number }> = [];
            for (let pos = cursor; pos < knownTotal; pos += SERVERLESS_HLS_CHUNK_BYTES) {
              ranges.push({
                start: pos,
                end: Math.min(knownTotal - 1, pos + SERVERLESS_HLS_CHUNK_BYTES - 1),
              });
            }

            const results = new Array<Uint8Array>(ranges.length);
            const PARALLEL_CONCURRENCY = 3;
            let failed = false;

            for (let i = 0; i < ranges.length && !failed && !this.chunkDestroyed && !this.stats.aborted; i += PARALLEL_CONCURRENCY) {
              const batch = ranges.slice(i, i + PARALLEL_CONCURRENCY);
              await Promise.all(
                batch.map(async (range, bIdx) => {
                  if (failed || this.chunkDestroyed || this.stats.aborted) return;
                  const res = await apiFetch(context.url, {
                    method: 'GET',
                    headers: {
                      ...(context.headers || {}),
                      Range: `bytes=${range.start}-${range.end}`,
                    },
                    signal: controller.signal,
                  });
                  if (!res.ok && res.status !== 206) {
                    failed = true;
                    const errText = await res.text().catch(() => res.statusText || 'Segment load error');
                    callbacks.onError(
                      { code: res.status || 0, text: errText },
                      context,
                      res,
                      this.stats
                    );
                    return;
                  }
                  const buf = await res.arrayBuffer();
                  const chunk = new Uint8Array(buf);
                  results[i + bIdx] = chunk;
                  totalLoaded += chunk.byteLength;
                  this.stats.loaded = totalLoaded;
                  this.stats.chunkCount += 1;
                  if (context.progressData && callbacks.onProgress) {
                    callbacks.onProgress(this.stats, context, buf, res);
                  }
                })
              );
            }

            if (failed) return;
            for (const r of results) {
              if (r && r.byteLength > 0) collected.push(r);
            }
          } else {
            // Sequential fallback when upstream didn't disclose total size
            while (!this.chunkDestroyed && !this.stats.aborted) {
              const upperBound =
                requestedEnd !== undefined
                  ? Math.min(requestedEnd, cursor + SERVERLESS_HLS_CHUNK_BYTES - 1)
                  : cursor + SERVERLESS_HLS_CHUNK_BYTES - 1;

              const res = await apiFetch(context.url, {
                method: 'GET',
                headers: {
                  ...(context.headers || {}),
                  Range: `bytes=${cursor}-${upperBound}`,
                },
                signal: controller.signal,
              });

              if (!res.ok && res.status !== 206) {
                const errText = await res.text().catch(() => res.statusText || 'Segment load error');
                callbacks.onError(
                  { code: res.status || 0, text: errText },
                  context,
                  res,
                  this.stats
                );
                return;
              }

              const buf = await res.arrayBuffer();
              const chunk = new Uint8Array(buf);
              collected.push(chunk);
              totalLoaded += chunk.byteLength;
              this.stats.loaded = totalLoaded;
              this.stats.chunkCount = collected.length;

              const parsedRange = parseContentRangeTotal(res.headers.get('Content-Range'));
              if (parsedRange?.total !== undefined) {
                knownTotal =
                  requestedEnd !== undefined
                    ? Math.min(requestedEnd + 1, parsedRange.total)
                    : parsedRange.total;
                this.stats.total = knownTotal - requestedStart;
              } else if (this.stats.total < totalLoaded) {
                this.stats.total = totalLoaded;
              }

              if (context.progressData && callbacks.onProgress) {
                callbacks.onProgress(this.stats, context, buf, res);
              }

              if (res.status === 200 || chunk.byteLength === 0) {
                break;
              }

              if (parsedRange) {
                cursor = parsedRange.end + 1;
                if (knownTotal !== undefined && cursor >= knownTotal) break;
                if (parsedRange.end - parsedRange.start + 1 < SERVERLESS_HLS_CHUNK_BYTES && knownTotal === undefined) break;
              } else {
                cursor += chunk.byteLength;
                if (requestedEnd !== undefined && cursor > requestedEnd) break;
                if (chunk.byteLength < SERVERLESS_HLS_CHUNK_BYTES) break;
              }
            }
          }
        }

        if (this.chunkDestroyed || this.stats.aborted) {
          callbacks.onAbort?.(this.stats, context, null);
          return;
        }

        const now = performance.now();
        this.stats.loading.end = now;
        if (this.stats.total === 0) this.stats.total = totalLoaded;
        const elapsedSec = Math.max(0.001, (now - startTime) / 1000);
        this.stats.bwEstimate = Math.round((totalLoaded * 8) / elapsedSec);

        const data = concatChunks(collected, totalLoaded);
        callbacks.onSuccess(
          {
            url: context.url,
            data,
          },
          this.stats,
          context,
          null
        );
      } catch (err: any) {
        if (this.chunkDestroyed || this.stats.aborted) {
          callbacks.onAbort?.(this.stats, context, null);
          return;
        }
        if (abortedByTimeout) {
          callbacks.onTimeout(this.stats, context, null);
          return;
        }
        callbacks.onError(
          { code: 0, text: err?.message || 'Chunked HLS fragment load failed' },
          context,
          null,
          this.stats
        );
      } finally {
        clearTimeout(timeoutTimer);
        if (this.chunkAbortController === controller) {
          this.chunkAbortController = null;
        }
      }
    }
  };
}
