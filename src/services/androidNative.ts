import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { Network } from '@capacitor/network';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import { resetBackendConnectivity } from './embeddedLocalServer.js';
import { initDeviceCodecCache } from './codecCapabilities.js';

export type AndroidBackHandler = () => boolean;

const backHandlers: AndroidBackHandler[] = [];
let bridgeInitialized = false;
let isNetworkOnline = true;
let isCurrentlyFullscreen = false;

export function isAndroidNativeApp(): boolean {
  try {
    return (
      typeof Capacitor !== 'undefined' &&
      typeof Capacitor.isNativePlatform === 'function' &&
      Capacitor.isNativePlatform() &&
      Capacitor.getPlatform() === 'android'
    );
  } catch {
    return false;
  }
}

export function isNativeCapacitorRuntime(): boolean {
  try {
    return (
      typeof Capacitor !== 'undefined' &&
      typeof Capacitor.isNativePlatform === 'function' &&
      Capacitor.isNativePlatform()
    );
  } catch {
    return false;
  }
}

export function getNetworkOnlineState(): boolean {
  return isNetworkOnline;
}

/**
 * Registers a LIFO back-button handler (modals, drawers, fullscreen player, etc.).
 * Return `true` to consume the back press, or `false` to pass through to earlier handlers / router history.
 */
export function registerAndroidBackHandler(handler: AndroidBackHandler): () => void {
  backHandlers.push(handler);
  return () => {
    const idx = backHandlers.lastIndexOf(handler);
    if (idx !== -1) {
      backHandlers.splice(idx, 1);
    }
  };
}

export async function enterImmersiveFullscreen(): Promise<void> {
  isCurrentlyFullscreen = true;
  if (!isNativeCapacitorRuntime()) return;
  try {
    await StatusBar.hide();
  } catch {}
  try {
    await ScreenOrientation.lock({ orientation: 'landscape' });
  } catch {}
}

export async function exitImmersiveFullscreen(): Promise<void> {
  isCurrentlyFullscreen = false;
  if (!isNativeCapacitorRuntime()) return;
  try {
    await ScreenOrientation.unlock();
  } catch {}
  try {
    await StatusBar.show();
    await StatusBar.setStyle({ style: Style.Dark });
    await StatusBar.setBackgroundColor({ color: '#050507' });
  } catch {}
}

function handleHardwareBackButton(canGoBack: boolean) {
  // 1. Run registered overlays/drawers/modals in LIFO order
  for (let i = backHandlers.length - 1; i >= 0; i--) {
    try {
      if (backHandlers[i]()) {
        return;
      }
    } catch {}
  }

  // 2. If a DOM fullscreen element is active, exit it cleanly
  if (typeof document !== 'undefined' && document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
    if (isCurrentlyFullscreen) {
      void exitImmersiveFullscreen();
    }
    return;
  }

  // 3. Navigate router history if not on root home screen
  if (typeof window !== 'undefined') {
    const path = window.location.pathname || '/';
    const hasSearch = Boolean(window.location.search && window.location.search !== '?');
    const onRoot = (path === '/' || path === '') && !hasSearch;
    if (!onRoot || canGoBack) {
      if (window.history.length > 1 || canGoBack) {
        window.history.back();
        return;
      }
    }
  }

  // 4. Only exit app when at root home screen with no open overlays
  CapacitorApp.exitApp().catch(() => {});
}

export function initAndroidNativeBridge(): void {
  if (bridgeInitialized || typeof window === 'undefined') return;
  bridgeInitialized = true;
  void initDeviceCodecCache().catch(() => {});

  const updateBrowserOnline = () => {
    const online = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
    isNetworkOnline = online;
    resetBackendConnectivity(online);
    try {
      window.dispatchEvent(
        new CustomEvent('pineapple-network-change', {
          detail: { connected: online, connectionType: online ? 'unknown' : 'none' },
        })
      );
    } catch {}
  };

  window.addEventListener('online', updateBrowserOnline);
  window.addEventListener('offline', updateBrowserOnline);

  if (!isNativeCapacitorRuntime()) {
    return;
  }

  // Configure Android status bar for dark cinema canvas
  void (async () => {
    try {
      await StatusBar.setOverlaysWebView({ overlay: false });
    } catch {}
    try {
      await StatusBar.setStyle({ style: Style.Dark });
      await StatusBar.setBackgroundColor({ color: '#050507' });
    } catch {}
  })();

  // Hardware / gesture Back button handler
  void CapacitorApp.addListener('backButton', ({ canGoBack }) => {
    handleHardwareBackButton(Boolean(canGoBack));
  }).catch(() => {});

  // App lifecycle pause/resume: flush active playback progress & recheck backend connectivity
  void CapacitorApp.addListener('appStateChange', ({ isActive }) => {
    try {
      if (isActive) {
        if (isCurrentlyFullscreen) {
          void StatusBar.hide().catch(() => {});
        }
        window.dispatchEvent(new CustomEvent('pineapple-app-resume'));
      } else {
        window.dispatchEvent(new CustomEvent('pineapple-app-pause'));
      }
    } catch {}
  }).catch(() => {});

  // Initial & reactive network connectivity monitoring
  void Network.getStatus()
    .then(status => {
      isNetworkOnline = Boolean(status?.connected);
      resetBackendConnectivity(isNetworkOnline);
    })
    .catch(() => {});

  void Network.addListener('networkStatusChange', status => {
    isNetworkOnline = Boolean(status?.connected);
    resetBackendConnectivity(isNetworkOnline);
    try {
      window.dispatchEvent(new CustomEvent('pineapple-network-change', { detail: status }));
    } catch {}
  }).catch(() => {});
}
