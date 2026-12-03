import { InjectionToken } from '@angular/core';
import Bowser from 'bowser';

/** 'unknown': não deu para saber o aparelho — o convite deixa a pessoa escolher. */
export type Platform = 'android' | 'ios' | 'desktop' | 'unknown';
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

/** Lê o user agent com o Bowser. Se ele não reconhecer nada, devolve null. */
function parse(userAgent: string): Bowser.Parser.ParsedResult | null {
  if (!userAgent.trim()) return null;
  try {
    return Bowser.parse(userAgent);
  } catch {
    return null;
  }
}

export function detectPlatform(userAgent: string, maxTouchPoints = 0): Platform {
  const result = parse(userAgent);
  const os = result?.os.name;
  if (os === 'Android') return 'android';
  if (os === 'iOS' || os === 'iPadOS') return 'ios';
  // iPad novo se apresenta como Mac, mas tem tela de toque.
  if (os === 'macOS' && maxTouchPoints > 1) return 'ios';
  if (os && ['Windows', 'macOS', 'Linux', 'Chrome OS'].includes(os) && result?.platform.type !== 'tv') return 'desktop';
  return 'unknown';
}

export function detectBrowser(userAgent: string): Browser {
  switch (parse(userAgent)?.browser.name) {
    case 'Samsung Internet for Android':
      return 'samsung';
    case 'Microsoft Edge':
      return 'edge';
    case 'Firefox':
      return 'firefox';
    case 'Chrome':
    case 'Chromium':
      return 'chrome';
    case 'Safari':
      return 'safari';
    default:
      return 'other';
  }
}
