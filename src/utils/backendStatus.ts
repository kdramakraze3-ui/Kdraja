export type BackendConnectionMode =
  | 'same-origin'
  | 'dedicated-remote'
  | 'embedded-node'
  | 'embedded-local';

export type MobileNodeStage = 'idle' | 'starting' | 'ready' | 'error';

export interface BackendStatusInput {
  isNativeApp: boolean;
  preferEmbedded: boolean;
  hasDedicatedRemote: boolean;
  mobileNodeReady: boolean;
  mobileNodeStage: MobileNodeStage;
  detectedNoBackendServer: boolean;
  isStandaloneRuntime: boolean;
  connectivityStatus: 'online' | 'offline' | 'connecting';
}

export interface BackendBadgePresentation {
  badgeLabel: string;
  badgeTone: 'online' | 'connecting' | 'offline' | 'neutral';
  fallbackButtonLabel: string;
  fallbackButtonActive: boolean;
  showRetryNodeButton: boolean;
}

export function resolveBackendModePure(
  input: Pick<
    BackendStatusInput,
    'isNativeApp' | 'preferEmbedded' | 'hasDedicatedRemote' | 'detectedNoBackendServer' | 'isStandaloneRuntime'
  >
): BackendConnectionMode {
  if (input.preferEmbedded) return 'embedded-local';
  if (input.hasDedicatedRemote) return 'dedicated-remote';
  if (input.isNativeApp) return 'embedded-node';
  if (input.isStandaloneRuntime || input.detectedNoBackendServer) return 'embedded-local';
  return 'same-origin';
}

export function resolveDisplayBackendUrlPure(params: {
  preferEmbedded: boolean;
  dedicatedRemoteUrl: string;
  isNativeApp: boolean;
  mobileNodeUrl: string;
  windowOrigin: string;
}): string {
  if (params.preferEmbedded) return 'embedded://local';
  if (params.dedicatedRemoteUrl) return params.dedicatedRemoteUrl;
  if (params.isNativeApp) return params.mobileNodeUrl;
  return params.windowOrigin || '';
}

export function getBackendBadgePresentation(params: {
  status: 'online' | 'offline' | 'connecting';
  mode: BackendConnectionMode;
  mobileNodeStage?: MobileNodeStage;
  isNativeApp: boolean;
}): BackendBadgePresentation {
  const { status, mode, mobileNodeStage = 'idle', isNativeApp } = params;

  if (mode === 'embedded-local') {
    return {
      badgeLabel: 'IN-APP JS FALLBACK',
      badgeTone: 'online',
      fallbackButtonLabel: isNativeApp ? 'Use On-Device Node' : 'Use Host Server',
      fallbackButtonActive: true,
      showRetryNodeButton: false,
    };
  }

  if (mode === 'embedded-node') {
    if (status === 'online' && mobileNodeStage === 'ready') {
      return {
        badgeLabel: 'ON-DEVICE NODE ONLINE',
        badgeTone: 'online',
        fallbackButtonLabel: 'Use JS Fallback',
        fallbackButtonActive: false,
        showRetryNodeButton: false,
      };
    }
    if (status === 'connecting' || mobileNodeStage === 'starting' || mobileNodeStage === 'idle') {
      return {
        badgeLabel: 'STARTING NODE…',
        badgeTone: 'connecting',
        fallbackButtonLabel: 'Use JS Fallback',
        fallbackButtonActive: false,
        showRetryNodeButton: true,
      };
    }
    return {
      badgeLabel: 'NODE OFFLINE',
      badgeTone: 'offline',
      fallbackButtonLabel: 'Switch to JS Fallback',
      fallbackButtonActive: false,
      showRetryNodeButton: true,
    };
  }

  if (mode === 'dedicated-remote') {
    if (status === 'offline') {
      return {
        badgeLabel: 'REMOTE OFFLINE',
        badgeTone: 'offline',
        fallbackButtonLabel: isNativeApp ? 'Use JS Fallback' : 'Run Locally (Embedded)',
        fallbackButtonActive: false,
        showRetryNodeButton: false,
      };
    }
    if (status === 'connecting') {
      return {
        badgeLabel: 'CONNECTING…',
        badgeTone: 'connecting',
        fallbackButtonLabel: isNativeApp ? 'Use JS Fallback' : 'Run Locally (Embedded)',
        fallbackButtonActive: false,
        showRetryNodeButton: false,
      };
    }
    return {
      badgeLabel: 'DEDICATED SERVER',
      badgeTone: 'online',
      fallbackButtonLabel: isNativeApp ? 'Use JS Fallback' : 'Run Locally (Embedded)',
      fallbackButtonActive: false,
      showRetryNodeButton: false,
    };
  }

  if (status === 'offline') {
    return {
      badgeLabel: 'OFFLINE',
      badgeTone: 'offline',
      fallbackButtonLabel: 'Run Locally (Embedded)',
      fallbackButtonActive: false,
      showRetryNodeButton: false,
    };
  }

  if (status === 'connecting') {
    return {
      badgeLabel: 'CONNECTING…',
      badgeTone: 'connecting',
      fallbackButtonLabel: 'Run Locally (Embedded)',
      fallbackButtonActive: false,
      showRetryNodeButton: false,
    };
  }

  return {
    badgeLabel: 'SAME-ORIGIN',
    badgeTone: 'neutral',
    fallbackButtonLabel: 'Run Locally (Embedded)',
    fallbackButtonActive: false,
    showRetryNodeButton: false,
  };
}

export function formatBackendConnectionError(params: {
  rawError: string;
  baseUrl: string;
  isNativeApp: boolean;
  mobileNodeError?: string | null;
}): string {
  const raw = (params.rawError || '').trim();
  const nodeErr = (params.mobileNodeError || '').trim();
  const isLoopback = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(params.baseUrl || '');

  if (params.isNativeApp && isLoopback) {
    if (nodeErr) {
      return `On-device Node.js server failed to start: ${nodeErr}`;
    }
    if (/failed to fetch|networkerror|load failed/i.test(raw)) {
      return `On-device Node.js server is not responding on ${params.baseUrl} (${raw}). App requests are still falling back in-memory — tap "Retry Node Server" or "Switch to JS Fallback".`;
    }
  }

  return raw || 'Unable to reach backend server.';
}
