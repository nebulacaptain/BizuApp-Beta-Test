import { APP_VERSION } from './appPreferences';

declare const __BIZU_BUILD_ID__: string | undefined;
declare const __BIZU_APP_VERSION__: string | undefined;
declare const __BIZU_GITHUB_REPO__: string | undefined;

export type RuntimePlatform = 'Windows .exe' | 'Android APK' | 'Web';

export type UpdateSource =
  | 'github-release'
  | 'github-manifest'
  | 'version-manifest'
  | 'service-worker'
  | 'none';

export interface AppUpdateInfo {
  available: boolean;
  remoteVersion: string;
  remoteBuildId: string;
  releasedAt?: string;
  downloadUrl?: string;
  releaseUrl?: string;
  repo?: string;
  repoPrivateOrUnreachable?: boolean;
  source: UpdateSource;
}

export const CURRENT_APP_VERSION: string =
  typeof __BIZU_APP_VERSION__ === 'string' && __BIZU_APP_VERSION__.trim()
    ? __BIZU_APP_VERSION__
    : APP_VERSION;

export const CURRENT_BUILD_ID: string =
  typeof __BIZU_BUILD_ID__ === 'string' && __BIZU_BUILD_ID__.trim()
    ? __BIZU_BUILD_ID__
    : 'dev';

export const GITHUB_REPO: string =
  typeof __BIZU_GITHUB_REPO__ === 'string' && __BIZU_GITHUB_REPO__.trim()
    ? __BIZU_GITHUB_REPO__.trim()
    : 'nebulacaptain/BizuApp-Beta-Test';

export const GITHUB_RELEASES_URL = `https://github.com/${GITHUB_REPO}/releases`;

/**
 * Compares two semantic version strings (e.g. "1.0.1" vs "1.0.0").
 * Returns > 0 if `remote` is newer, < 0 if older, 0 if equal.
 */
