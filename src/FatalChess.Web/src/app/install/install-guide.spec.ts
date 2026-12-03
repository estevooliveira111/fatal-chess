import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Component } from '@angular/core';
import { InstallGuide } from './install-guide';
import { ASK_AGAIN_MS, INSTALL_DISMISSED_KEY, InstallService } from './install-service';
import { DEVICE_INFO } from './platform';
import { UA } from './user-agents.testing';

@Component({ template: '' })
class Empty {}

/** Simula o evento do Chrome que permite instalar pelo botão. */
function installPromptEvent(outcome: 'accepted' | 'dismissed') {
  const event = new Event('beforeinstallprompt', { cancelable: true }) as Event & {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: string }>;
  };
  event.prompt = vi.fn().mockResolvedValue(undefined);
  event.userChoice = Promise.resolve({ outcome });
  return event;
}

describe('InstallGuide', () => {
  async function render(userAgent: string, { standalone = false, url = '/' } = {}) {
    TestBed.configureTestingModule({
      imports: [InstallGuide],
      providers: [
        provideRouter([
          { path: '', component: Empty },
          { path: 'game/:id', component: Empty },
        ]),
        { provide: DEVICE_INFO, useValue: { userAgent, maxTouchPoints: 0, standalone } },
      ],
    });
    const fixture = TestBed.createComponent(InstallGuide);
    await TestBed.inject(Router).navigateByUrl(url);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, service: TestBed.inject(InstallService) };
  }

  beforeEach(() => localStorage.clear());

  it('no Android abre sozinho com o tutorial do Android', async () => {
    const { el } = await render(UA.androidChrome);
    const guide = el.querySelector('[data-test="install-guide"]');
    expect(guide?.getAttribute('data-platform')).toBe('android');
    expect(guide?.textContent).toContain('Instale o Fatal Chess no seu Android');
    expect(el.querySelector('[data-test="steps-android"]')?.textContent).toContain('Instalar app');
  });

  it('no Samsung Internet mostra o caminho do menu da Samsung', async () => {
    const { el } = await render(UA.androidSamsung);
    expect(el.querySelector('[data-test="steps-android"]')?.textContent).toContain('Adicionar página a');
  });

  it('no PC mostra o tutorial do PC, como cartão no canto', async () => {
    const { el } = await render(UA.windowsChrome);
    const guide = el.querySelector('[data-test="install-guide"]');
    expect(guide?.classList).toContain('desktop');
    expect(guide?.textContent).toContain('no seu PC');
    expect(el.querySelector('[data-test="steps-desktop"]')?.textContent).toContain('Instalar página como app');
  });

  it('no Edge mostra o caminho do Edge', async () => {
    const { el } = await render(UA.windowsEdge);
    expect(el.querySelector('[data-test="steps-desktop"]')?.textContent).toContain('Aplicativos');
  });

  it('no iPhone mostra Compartilhar → Adicionar à Tela de Início', async () => {
    const { el } = await render(UA.iphone);
    expect(el.querySelector('[data-test="steps-ios"]')?.textContent).toContain('Adicionar à Tela de Início');
  });

  it('aparelho reconhecido: mostra só o tutorial dele, sem abas', async () => {
    const { el } = await render(UA.androidChrome);
    expect(el.querySelector('[data-test="device-tabs"]')).toBeNull();
    expect(el.querySelector('[data-test="steps-desktop"]')).toBeNull();
    expect(el.querySelector('[data-test="steps-ios"]')).toBeNull();
  });

  it('aparelho não reconhecido: pede para escolher e mostra o tutorial escolhido', async () => {
    const { el, fixture } = await render('qualquer coisa');
    const guide = el.querySelector('[data-test="install-guide"]');
    expect(guide?.textContent).toContain('Instale o Fatal Chess');
    expect(el.querySelector('[data-test="choose-device"]')).not.toBeNull();
    expect(el.querySelector('.steps')).toBeNull();

    (el.querySelector('[data-test="tab-desktop"]') as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(el.querySelector('[data-test="steps-desktop"]')).not.toBeNull();

    (el.querySelector('[data-test="tab-android"]') as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(el.querySelector('[data-test="steps-android"]')).not.toBeNull();
    expect(el.querySelector('[data-test="steps-desktop"]')).toBeNull();
  });

  it('já instalado (aberto como app): não convida', async () => {
    const { el } = await render(UA.androidChrome, { standalone: true });
    expect(el.querySelector('[data-test="install-guide"]')).toBeNull();
  });

  it('no meio de uma partida não abre sozinho', async () => {
    const { el } = await render(UA.androidChrome, { url: '/game/abc' });
    expect(el.querySelector('[data-test="install-guide"]')).toBeNull();
  });

  it('"Agora não" fecha e só pergunta de novo depois de uma semana', async () => {
    const { el, fixture, service } = await render(UA.androidChrome);
    (el.querySelector('[data-test="install-later"]') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(el.querySelector('[data-test="install-guide"]')).toBeNull();
    const dismissedAt = Number(localStorage.getItem(INSTALL_DISMISSED_KEY));
    expect(service.shouldAsk(dismissedAt + 1000)).toBe(false);
    expect(service.shouldAsk(dismissedAt + ASK_AGAIN_MS + 1)).toBe(true);
  });

  it('com o convite nativo do navegador, "Instalar agora" abre a instalação', async () => {
    const { el, fixture, service } = await render(UA.androidChrome);
    const event = installPromptEvent('accepted');
    window.dispatchEvent(event);
    await fixture.whenStable();

    expect(event.defaultPrevented).toBe(true);
    (el.querySelector('[data-test="install-now"]') as HTMLButtonElement).click();
    await vi.waitFor(() => expect(service.installed()).toBe(true));
    await fixture.whenStable();

    expect(event.prompt).toHaveBeenCalled();
    expect(el.querySelector('[data-test="install-guide"]')).toBeNull();
  });

  it('sem convite nativo não mostra o botão "Instalar agora" (só o tutorial)', async () => {
    const { el } = await render(UA.iphone);
    expect(el.querySelector('[data-test="install-now"]')).toBeNull();
  });

  it('quando o app é instalado, o convite some', async () => {
    const { el, fixture } = await render(UA.windowsChrome);
    window.dispatchEvent(new Event('appinstalled'));
    await fixture.whenStable();
    expect(el.querySelector('[data-test="install-guide"]')).toBeNull();
  });
});
