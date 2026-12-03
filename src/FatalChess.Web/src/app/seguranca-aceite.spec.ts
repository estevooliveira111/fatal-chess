import { Router } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from './app.routes';
import { ApiService } from './core/api.service';
import { HUB_CONNECTION_FACTORY } from './core/game-hub';
import { SessionStore } from './core/session-store';
import { fakeState } from './core/testing';
import { BOARD_SCENE_FACTORY, WEBGL_AVAILABLE } from './board3d/board-scene';

/**
 * Critério de aceite do plano de segurança no navegador: o adversário entra pelo convite secreto,
 * a URL final não tem o código, e qualquer partida sem o token desta aba "não existe".
 */
describe('Segurança — fluxo completo no navegador', () => {
  const tokens: string[] = [];

  async function setup() {
    sessionStorage.clear();
    localStorage.clear();
    tokens.length = 0;
    const api = {
      joinInvite: vi.fn().mockResolvedValue({
        gameId: 'g1',
        token: 'token-do-bruno',
        role: 'black',
        state: fakeState({ mode: 'online' }),
      }),
      getGame: vi.fn().mockResolvedValue(fakeState({ mode: 'online' })),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        { provide: ApiService, useValue: api },
        {
          provide: HUB_CONNECTION_FACTORY,
          useValue: (_mode: string, token: () => string) => {
            tokens.push(token());
            return {
              on: () => {},
              onreconnecting: () => {},
              onreconnected: () => {},
              onclose: () => {},
              start: () => Promise.reject(new Error('sem hub nos testes')),
              stop: () => Promise.resolve(),
              invoke: () => Promise.reject(new Error('sem hub')),
            };
          },
        },
        { provide: WEBGL_AVAILABLE, useValue: false },
        { provide: BOARD_SCENE_FACTORY, useValue: () => Promise.reject(new Error('sem 3D')) },
      ],
    });
    const harness = await RouterTestingHarness.create();
    return { api, harness, router: TestBed.inject(Router) };
  }

  it('convite → partida: só com o token, sem o código na URL, e outra partida sem token não aparece', async () => {
    const { api, harness, router } = await setup();

    // 1. Abre o link do convite e entra com apelido.
    await harness.navigateByUrl('/convite/codigo-secreto');
    const el = () => harness.routeNativeElement as HTMLElement;
    const input = el().querySelector('[data-test="join"] input') as HTMLInputElement;
    input.value = 'Bruno';
    input.dispatchEvent(new Event('input'));
    el().querySelector('[data-test="join"]')!.dispatchEvent(new Event('submit'));
    await harness.fixture.whenStable();
    await harness.fixture.whenStable();

    // 2. Está na partida, sem o código na URL; o token ficou só nesta aba.
    expect(router.url).toBe('/game/g1');
    expect(router.url).not.toContain('codigo-secreto');
    expect(TestBed.inject(SessionStore).getSeat('g1')?.token).toBe('token-do-bruno');
    expect(localStorage.length === 0 || !JSON.stringify(localStorage).includes('token-do-bruno')).toBe(true);

    // 3. O estado e o tempo real usam o token (cabeçalho / conexão), nunca o código.
    expect(api.getGame).toHaveBeenCalledWith('g1', 'token-do-bruno');
    expect(tokens).toContain('token-do-bruno');
    expect(el().textContent).not.toContain('Partida não encontrada');

    // 4. Uma partida de outra pessoa (sem token nesta aba) "não existe", e nem é consultada.
    api.getGame.mockClear();
    await harness.navigateByUrl('/game/outra');
    await harness.fixture.whenStable();
    expect(el().textContent).toContain('Partida não encontrada');
    expect(api.getGame).not.toHaveBeenCalled();
  });

  it('convite já usado não abre partida nenhuma', async () => {
    const { api, harness, router } = await setup();
    const { HttpErrorResponse } = await import('@angular/common/http');
    api.joinInvite.mockRejectedValue(
      new HttpErrorResponse({ status: 404, error: { error: 'invalidInvite', message: 'Convite inválido ou já usado.' } }),
    );

    await harness.navigateByUrl('/convite/usado');
    const el = harness.routeNativeElement as HTMLElement;
    el.querySelector('[data-test="join"]')!.dispatchEvent(new Event('submit'));
    await harness.fixture.whenStable();

    expect(el.textContent).toContain('Convite inválido ou já usado.');
    expect(router.url).toBe('/convite/usado');
    expect(api.getGame).not.toHaveBeenCalled();
  });
});
