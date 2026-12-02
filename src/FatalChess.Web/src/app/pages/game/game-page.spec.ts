import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { fakeState } from '../../core/game-client.spec';
import { SessionStore } from '../../core/session-store';
import { GamePage } from './game-page';

describe('GamePage', () => {
  async function render(role: 'both' | 'black' | null, state = fakeState()) {
    sessionStorage.clear();
    const api = {
      getGame: vi.fn().mockResolvedValue(state),
      move: vi.fn().mockResolvedValue(fakeState({ sideToMove: 'black', sanMoves: ['e4'] })),
      resign: vi.fn().mockResolvedValue(fakeState({ status: 'resignation', result: 'blackWins' })),
      offerDraw: vi.fn(),
    };
    await TestBed.configureTestingModule({
      imports: [GamePage],
      providers: [provideRouter([]), { provide: ApiService, useValue: api }],
    }).compileComponents();
    if (role) TestBed.inject(SessionStore).saveSeat('g1', { token: 't', role });
    const fixture = TestBed.createComponent(GamePage);
    fixture.componentRef.setInput('id', 'g1');
    await fixture.whenStable();
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement, api };
  }

  it('mostra tabuleiro, situação e jogadores', async () => {
    const { el } = await render('both');
    expect(el.querySelector('fc-board')).not.toBeNull();
    expect(el.querySelector('[data-test="status"]')?.textContent).toContain('Vez das brancas');
    expect(el.querySelector('.player.bottom')?.textContent).toContain('Brancas');
    expect(el.querySelector('.player.top')?.textContent).toContain('Pretas');
  });

  it('jogador de pretas vê o tabuleiro virado', async () => {
    const { el } = await render('black');
    expect(el.querySelector('.player.bottom')?.getAttribute('data-color')).toBe('black');
    expect(el.querySelector('[data-square="a1"] rect')?.getAttribute('y')).toBe('0');
  });

  it('botão virar inverte o tabuleiro', async () => {
    const { el, fixture } = await render('both');
    (el.querySelector('[data-test="flip"]') as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(el.querySelector('.player.bottom')?.getAttribute('data-color')).toBe('black');
  });

  it('abandonar chama a API e mostra o resultado', async () => {
    const { el, fixture, api } = await render('both');
    (el.querySelector('[data-test="resign"]') as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(api.resign).toHaveBeenCalledWith('g1', 't');
    expect(el.querySelector('[data-test="status"]')?.textContent).toContain('Abandono — Pretas vencem');
    expect(el.querySelector('[data-test="resign"]')).toBeNull();
  });

  it('espectador não vê botões de jogador', async () => {
    const { el } = await render(null);
    expect(el.querySelector('[data-test="resign"]')).toBeNull();
    expect(el.querySelector('[data-test="flip"]')).not.toBeNull();
  });
});
