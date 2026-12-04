import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { HUB_CONNECTION_FACTORY } from '../../core/game-hub';
import { fakeState } from '../../core/testing';
import { SessionStore } from '../../core/session-store';
import { GamePage } from './game-page';
import { GameMusic } from '../../audio/game-music';
import { CombatAudio } from '../../audio/combat-audio';
import { BOARD_SCENE_FACTORY, WEBGL_AVAILABLE } from '../../board3d/board-scene';

function fakeHubConnection() {
  return {
    on: () => {},
    onreconnecting: () => {},
    onreconnected: () => {},
    onclose: () => {},
    start: () => Promise.reject(new Error('sem hub nos testes')),
    stop: () => Promise.resolve(),
    invoke: () => Promise.reject(new Error('sem hub')),
  };
}

describe('GamePage', () => {
  let music: { start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; playJingle: ReturnType<typeof vi.fn> };

  async function render(role: 'both' | 'black' | 'white' | null, state = fakeState(), webgl = false) {
    localStorage.clear();
    return renderSemLimpar(role, state, webgl);
  }

  async function renderSemLimpar(role: 'both' | 'black' | 'white' | null, state = fakeState(), webgl = false) {
    sessionStorage.clear();
    const api = {
      getGame: vi.fn().mockResolvedValue(state),
      move: vi.fn().mockResolvedValue(fakeState({ sideToMove: 'black', sanMoves: ['e4'] })),
      resign: vi.fn().mockResolvedValue(fakeState({ status: 'resignation', result: 'blackWins' })),
      offerDraw: vi.fn(),
    };
    music = { start: vi.fn(), stop: vi.fn(), playJingle: vi.fn() };
    await TestBed.configureTestingModule({
      imports: [GamePage],
      providers: [
        provideRouter([]),
        { provide: GameMusic, useValue: music },
        { provide: ApiService, useValue: api },
        // Hub falso que nunca conecta: a página usa a API REST.
        { provide: HUB_CONNECTION_FACTORY, useValue: () => fakeHubConnection() },
        { provide: WEBGL_AVAILABLE, useValue: webgl },
        // Cena 3D falsa (jsdom não tem WebGL).
        {
          provide: BOARD_SCENE_FACTORY,
          useValue: () =>
            Promise.resolve({
              setPosition: () => undefined,
              skipAnimations: () => undefined,
              playFinisher: () => undefined,
              setAnimationSpeed: () => undefined,
              setHighlights: () => undefined,
              setOrientation: () => undefined,
              onSquareClick: () => undefined,
              dispose: () => undefined,
            }),
        },
      ],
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

  it('criador de partida online vê o link de convite secreto (sem o id da partida)', async () => {
    const { el } = await render('white', fakeState({ mode: 'online', waitingForOpponent: true, inviteCode: 'segredo123' }));
    const invite = el.querySelector('[data-test="invite"] input') as HTMLInputElement;
    expect(invite.value).toBe(`${location.origin}/convite/segredo123`);
    expect(invite.value).not.toContain('g1');
  });

  it('depois que o adversário entra o convite some', async () => {
    const { el } = await render('white', fakeState({ mode: 'online', waitingForOpponent: false, inviteCode: null }));
    expect(el.querySelector('[data-test="invite"]')).toBeNull();
  });

  it('sem token da partida mostra "Partida não encontrada" e nada do jogo', async () => {
    const { el, api } = await render(null, fakeState({ mode: 'online', waitingForOpponent: true }));
    expect(el.textContent).toContain('Partida não encontrada');
    expect(el.querySelector('fc-board')).toBeNull();
    expect(el.querySelector('fc-board-3d')).toBeNull();
    expect(el.querySelector('[data-test="join"]')).toBeNull();
    expect(api.getGame).not.toHaveBeenCalled();
  });

  it('não existe mais aviso de espectador', async () => {
    const { el } = await render('white', fakeState({ mode: 'online' }));
    expect(el.textContent).not.toContain('assistindo');
  });

  it('partida local com giro automático mostra o lado de quem joga', async () => {
    localStorage.setItem('fatal-chess:prefs', JSON.stringify({ autoFlipLocal: true }));
    const { el } = await renderSemLimpar('both', fakeState({ sideToMove: 'black' }));
    expect(el.querySelector('.player.bottom')?.getAttribute('data-color')).toBe('black');
    localStorage.clear();
  });

  it('partida terminada mostra o botão Baixar PGN', async () => {
    const { el } = await render('both', fakeState({ status: 'checkmate', result: 'whiteWins' }));
    const button = el.querySelector('[data-test="download-pgn"]') as HTMLButtonElement;
    expect(button.tagName).toBe('BUTTON');
    // Sem link público: o PGN só sai com o token do jogador.
    expect(el.querySelector('a[href*="/pgn"]')).toBeNull();
  });

  it('partida em andamento não mostra Baixar PGN', async () => {
    const { el } = await render('both');
    expect(el.querySelector('[data-test="download-pgn"]')).toBeNull();
  });

  it('partida com relógio mostra os dois tempos', async () => {
    const { el } = await render('both', fakeState({ clock: { whiteMs: 300_000, blackMs: 180_000, running: null, incrementMs: 0 } }));
    expect(el.querySelector('.player.bottom fc-clock')?.textContent?.trim()).toBe('5:00');
    expect(el.querySelector('.player.top fc-clock')?.textContent?.trim()).toBe('3:00');
  });

  it('partida sem relógio não mostra tempos', async () => {
    const { el } = await render('both');
    expect(el.querySelector('fc-clock')).toBeNull();
  });

  it('com WebGL o tabuleiro é 3D e dá para trocar para 2D (preferência salva)', async () => {
    const { fixture, el } = await render('both', fakeState(), true);
    expect(el.querySelector('fc-board-3d')).not.toBeNull();
    expect(el.querySelector('fc-board')).toBeNull();

    const toggle = el.querySelector('[data-test="toggle-view"]') as HTMLButtonElement;
    expect(toggle.textContent?.trim()).toBe('Visão 2D');
    toggle.click();
    await fixture.whenStable();

    expect(el.querySelector('fc-board')).not.toBeNull();
    expect(el.querySelector('fc-board-3d')).toBeNull();
    expect(JSON.parse(localStorage.getItem('fatal-chess:prefs')!).boardView).toBe('2d');
  });

  it('no 3D o painel tem as configurações de efeitos; escolher salva no navegador', async () => {
    const { fixture, el } = await render('both', fakeState(), true);
    expect(el.querySelector('[data-test="effects"] fc-combat-settings')).not.toBeNull();

    (el.querySelector('[data-test="animations-fast"]') as HTMLInputElement).click();
    await fixture.whenStable();

    expect(JSON.parse(localStorage.getItem('fatal-chess:prefs')!).animations).toBe('fast');
  });

  it('desligar o sangue chega ao tabuleiro 3D', async () => {
    const { fixture, el } = await render('both', fakeState(), true);
    (el.querySelector('[data-test="blood"]') as HTMLInputElement).click();
    await fixture.whenStable();

    const board = fixture.debugElement.query((d) => d.name === 'fc-board-3d').componentInstance as { blood(): boolean };
    expect(board.blood()).toBe(false);
  });

  it('música: toca durante a partida, tema de vitória ao vencer e para ao sair', async () => {
    const { fixture, el } = await render('both');
    expect(music.start).toHaveBeenCalledTimes(1);

    (el.querySelector('[data-test="resign"]') as HTMLButtonElement).click();
    await fixture.whenStable();
    await fixture.whenStable();

    expect(music.playJingle).toHaveBeenCalledWith('victory');
    fixture.destroy();
    expect(music.stop).toHaveBeenCalled();
  });

  it('volumes escolhidos chegam ao áudio', async () => {
    const { fixture, el } = await render('both', fakeState(), true);
    const setVolumes = vi.spyOn(TestBed.inject(CombatAudio), 'setVolumes');
    const slider = el.querySelector('[data-test="music-volume"]') as HTMLInputElement;
    slider.value = '10';
    slider.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    expect(setVolumes).toHaveBeenLastCalledWith(0.8, 0.1);
  });

  it('música: abrir uma partida já terminada não toca tema nem trilha', async () => {
    await render('white', fakeState({ status: 'checkmate', result: 'blackWins' }));
    expect(music.start).not.toHaveBeenCalled();
    expect(music.playJingle).not.toHaveBeenCalled();
  });

  it('no 2D não há duelos, então não mostra as configurações de efeitos', async () => {
    const { el } = await render('both');
    expect(el.querySelector('[data-test="effects"]')).toBeNull();
  });

  it('sem WebGL fica no 2D e não oferece o 3D', async () => {
    const { el } = await render('both', fakeState(), false);
    expect(el.querySelector('fc-board')).not.toBeNull();
    expect(el.querySelector('[data-test="toggle-view"]')).toBeNull();
  });


  it('partida online sem tempo real mostra o status e o botão Reconectar', async () => {
    const { el } = await render('white', fakeState({ mode: 'online' }));
    const connection = el.querySelector('[data-test="connection"]');
    expect(connection?.getAttribute('data-status')).toBe('disconnected');
    expect(el.querySelector('[data-test="reconnect"]')).not.toBeNull();
  });

  it('partida local não mostra status de conexão', async () => {
    const { el } = await render('both');
    expect(el.querySelector('[data-test="connection"]')).toBeNull();
  });

  it('3D ocupa a tela toda e o painel pode ser recolhido', async () => {
    const { el, fixture } = await render('both', fakeState(), true);
    expect(el.querySelector('.game.immersive')).not.toBeNull();
    expect(el.querySelector('fc-board-3d.fill')).not.toBeNull();

    (el.querySelector('[data-test="toggle-panel"]') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(el.querySelector('.panel.collapsed')).not.toBeNull();
    expect(el.querySelector('[data-test="status"]')).not.toBeNull();
  });

  it('2D continua no layout normal, sem botão de recolher', async () => {
    const { el } = await render('both');
    expect(el.querySelector('.game.immersive')).toBeNull();
    expect(el.querySelector('[data-test="toggle-panel"]')).toBeNull();
  });
});
