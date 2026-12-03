import { InjectionToken } from '@angular/core';

export type Platform = 'android' | 'ios' | 'desktop';
export type Browser = 'chrome' | 'edge' | 'samsung' | 'firefox' | 'safari' | 'other';

export interface DeviceInfo {
  userAgent: string;
  maxTouchPoints: number;
  /** O app já está aberto instalado (janela própria, sem barra do navegador)? */
  standalone: boolean;
}

/** Trocável nos testes para simular Android, iPhone ou PC. */
export const DEVICE_INFO = new InjectionToken<DeviceInfo>('DEVICE_INFO', {
  providedIn: 'root',
  factory: () => ({
    userAgent: typeof navigator === 'undefined' ? '' : navigator.userAgent,
    maxTouchPoints: typeof navigator === 'undefined' ? 0 : navigator.maxTouchPoints ?? 0,
    standalone:
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(display-mode: standalone)').matches === true ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true),
  }),
});

export function detectPlatform(userAgent: string, maxTouchPoints = 0): Platform {
  if (/Android/i.test(userAgent)) return 'android';
  if (/iPhone|iPad|iPod/i.test(userAgent)) return 'ios';
  // iPad novo se apresenta como Mac, mas tem tela de toque.
  if (/Macintosh/i.test(userAgent) && maxTouchPoints > 1) return 'ios';
  return 'desktop';
}

export function detectBrowser(userAgent: string): Browser {
  if (/SamsungBrowser/i.test(userAgent)) return 'samsung';
  if (/Edg(e|A|iOS)?\//i.test(userAgent)) return 'edge';
  if (/Firefox|FxiOS/i.test(userAgent)) return 'firefox';
  if (/OPR\//i.test(userAgent)) return 'other';
  if (/Chrome|CriOS|Chromium/i.test(userAgent)) return 'chrome';
  if (/Safari/i.test(userAgent)) return 'safari';
  return 'other';
}