export function compareSemver(remote: string, current: string): number {
  const parse = (v: string) =>
    v
      .trim()
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((part) => {
        const n = Number.parseInt(part, 10);
        return Number.isFinite(n) && n >= 0 ? n : 0;
      });
  const a = parse(remote);
  const b = parse(current);
  const len = Math.max(a.length, b.length, 3);
  for (let i = 0; i < len; i += 1) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

const IGNORED_BUILD_IDS = new Set(['', 'dev', '1.0.0-initial']);

/**
 * Determines whether a remote release/manifest represents a newer build than the running client.
 * Never suggests a downgrade when remote semver is older than current semver.
 */
export function isRemoteUpdateNewer(params: {
  currentVersion: string;
  currentBuildId: string;
  remoteVersion: string;
  remoteBuildId?: string;
}): boolean {
  const remoteVer = params.remoteVersion.trim().replace(/^v/i, '');
  const currentVer = params.currentVersion.trim().replace(/^v/i, '');
  if (!remoteVer) return false;

  const cmp = compareSemver(remoteVer, currentVer);
  if (cmp > 0) return true;
  if (cmp < 0) return false;

  const curBuild = (params.currentBuildId || '').trim();
  const remBuild = (params.remoteBuildId || '').trim();
  if (
    !IGNORED_BUILD_IDS.has(curBuild) &&
    !IGNORED_BUILD_IDS.has(remBuild) &&
    remBuild !== curBuild &&
    remBuild !== remoteVer &&
    remBuild !== `v${remoteVer}`
  ) {
    return true;
  }
  return false;
}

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

interface GithubReleaseAsset {
  name?: string;
  browser_download_url?: string;
}

interface GithubReleasePayload {
  tag_name?: string;
  published_at?: string;
  html_url?: string;
  assets?: GithubReleaseAsset[];
}

async function checkGithubFromBrowser(platform: RuntimePlatform): Promise<AppUpdateInfo> {
  let repoPrivateOrUnreachable = false;

  // A. Check GitHub Releases API (contains compiled .exe, .apk and latest-version.json)
  try {
    const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, {
      cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (res.ok) {
      const rel = (await res.json()) as GithubReleasePayload;
      const tag = String(rel.tag_name || '').trim();
      const remoteVersion = tag.replace(/^v/i, '').trim() || CURRENT_APP_VERSION;
      const remoteBuildId = tag || remoteVersion;
      const assets = Array.isArray(rel.assets) ? rel.assets : [];
      const setupAsset = assets.find((a) => /POSData-Setup\.exe$/i.test(String(a?.name || '')));
      const apkAsset = assets.find((a) => /POSData-Android\.apk$/i.test(String(a?.name || '')));
      const releaseUrl = rel.html_url || GITHUB_RELEASES_URL;
      const downloadUrl =
        platform === 'Windows .exe'
          ? setupAsset?.browser_download_url || releaseUrl
          : platform === 'Android APK'
            ? apkAsset?.browser_download_url || releaseUrl
            : releaseUrl;

      const available = isRemoteUpdateNewer({
        currentVersion: CURRENT_APP_VERSION,
        currentBuildId: CURRENT_BUILD_ID,
        remoteVersion,
        remoteBuildId,
      });

      return {
        available,
        remoteVersion,
        remoteBuildId,
        releasedAt: rel.published_at,
        downloadUrl,
        releaseUrl,
        repo: GITHUB_REPO,
        source: available ? 'github-release' : 'none',
      };
    }
    if (res.status === 404 || res.status === 403) {
      repoPrivateOrUnreachable = true;
    }
  } catch {
    // Offline or blocked — try raw fallback below
  }

  // B. Fallback to raw public/version.json in main branch
  try {
    const rawRes = await fetch(
      `https://raw.githubusercontent.com/${GITHUB_REPO}/main/public/version.json?t=${Date.now()}`,
      { cache: 'no-store' },
    );
    if (rawRes.ok) {
      const data = (await rawRes.json()) as {
        version?: string;
        buildId?: string;
        releasedAt?: string;
      };
      const remoteVersion = String(data.version || CURRENT_APP_VERSION).trim();
      const remoteBuildId = String(data.buildId || '').trim();
      const available = isRemoteUpdateNewer({
        currentVersion: CURRENT_APP_VERSION,
        currentBuildId: CURRENT_BUILD_ID,
        remoteVersion,
        remoteBuildId,
      });
      return {
        available,
        remoteVersion,
        remoteBuildId: remoteBuildId || remoteVersion,
        releasedAt: data.releasedAt,
        releaseUrl: GITHUB_RELEASES_URL,
        downloadUrl: GITHUB_RELEASES_URL,
        repo: GITHUB_REPO,
        source: available ? 'github-manifest' : 'none',
      };
    }
    if (rawRes.status === 404 || rawRes.status === 403) {
      repoPrivateOrUnreachable = true;
    }
  } catch {
    // Offline
  }

  return {
    available: false,
    remoteVersion: CURRENT_APP_VERSION,
    remoteBuildId: CURRENT_BUILD_ID,
    releaseUrl: GITHUB_RELEASES_URL,
    repo: GITHUB_REPO,
    repoPrivateOrUnreachable,
    source: 'none',
  };
}

export async function checkForAppUpdate(): Promise<AppUpdateInfo> {
  if (typeof window === 'undefined') {
    return {
      available: false,
      remoteVersion: CURRENT_APP_VERSION,
      remoteBuildId: CURRENT_BUILD_ID,
      repo: GITHUB_REPO,
      source: 'none',
    };
  }

  const platform = detectRuntimePlatform();
  const isLocalBundledDesktop =
    platform === 'Windows .exe' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  // 1. Check Service Worker waiting state (Web / PWA / hosted WebView)
  if (!isLocalBundledDesktop) {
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
              repo: GITHUB_REPO,
              source: 'service-worker',
            };
          }
        }
      }
    } catch {
      // ignore SW check errors
    }

    // 2. Fetch live /version.json directly from deployed web host
    try {
      const res = await fetch(`/version.json?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (res.ok) {
        const data = (await res.json()) as {
          version?: string;
          buildId?: string;
          releasedAt?: string;
        };
        const remoteVersion = String(data.version || CURRENT_APP_VERSION).trim();
        const remoteBuildId = String(data.buildId || '').trim();
        if (
          isRemoteUpdateNewer({
            currentVersion: CURRENT_APP_VERSION,
            currentBuildId: CURRENT_BUILD_ID,
            remoteVersion,
            remoteBuildId,
          })
        ) {
          return {
            available: true,
            remoteVersion,
            remoteBuildId: remoteBuildId || remoteVersion,
            releasedAt: data.releasedAt,
            repo: GITHUB_REPO,
            source: 'version-manifest',
          };
        }
      }
    } catch {
      // Offline or unreachable — proceed to GitHub check
    }
  }

  // 3. Windows Electron (.exe): check GitHub Releases via trusted Node IPC (no CORS limits)
  if (platform === 'Windows .exe' && window.bizuDesktop?.checkGithubUpdate) {
    try {
      const gh = await window.bizuDesktop.checkGithubUpdate();
      if (gh && gh.ok && gh.version) {
        const remoteVersion = String(gh.version).trim();
        const remoteBuildId = String(gh.buildId || remoteVersion).trim();
        const available = isRemoteUpdateNewer({
          currentVersion: CURRENT_APP_VERSION,
          currentBuildId: CURRENT_BUILD_ID,
          remoteVersion,
          remoteBuildId,
        });
        const releaseUrl = gh.releaseUrl || GITHUB_RELEASES_URL;
        const downloadUrl = gh.windowsSetupUrl || releaseUrl;
        return {
          available,
          remoteVersion,
          remoteBuildId,
          releasedAt: gh.releasedAt,
          downloadUrl,
          releaseUrl,
          repo: gh.repo || GITHUB_REPO,
          source: available ? (gh.source || 'github-release') : 'none',
        };
      }
      return {
        available: false,
        remoteVersion: CURRENT_APP_VERSION,
        remoteBuildId: CURRENT_BUILD_ID,
        releaseUrl: GITHUB_RELEASES_URL,
        repo: gh?.repo || GITHUB_REPO,
        repoPrivateOrUnreachable: Boolean(gh?.repoPrivateOrUnreachable),
        source: 'none',
      };
    } catch {
      // fall through to browser check
    }
  }

  // 4. Web & Android APK: check GitHub Releases / raw version.json directly
  return checkGithubFromBrowser(platform);
}

function triggerExternalDownloadLink(url: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export interface AppUpdateDownloadProgress {
  phase: 'checking' | 'downloading' | 'verifying' | 'installing' | 'error' | 'cancelled';
  percent: number;
  receivedBytes: number;
  totalBytes: number;
  message: string;
}

export interface ApplyAppUpdateResult {
  ok: boolean;
  installed: boolean;
  code?: string;
  message?: string;
  releaseUrl?: string;
}

export function subscribeToDesktopUpdateProgress(
  callback: (progress: AppUpdateDownloadProgress) => void,
): () => void {
  if (typeof window === 'undefined' || !window.bizuDesktop?.onUpdateDownloadProgress) {
    return () => {};
  }
  return window.bizuDesktop.onUpdateDownloadProgress(callback);
}

export async function cancelDesktopUpdateDownload(): Promise<boolean> {
  if (typeof window === 'undefined' || !window.bizuDesktop?.cancelUpdateDownload) {
    return false;
  }
  try {
    return await window.bizuDesktop.cancelUpdateDownload();
  } catch {
    return false;
  }
}

export async function openGithubReleaseManually(url?: string): Promise<void> {
  if (typeof window === 'undefined') return;
  const targetUrl = url || GITHUB_RELEASES_URL;
  if (window.bizuDesktop?.openUpdateDownload) {
    await window.bizuDesktop.openUpdateDownload(targetUrl);
    return;
  }
  triggerExternalDownloadLink(targetUrl);
}

export async function applyAppUpdate(info?: AppUpdateInfo | null): Promise<ApplyAppUpdateResult> {
  if (typeof window === 'undefined') {
    return { ok: false, installed: false, message: 'Entorno sin ventana disponible.' };
  }

  const platform = detectRuntimePlatform();
  const isGithubNativeUpdate =
    info?.source === 'github-release' || info?.source === 'github-manifest';

  // Windows (.exe): download POSData-Setup.exe directly inside Electron, verify it, and auto-launch installer
  if (platform === 'Windows .exe' && isGithubNativeUpdate) {
    if (window.bizuDesktop?.downloadAndInstallUpdate) {
      return window.bizuDesktop.downloadAndInstallUpdate({
        downloadUrl: info?.downloadUrl,
        releaseUrl: info?.releaseUrl || GITHUB_RELEASES_URL,
        remoteVersion: info?.remoteVersion,
      });
    }
    const targetUrl = info?.downloadUrl || info?.releaseUrl || GITHUB_RELEASES_URL;
    if (window.bizuDesktop?.openUpdateDownload) {
      await window.bizuDesktop.openUpdateDownload(targetUrl);
      return { ok: true, installed: false, code: 'OPENED_EXTERNAL', releaseUrl: targetUrl };
    }
    triggerExternalDownloadLink(targetUrl);
    return { ok: true, installed: false, code: 'OPENED_EXTERNAL', releaseUrl: targetUrl };
  }

  // Android (.apk): open direct APK installer download from GitHub Releases
  if (platform === 'Android APK' && isGithubNativeUpdate) {
    const targetUrl = info?.downloadUrl || info?.releaseUrl || GITHUB_RELEASES_URL;
    triggerExternalDownloadLink(targetUrl);
    return { ok: true, installed: false, code: 'OPENED_EXTERNAL', releaseUrl: targetUrl };
  }

  // Web / PWA: if update came only from GitHub while web host hasn't rebuilt yet, open release or reload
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

  // Windows Electron (.exe): clear Electron HTTP session cache and reload
  if (window.bizuDesktop?.reloadClean) {
    try {
      await window.bizuDesktop.reloadClean();
      return { ok: true, installed: true, code: 'RELOADED' };
    } catch {
      // fallback to standard reload
    }
  }

  window.location.reload();
  return { ok: true, installed: true, code: 'RELOADED' };
}
