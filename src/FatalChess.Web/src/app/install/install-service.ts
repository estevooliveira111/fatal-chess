import { DOCUMENT, inject, Injectable, signal } from '@angular/core';
import { Browser, detectBrowser, detectPlatform, DEVICE_INFO, Platform } from './platform';

/** Evento do Chrome/Edge que permite abrir o diálogo de instalação na hora certa. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const INSTALL_DISMISSED_KEY = 'fatal-chess:install-dismissed';
/** Depois de "Agora não", só pergunta de novo uma semana depois. */
export const ASK_AGAIN_MS = 7 * 24 * 60 * 60 * 1000;

/** Instalação do webapp: detecta o aparelho, guarda o convite nativo e lembra se a pessoa recusou. */
@Injectable({ providedIn: 'root' })
export class InstallService {
  private readonly device = inject(DEVICE_INFO);
  private readonly window = inject(DOCUMENT).defaultView;

  readonly platform: Platform = detectPlatform(this.device.userAgent, this.device.maxTouchPoints);
  readonly browser: Browser = detectBrowser(this.device.userAgent);
  readonly installed = signal(this.device.standalone);
  /** O navegador oferece o botão nativo "Instalar" (Chrome/Edge/Samsung no Android e no PC). */
  readonly canPrompt = signal(false);
  /** Tutorial aberto (pelo convite automático ou pelo botão "Instalar app" do rodapé). */
  readonly guideOpen = signal(false);

  private deferred: BeforeInstallPromptEvent | null = null;
  private started = false;

  start(): void {
    if (this.started || !this.window) return;
    this.started = true;
    this.window.addEventListener('beforeinstallprompt', (event) => {
      // Segura o convite do navegador: quem mostra é o nosso tutorial, com o botão "Instalar agora".
      event.preventDefault();
      this.deferred = event as BeforeInstallPromptEvent;
      this.canPrompt.set(true);
    });
    this.window.addEventListener('appinstalled', () => {
      this.installed.set(true);
      this.canPrompt.set(false);
      this.deferred = null;
    });
  }

  /** Abre o diálogo nativo de instalação. Retorna true se a pessoa aceitou. */
  async prompt(): Promise<boolean> {
    const event = this.deferred;
    if (!event) return false;
    this.deferred = null;
    this.canPrompt.set(false);
    await event.prompt();
    const { outcome } = await event.userChoice;
    if (outcome === 'accepted') this.installed.set(true);
    return outcome === 'accepted';
  }

  /** Deve abrir o convite sozinho? Só se não estiver instalado e não tiver recusado há pouco. */
  shouldAsk(now = Date.now()): boolean {
    if (this.installed()) return false;
    const dismissed = Number(read(INSTALL_DISMISSED_KEY) ?? 0);
    return !dismissed || now - dismissed > ASK_AGAIN_MS;
  }

  dismiss(now = Date.now()): void {
    write(INSTALL_DISMISSED_KEY, String(now));
    this.guideOpen.set(false);
  }

  openGuide(): void {
    this.guideOpen.set(true);
  }
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // modo privado: sem problema, só pergunta de novo
  }
}
