export interface WatchdogHandle {
  gesture: (waitingForGesture: boolean) => void;
  reset: () => void;
  stop: () => void;
}

/**
 * Frame-delivery watchdog matching nuviostreamx.com's exact monitor logic:
 * - Polls every intervalMs (default 1000ms) checking whether playback time and decoded videoWidth are advancing.
 * - Never triggers timeout while paused after frames have started arriving.
 * - Never triggers timeout while waiting on a user autoplay gesture.
 */
export function createPlaybackWatchdog(
  video: Pick<HTMLVideoElement, 'currentTime' | 'videoWidth' | 'paused' | 'ended'>,
  onTimeout: (reason: string, hadFrames: boolean) => void,
  timeoutMs = 45_000,
  intervalMs = 1_000
): WatchdogHandle {
  let lastProgressAt = Date.now();
  let lastTime = Number.isFinite(video.currentTime) ? video.currentTime : 0;
  let waitingForGesture = false;
  let stopped = false;
  let hasDeliveredFrames = false;

  const sample = () => {
    const cur = Number.isFinite(video.currentTime) ? video.currentTime : 0;
    if (cur > lastTime + 0.05 && (video.videoWidth || 0) > 0) {
      lastProgressAt = Date.now();
      hasDeliveredFrames = true;
    }
    lastTime = cur;
  };

  const timer = setInterval(() => {
    sample();
    if (stopped || waitingForGesture || video.ended) {
      return;
    }
    if (hasDeliveredFrames && video.paused) {
      lastProgressAt = Date.now();
      return;
    }
    if (Date.now() - lastProgressAt >= timeoutMs) {
      stopped = true;
      clearInterval(timer);
      onTimeout(
        hasDeliveredFrames
          ? 'The stream stopped delivering playable video.'
          : 'No video frames arrived before the startup timeout. The source may be blocked or use an unsupported codec.',
        hasDeliveredFrames
      );
    }
  }, intervalMs);

  return {
    gesture(pending: boolean) {
      waitingForGesture = pending;
      lastProgressAt = Date.now();
    },
    reset() {
      lastProgressAt = Date.now();
      lastTime = Number.isFinite(video.currentTime) ? video.currentTime : 0;
    },
    stop() {
      stopped = true;
      clearInterval(timer);
    }
  };
}

export function formatPlaybackDiagnostic(opts: {
  kind: string;
  isRelay: boolean;
  engine: string;
  video: Pick<HTMLVideoElement, 'readyState' | 'networkState' | 'error' | 'currentTime' | 'videoWidth'> | null;
}): string {
  const v = opts.video;
  const readyState = v?.readyState ?? 0;
  const networkState = v?.networkState ?? 0;
  const errCode = v?.error?.code ?? 0;
  const currentTime = Number.isFinite(v?.currentTime) ? (v?.currentTime ?? 0).toFixed(1) : '0.0';
  const videoWidth = v?.videoWidth ?? 0;
  return `Format: ${opts.kind} · Path: ${opts.isRelay ? 'relay' : 'direct'} · Engine: ${opts.engine} · Ready: ${readyState} · Network: ${networkState} · Media error: ${errCode} · Position: ${currentTime}s · Video width: ${videoWidth}`;
}
