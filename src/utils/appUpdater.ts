import { APP_VERSION } from './appPreferences';

declare const __BIZU_BUILD_ID__: string | undefined;
declare const __BIZU_APP_VERSION__: string | undefined;

export type RuntimePlatform = 'Windows .exe' | 'Android APK' | 'Web';

export interface AppUpdateInfo {
  available: boolean;
  remoteVersion: string;
  remoteBuildId: string;
  releasedAt?: string;
  source: 'version-manifest' | 'service-worker' | 'none';
}

export const CURRENT_APP_VERSION: string =
  typeof __BIZU_APP_VERSION__ === 'string' && __BIZU_APP_VERSION__.trim()
    ? __BIZU_APP_VERSION__
    : APP_VERSION;

export const CURRENT_BUILD_ID: string =
  typeof __BIZU_BUILD_ID__ === 'string' && __BIZU_BUILD_ID__.trim()
    ? __BIZU_BUILD_ID__
    : 'dev';

export function detectRuntimePlatform(): RuntimePlatform {
  if (typeof window === 'undefined') return 'Web';
  if (window.bizuDesktop?.isDesktop) return 'Windows .exe';
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  if (cap?.isNativePlatform?.()) return 'Android APK';
  const ua = navigator.userAgent || '';
  if (/Android/i.test(ua) && /; wv\)/i.test(ua)) return 'Android APK';
  return 'Web';
}

export function getRuntimeDeviceLabel(): string {
  const platform = detectRuntimePlatform();
  if (platform === 'Windows .exe') return 'Windows PC (.exe)';
  if (platform === 'Android APK') return 'Android (.apk)';
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  if (/Android/i.test(ua)) return 'Android Web';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS Web';
  if (/Windows/i.test(ua)) return 'Windows Web';
  if (/Mac/i.test(ua)) return 'Mac Web';
  return 'Navegador';
}

export async function checkForAppUpdate(): Promise<AppUpdateInfo> {
  if (typeof window === 'undefined') {
    return {
      available: false,
      remoteVersion: CURRENT_APP_VERSION,
      remoteBuildId: CURRENT_BUILD_ID,
      source: 'none',
    };
  }

  // 1. Check Service Worker waiting state (works offline-first on PWA/Web/Android WebView)
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.update().catch(() => {
          // ignore offline SW update error
        });
        if (reg.waiting) {
          return {
            available: true,
            remoteVersion: CURRENT_APP_VERSION,
            remoteBuildId: `sw-${Date.now()}`,
            source: 'service-worker',
          };
        }
      }
    }
  } catch {
    // ignore SW check errors
  }

  // 2. Fetch live /version.json directly from network (universal across Web, Android APK & Windows EXE)
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache' },
    });
    if (!res.ok) {
      return {
        available: false,
        remoteVersion: CURRENT_APP_VERSION,
        remoteBuildId: CURRENT_BUILD_ID,
        source: 'none',
      };
    }
    const data = (await res.json()) as {
      version?: string;
      buildId?: string;
      releasedAt?: string;
    };
    const remoteVersion = String(data.version || CURRENT_APP_VERSION).trim();
    const remoteBuildId = String(data.buildId || '').trim();

    const versionChanged = remoteVersion !== '' && remoteVersion !== CURRENT_APP_VERSION;
    const buildChanged =
      CURRENT_BUILD_ID !== 'dev' &&
      remoteBuildId !== '' &&
      remoteBuildId !== 'dev' &&
      remoteBuildId !== CURRENT_BUILD_ID;

    if (versionChanged || buildChanged) {
      return {
        available: true,
        remoteVersion,
        remoteBuildId: remoteBuildId || remoteVersion,
        releasedAt: data.releasedAt,
        source: 'version-manifest',
      };
    }
  } catch {
    // Offline or network unreachable — silently skip
  }

  return {
    available: false,
    remoteVersion: CURRENT_APP_VERSION,
    remoteBuildId: CURRENT_BUILD_ID,
    source: 'none',
  };
}

export async function applyAppUpdate(): Promise<void> {
  if (typeof window === 'undefined') return;

  // Activate any waiting Service Worker first
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg?.waiting) {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
    }
  } catch {
    // continue with cache clear + reload
  }

  // Clear browser / WebView Cache Storage so new bundle loads cleanly
  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch {
    // ignore cache clear error
  }

  // Windows Electron (.exe): clear Electron HTTP session cache and reload LIVE_APP_URL
  if (window.bizuDesktop?.reloadClean) {
    try {
      await window.bizuDesktop.reloadClean();
      return;
    } catch {
      // fallback to standard reload
    }
  }

  window.location.reload();
}
