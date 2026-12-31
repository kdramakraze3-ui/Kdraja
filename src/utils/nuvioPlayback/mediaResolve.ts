import { apiFetch, resolveApiUrl } from '../../services/embeddedLocalServer.js';

export interface ResolvedMediaResult {
  url: string;
  directUrl: string;
  relayUrl: string;
  kind: 'hls' | 'dash' | 'mkv' | 'webm' | 'ts' | 'mp4' | 'unknown';
  mime: string;
  filename?: string;
  requiresRelay: boolean;
  note?: string;
}

export async function resolveNuvioMediaSource(params: {
  url: string;
  headers?: Record<string, string>;
  mode?: 'auto' | 'relay';
  signal?: AbortSignal;
}): Promise<ResolvedMediaResult> {
  const endpoint = resolveApiUrl('/api/media/resolve');
  const controller = new AbortController();
  let timedOut = false;

  const onParentAbort = () => controller.abort();
  if (params.signal) {
    if (params.signal.aborted) {
      controller.abort();
    } else {
      params.signal.addEventListener('abort', onParentAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 30_000);

  try {
    const res = await apiFetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: params.url,
        headers: params.headers || {},
        mode: params.mode || 'auto'
      }),
      signal: controller.signal
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || `Playback resolve failed (${res.status}).`);
    }
    return data as ResolvedMediaResult;
  } catch (err: any) {
    if (timedOut) {
      throw new Error('The playback service did not respond in time. Retry this source.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (params.signal) {
      params.signal.removeEventListener('abort', onParentAbort);
    }
  }
}
