export type BackendConnectionMode =
  | 'same-origin'
  | 'dedicated-remote'
  | 'embedded-local';

export interface BackendStatusInput {
  isNativeApp: boolean;
  preferEmbedded: boolean;
  hasDedicatedRemote: boolean;
  detectedNoBackendServer: boolean;
  isStandaloneRuntime: boolean;
  connectivityStatus: 'online' | 'offline' | 'connecting';
}

export interface BackendBadgePresentation {
  badgeLabel: string;
  badgeTone: 'online' | 'connecting' | 'offline' | 'neutral';
  fallbackButtonLabel: string;
  fallbackButtonActive: boolean;
}

export function resolveBackendModePure(
  input: Pick<
    BackendStatusInput,
    'isNativeApp' | 'preferEmbedded' | 'hasDedicatedRemote' | 'detectedNoBackendServer' | 'isStandaloneRuntime'
  >
): BackendConnectionMode {
  if (input.preferEmbedded) return 'embedded-local';
  if (input.hasDedicatedRemote) return 'dedicated-remote';
  if (input.isNativeApp || input.isStandaloneRuntime || input.detectedNoBackendServer) {
    return 'embedded-local';
  }
  return 'same-origin';
}

export function resolveDisplayBackendUrlPure(params: {
  preferEmbedded: boolean;
  dedicatedRemoteUrl: string;
  isNativeApp: boolean;
  windowOrigin: string;
}): string {
  if (params.preferEmbedded) return 'embedded://local';
  if (params.dedicatedRemoteUrl) return params.dedicatedRemoteUrl;
  if (params.isNativeApp) return 'embedded://local';
  return params.windowOrigin || '';
}

export function getBackendBadgePresentation(params: {
  status: 'online' | 'offline' | 'connecting';
  mode: BackendConnectionMode;
  isNativeApp: boolean;
  hasDedicatedRemote?: boolean;
}): BackendBadgePresentation {
  const { status, mode, isNativeApp } = params;

  if (mode === 'embedded-local') {
    return {
      badgeLabel: 'STANDALONE CLIENT',
      badgeTone: 'online',
      fallbackButtonLabel: isNativeApp ? 'Use Remote Server' : 'Use Host Server',
      fallbackButtonActive: true,
    };
  }

  if (mode === 'dedicated-remote') {
    if (status === 'offline') {
      return {
        badgeLabel: 'SERVER OFFLINE',
        badgeTone: 'offline',
        fallbackButtonLabel: 'Run Offline Client',
        fallbackButtonActive: false,
      };
    }
    if (status === 'connecting') {
      return {
        badgeLabel: 'CONNECTING…',
        badgeTone: 'connecting',
        fallbackButtonLabel: 'Run Offline Client',
        fallbackButtonActive: false,
      };
    }
    return {
      badgeLabel: 'SEPARATE SERVER',
      badgeTone: 'online',
      fallbackButtonLabel: 'Run Offline Client',
      fallbackButtonActive: false,
    };
  }

  if (status === 'offline') {
    return {
      badgeLabel: 'OFFLINE',
      badgeTone: 'offline',
      fallbackButtonLabel: 'Run Offline Client',
      fallbackButtonActive: false,
    };
  }

  if (status === 'connecting') {
    return {
      badgeLabel: 'CONNECTING…',
      badgeTone: 'connecting',
      fallbackButtonLabel: 'Run Offline Client',
      fallbackButtonActive: false,
    };
  }

  return {
    badgeLabel: 'SAME-ORIGIN',
    badgeTone: 'neutral',
    fallbackButtonLabel: 'Run Offline Client',
    fallbackButtonActive: false,
  };
}

export function formatBackendConnectionError(params: {
  rawError: string;
  baseUrl: string;
}): string {
  const raw = (params.rawError || '').trim();
  if (/failed to fetch|networkerror|load failed/i.test(raw) && params.baseUrl) {
    return `Unable to reach backend server at ${params.baseUrl} (${raw}). Verify the server URL is running and reachable, or switch to Standalone Client mode.`;
  }
  return raw || 'Unable to reach backend server.';
}
