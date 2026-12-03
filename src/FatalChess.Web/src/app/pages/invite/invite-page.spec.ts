import { HttpErrorResponse } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ApiService } from '../../core/api.service';
import { SessionStore } from '../../core/session-store';
import { fakeState } from '../../core/testing';
import { InvitePage } from './invite-page';

@Component({ template: 'partida' })
class FakeGame {}

describe('InvitePage', () => {
  async function render(joinInvite: ReturnType<typeof vi.fn>) {
    sessionStorage.clear();
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(
          [
            { path: 'convite/:codigo', component: InvitePage },
            { path: 'game/:id', component: FakeGame },
          ],
          withComponentInputBinding(),
        ),
        { provide: ApiService, useValue: { joinInvite } },
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/convite/codigo-secreto');
    return { harness, el: harness.routeNativeElement as HTMLElement, router: TestBed.inject(Router) };
  }

  async function submit(harness: RouterTestingHarness, el: HTMLElement, nickname: string) {
    const input = el.querySelector('[data-test="join"] input') as HTMLInputElement;
    input.value = nickname;
    input.dispatchEvent(new Event('input'));
    el.querySelector('[data-test="join"]')!.dispatchEvent(new Event('submit'));
    await harness.fixture.whenStable();
  }

  it('entra pelo convite, guarda o token e troca a URL para /game/:id sem o código', async () => {
    const joinInvite = vi.fn().mockResolvedValue({ gameId: 'g1', token: 'tok', role: 'black', state: fakeState() });
    const { harness, el, router } = await render(joinInvite);

    await submit(harness, el, 'Bruno');

    expect(joinInvite).toHaveBeenCalledWith('codigo-secreto', 'Bruno');
    expect(TestBed.inject(SessionStore).getSeat('g1')).toEqual({ token: 'tok', role: 'black' });
    expect(router.url).toBe('/game/g1');
    expect(router.url).not.toContain('codigo-secreto');
  });

  it('convite usado ou inválido mostra a mensagem do servidor', async () => {
    const joinInvite = vi.fn().mockRejectedValue(
      new HttpErrorResponse({ status: 404, error: { error: 'invalidInvite', message: 'Convite inválido ou já usado.' } }),
    );
    const { harness, el, router } = await render(joinInvite);

    await submit(harness, el, 'Carla');

    expect(el.querySelector('[data-test="invite-error"]')?.textContent).toContain('Convite inválido ou já usado.');
    expect(router.url).toBe('/convite/codigo-secreto');
  });
});
