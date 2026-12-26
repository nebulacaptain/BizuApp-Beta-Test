/**
 * Pure bootstrap, platform detection, and formatting helpers extracted from App.tsx.
 */

import type { ThemeId } from '../types/bizu';

export const THEME_STORAGE_KEY = 'bizuapp_theme_v2';
export const BG_IMAGE_KEY = 'bizuapp_bg_image';
export const BG_OPACITY_KEY = 'bizuapp_bg_opacity';
export const TICKET_WIDTH_KEY = 'bizuapp_ticket_width';
export const TICKET_EXPENSES_KEY = 'bizuapp_ticket_expenses';
export const UNLOCKED_BRANCH_PREFIX = 'bizuapp_unlocked_branch_';
export const DEVICE_ID_STORAGE_KEY = 'bizuapp_device_id_v1';

export type RuntimePlatform = 'Windows PC' | 'Android' | 'iOS' | 'Web';

export function detectRuntimePlatform(): RuntimePlatform {
  if (typeof window === 'undefined') return 'Web';
  const win = window as unknown as {
    posdataDesktop?: { isDesktop?: boolean };
    bizuDesktop?: { isDesktop?: boolean };
    Capacitor?: { getPlatform?: () => string };
  };
  if (win.posdataDesktop?.isDesktop || win.bizuDesktop?.isDesktop) return 'Windows PC';
  const capPlatform = win.Capacitor?.getPlatform?.();
  if (capPlatform === 'android') return 'Android';
  if (capPlatform === 'ios') return 'iOS';
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (/Android/i.test(ua)) return 'Android';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
  if (/Windows NT/i.test(ua)) return 'Windows PC';
  return 'Web';
}

export function readStoredTheme(validThemes: ThemeId[], fallback: ThemeId): ThemeId {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY) as ThemeId | null;
    if (raw && validThemes.includes(raw)) return raw;
  } catch {
    // ignore storage errors
  }
  return fallback;
}

export function readStoredBoolean(key: string, fallback: boolean): boolean {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  } catch {
    // ignore storage errors
  }
  return fallback;
}

export function readStoredClampedNumber(
  key: string,
  min: number,
  max: number,
  fallback: number,
): number {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = parseFloat(localStorage.getItem(key) || '');
    if (Number.isFinite(raw)) {
      return Math.min(max, Math.max(min, raw));
    }
  } catch {
    // ignore storage errors
  }
  return fallback;
}

export function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'web_srv';
  try {
    const existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{4,64}$/.test(existing)) return existing;
    const next = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, next);
    return next;
  } catch {
    return `dev_${Math.random().toString(36).slice(2, 10)}`;
  }
}
