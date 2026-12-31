export const MOBILE_NODE_BOOT_DEADLINE_MS = 35_000;
export const MOBILE_NODE_HEALTH_PROBE_TIMEOUT_MS = 2_000;
export const MOBILE_NODE_READ_WAIT_MS = 2_500;
export const MOBILE_NODE_MUTATION_WAIT_MS = 20_000;
export const MOBILE_NODE_API_REQUEST_TIMEOUT_MS = 12_000;
export const MOBILE_NODE_TEST_WAIT_MS = 10_000;

const STREAMING_OR_LONG_LIVED_PATH_RE =
  /^\/api\/(?:proxy\/(?:hls|stream|video|transmux|embedded-subtitle)|torrents\/(?:stream|play)|streams\/proxy|events)/i;

/**
 * Returns adaptive polling delay (ms) during Android embedded Node cold-start
 * so early startup is detected quickly without hammering the WebView/CPU.
 */
export function getMobileNodePollDelayMs(attemptIndex: number): number {
  if (attemptIndex <= 4) return 150;
  if (attemptIndex <= 10) return 250;
  if (attemptIndex <= 18) return 400;
  return 600;
}

/**
 * Returns true when an API path is a continuous media stream or SSE endpoint
 * that must never be aborted by a short foreground API timeout.
 */
export function isLongLivedApiPath(apiPath: string): boolean {
  return STREAMING_OR_LONG_LIVED_PATH_RE.test(apiPath || '');
}

/**
 * Determines how long an incoming `/api/*` request on Android should wait for
 * the embedded Node.js server before either proceeding or falling back to
 * the in-app JS engine.
 * - Read-only GET requests wait only briefly while Node cold-starts so screens render immediately.
 * - Mutations & auth wait longer so data writes stay single-store and consistent.
 */
export function getMobileNodeWaitBudgetMs(params: {
  method: string;
  isAuthOrMutation: boolean;
  mobileNodeStage: 'idle' | 'starting' | 'ready' | 'error';
  mobileNodeReady: boolean;
}): number {
  if (params.mobileNodeReady) return 0;
  if (params.mobileNodeStage === 'error') return 0;
  if (params.isAuthOrMutation || params.method.toUpperCase() !== 'GET') {
    return MOBILE_NODE_MUTATION_WAIT_MS;
  }
  return MOBILE_NODE_READ_WAIT_MS;
}

/**
 * Prevents health checks or test clicks from falsely flipping stage to `error`
 * while a cold-start boot promise is actively running in the background.
 */
export function shouldMarkMobileNodeError(params: {
  mobileNodeReady: boolean;
  bootInFlight: boolean;
}): boolean {
  if (params.mobileNodeReady) return false;
  if (params.bootInFlight) return false;
  return true;
}

/**
 * Returns true when a failed fetch against the local Android loopback server
 * should be retried once (timeout, connection reset, or transient network drop).
 */
export function shouldRetryMobileNodeFetch(params: {
  method: string;
  apiPath: string;
  error: unknown;
  callerAborted: boolean;
}): boolean {
  if (params.callerAborted) return false;
  if (isLongLivedApiPath(params.apiPath)) return false;
  const upper = (params.method || 'GET').toUpperCase();
  if (upper !== 'GET' && upper !== 'HEAD') return false;
  const errName = typeof params.error === 'object' && params.error && 'name' in params.error
    ? String((params.error as any).name)
    : '';
  const errMsg = typeof params.error === 'object' && params.error && 'message' in params.error
    ? String((params.error as any).message)
    : String(params.error || '');
  return errName === 'AbortError' || /failed to fetch|networkerror|load failed|reset|timeout/i.test(errMsg);
}
