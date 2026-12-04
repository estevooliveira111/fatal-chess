import { TestBed } from '@angular/core/testing';
import { CombatAudio } from '../audio/combat-audio';
import { DuelPlan, planDuel } from '../combat/duel';
import { Piece } from '../core/models';
import { BOARD_SCENE_FACTORY, BoardScene, SceneHighlights } from './board-scene';
import { Board3d } from './board3d';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

class FakeScene implements BoardScene {
  positions: { pieces: readonly (Piece | null)[]; move: { from: string; to: string } | null; duel: DuelPlan | null }[] = [];
  skips = 0;
  highlights: SceneHighlights | null = null;
  orientation: string | null = null;
  disposed = false;
  click: (square: string) => void = () => undefined;

  setPosition(pieces: readonly (Piece | null)[], move: { from: string; to: string } | null, duel?: DuelPlan | null): void {
    this.positions.push({ pieces, move, duel: duel ?? null });
  }
  finishers: { plan: DuelPlan; delayMs: number }[] = [];
  skipAnimations(): void {
    this.skips++;
  }
  speed: string | null = null;
  setAnimationSpeed(speed: string): void {
    this.speed = speed;
  }
  playFinisher(plan: DuelPlan, delayMs: number): void {
    this.finishers.push({ plan, delayMs });
  }
  setHighlights(highlights: SceneHighlights): void {
    this.highlights = highlights;
  }
  setOrientation(orientation: 'white' | 'black'): void {
    this.orientation = orientation;
  }
  onSquareClick(handler: (square: string) => void): void {
    this.click = handler;
  }
  dispose(): void {
    this.disposed = true;
  }
}

async function render(options: { fen?: string; legalMoves?: string[]; orientation?: 'white' | 'black' } = {}) {
  const scene = new FakeScene();
  await TestBed.configureTestingModule({
    imports: [Board3d],
    providers: [{ provide: BOARD_SCENE_FACTORY, useValue: () => Promise.resolve(scene) }],
  }).compileComponents();
  const fixture = TestBed.createComponent(Board3d);
  fixture.componentRef.setInput('fen', options.fen ?? START);
  fixture.componentRef.setInput('legalMoves', options.legalMoves ?? ['e2e4', 'e2e3', 'g1f3']);
  fixture.componentRef.setInput('orientation', options.orientation ?? 'white');
  const moves: string[] = [];
  fixture.componentInstance.move.subscribe((m) => moves.push(m));
  await fixture.whenStable();
  await new Promise((r) => setTimeout(r));
  await fixture.whenStable();
  return { fixture, scene, moves, el: fixture.nativeElement as HTMLElement };
}

describe('Board3d', () => {
  it('desenha a posição e a orientação na cena', async () => {
    const { scene, el } = await render({ orientation: 'black' });

    expect(scene.positions.length).toBe(1);
    expect(scene.positions[0].pieces.filter(Boolean).length).toBe(32);
    expect(scene.positions[0].move).toBeNull();
    expect(scene.orientation).toBe('black');
    expect(el.querySelector('[data-test="loading-3d"]')).toBeNull();
  });

  it('clique na peça mostra os destinos; clique no destino joga', async () => {
    const { fixture, scene, moves } = await render();

    scene.click('e2');
    await fixture.whenStable();
    expect(scene.highlights?.selected).toBe('e2');
    expect([...scene.highlights!.targets].sort()).toEqual(['e3', 'e4']);

    scene.click('e4');
    await fixture.whenStable();
    expect(moves).toEqual(['e2e4']);
  });

  it('peça sem lance não é selecionada; clicar de novo desmarca', async () => {
    const { fixture, scene } = await render();

    scene.click('a8');
    await fixture.whenStable();
    expect(scene.highlights?.selected).toBeNull();

    scene.click('g1');
    scene.click('g1');
    await fixture.whenStable();
    expect(scene.highlights?.selected).toBeNull();
  });

  it('não interativo ignora cliques', async () => {
    const { fixture, scene, moves } = await render();
    fixture.componentRef.setInput('interactive', false);
    await fixture.whenStable();

    scene.click('e2');
    scene.click('e4');

    expect(moves).toEqual([]);
  });

  it('promoção abre a escolha da peça', async () => {
    const { fixture, scene, moves, el } = await render({
      fen: '4k3/P7/8/8/8/8/8/4K3 w - - 0 1',
      legalMoves: ['a7a8q', 'a7a8r', 'a7a8b', 'a7a8n'],
    });

    scene.click('a7');
    scene.click('a8');
    await fixture.whenStable();
    (el.querySelector('[data-promotion="n"]') as HTMLButtonElement).click();

    expect(moves).toEqual(['a7a8n']);
  });

  it('posição nova anima o último lance', async () => {
    const { fixture, scene } = await render();

    fixture.componentRef.setInput('lastMove', { from: 'e2', to: 'e4' });
    fixture.componentRef.setInput('fen', 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1');
    await fixture.whenStable();

    expect(scene.positions.at(-1)!.move).toEqual({ from: 'e2', to: 'e4' });
  });

  it('lance sem captura só anda (sem duelo)', async () => {
    const { fixture, scene } = await render();

    fixture.componentRef.setInput('lastMove', { from: 'e2', to: 'e4', piece: 'pawn', captured: null });
    fixture.componentRef.setInput('fen', 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1');
    await fixture.whenStable();

    expect(scene.positions.at(-1)!.duel).toBeNull();
  });

  it('captura vira duelo com o atacante e o alvo certos', async () => {
    const { fixture, scene } = await render({ fen: '4k3/8/8/3r4/8/8/8/3QK3 w - - 0 1' });

    fixture.componentRef.setInput('lastMove', { from: 'd1', to: 'd5', piece: 'queen', captured: 'rook' });
    fixture.componentRef.setInput('fen', '4k3/8/8/3Q4/8/8/8/4K3 b - - 0 1');
    await fixture.whenStable();

    const last = scene.positions.at(-1)!;
    expect(last.move).toEqual(expect.objectContaining({ from: 'd1', to: 'd5' }));
    expect(last.duel).toEqual(expect.objectContaining({ attacker: 'queen', victim: 'rook', style: 'combo', victimSquare: 'd5' }));
  });

  it('en passant: o duelo mira o peão ao lado', async () => {
    const { fixture, scene } = await render({ fen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1' });

    fixture.componentRef.setInput('lastMove', { from: 'e5', to: 'd6', piece: 'pawn', captured: 'pawn' });
    fixture.componentRef.setInput('fen', '4k3/8/3P4/8/8/8/8/4K3 b - - 0 1');
    await fixture.whenStable();

    expect(scene.positions.at(-1)!.duel).toEqual(expect.objectContaining({ victimSquare: 'd5' }));
  });

  it('xeque-mate: depois do lance, a peça que deu o mate executa o rei', async () => {
    const { fixture, scene } = await render({ fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1' });

    fixture.componentRef.setInput('lastMove', { from: 'a1', to: 'a8', piece: 'rook', captured: null });
    fixture.componentRef.setInput('checkSquare', 'g8');
    fixture.componentRef.setInput('checkmate', true);
    fixture.componentRef.setInput('fen', 'R5k1/5ppp/8/8/8/8/8/6K1 b - - 1 1');
    await fixture.whenStable();

    expect(scene.finishers.length).toBe(1);
    const { plan, delayMs } = scene.finishers[0];
    expect(plan).toEqual(expect.objectContaining({ finisher: true, attacker: 'rook', victim: 'king', from: 'a8', to: 'a8', victimSquare: 'g8' }));
    // Espera a torre terminar de andar até a8 antes de executar.
    expect(delayMs).toBeGreaterThan(0);
  });

  it('mate com captura: a execução espera o duelo acabar', async () => {
    const { fixture, scene } = await render({ fen: 'r5k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1' });

    fixture.componentRef.setInput('lastMove', { from: 'a1', to: 'a8', piece: 'rook', captured: 'rook' });
    fixture.componentRef.setInput('checkSquare', 'g8');
    fixture.componentRef.setInput('checkmate', true);
    fixture.componentRef.setInput('fen', 'R5k1/5ppp/8/8/8/8/8/6K1 b - - 0 1');
    await fixture.whenStable();

    const duel = scene.positions.at(-1)!.duel!;
    expect(duel.victim).toBe('rook');
    expect(scene.finishers[0].delayMs).toBe(duel.totalMs);
  });

  it('carregar uma partida já terminada em mate não reencena a execução', async () => {
    const { fixture, scene } = await render({ fen: 'R5k1/5ppp/8/8/8/8/8/6K1 b - - 1 1' });
    fixture.componentRef.setInput('lastMove', { from: 'a1', to: 'a8', piece: 'rook', captured: null });
    fixture.componentRef.setInput('checkSquare', 'g8');
    fixture.componentRef.setInput('checkmate', true);
    await fixture.whenStable();
    expect(scene.finishers.length).toBe(0);
  });

  it('sem sangue, o duelo e a execução vêm limpos', async () => {
    const { fixture, scene } = await render({ fen: '4k3/8/8/3r4/8/8/8/3QK3 w - - 0 1' });
    fixture.componentRef.setInput('blood', false);
    fixture.componentRef.setInput('lastMove', { from: 'd1', to: 'd5', piece: 'queen', captured: 'rook' });
    fixture.componentRef.setInput('fen', '4k3/8/8/3Q4/8/8/8/4K3 b - - 0 1');
    await fixture.whenStable();

    expect(scene.positions.at(-1)!.duel).toEqual(expect.objectContaining({ blood: false, death: 'knockout' }));
  });

  it('fila: o duelo fica em cena e o botão Pular termina na hora', async () => {
    const { fixture, scene, el } = await render({ fen: '4k3/8/8/3r4/8/8/8/3QK3 w - - 0 1' });

    fixture.componentRef.setInput('lastMove', { from: 'd1', to: 'd5', piece: 'queen', captured: 'rook' });
    fixture.componentRef.setInput('fen', '4k3/8/8/3Q4/8/8/8/4K3 b - - 0 1');
    await fixture.whenStable();
    fixture.detectChanges();

    const skip = el.querySelector('[data-test="skip-animation"]') as HTMLButtonElement;
    expect(skip).not.toBeNull();
    expect(el.querySelector('[data-test="stage-label"]')!.textContent).toContain('Dama ataca Torre');

    skip.click();
    fixture.detectChanges();
    expect(scene.skips).toBeGreaterThan(0);
    expect(el.querySelector('[data-test="skip-animation"]')).toBeNull();
  });

  it('jogar durante a cena pula a cena e o lance vale normalmente', async () => {
    const { fixture, scene, moves } = await render({ fen: '4k3/8/8/3r4/8/8/8/3QK3 w - - 0 1', legalMoves: ['d5d8', 'd5d7'] });
    fixture.componentRef.setInput('lastMove', { from: 'd1', to: 'd5', piece: 'queen', captured: 'rook' });
    fixture.componentRef.setInput('fen', '4k3/8/8/3Q4/8/8/8/4K3 w - - 0 1');
    await fixture.whenStable();
    const skipsBefore = scene.skips;

    scene.click('d5');
    scene.click('d7');

    expect(scene.skips).toBe(skipsBefore + 1);
    expect(moves).toEqual(['d5d7']);
  });

  it('a velocidade escolhida chega à cena (caminhadas mais curtas) e ao plano do duelo', async () => {
    const { fixture, scene } = await render({ fen: '4k3/8/8/3r4/8/8/8/3QK3 w - - 0 1' });
    fixture.componentRef.setInput('animationSpeed', 'fast');
    fixture.componentRef.setInput('lastMove', { from: 'd1', to: 'd5', piece: 'queen', captured: 'rook' });
    fixture.componentRef.setInput('fen', '4k3/8/8/3Q4/8/8/8/4K3 b - - 0 1');
    await fixture.whenStable();

    expect(scene.speed).toBe('fast');
    const fast = scene.positions.at(-1)!.duel!;
    expect(fast.totalMs).toBeLessThan(planDuel({ from: 'd1', to: 'd5', piece: 'queen', captured: 'rook' })!.totalMs);
  });

  it('com as animações desligadas não há cena nem botão de pular', async () => {
    const { fixture, scene, el } = await render({ fen: '4k3/8/8/3r4/8/8/8/3QK3 w - - 0 1' });
    fixture.componentRef.setInput('animationSpeed', 'off');
    fixture.componentRef.setInput('lastMove', { from: 'd1', to: 'd5', piece: 'queen', captured: 'rook' });
    fixture.componentRef.setInput('fen', '4k3/8/8/3Q4/8/8/8/4K3 b - - 0 1');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(scene.positions.at(-1)).toEqual(expect.objectContaining({ move: null, duel: null }));
    expect(el.querySelector('[data-test="skip-animation"]')).toBeNull();
  });

  it('som: o duelo e a execução tocam junto com a cena; pular corta o som', async () => {
    const { fixture, el } = await render({ fen: 'r5k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1' });
    const audio = TestBed.inject(CombatAudio);
    const play = vi.spyOn(audio, 'playDuel').mockImplementation(() => undefined);
    const stop = vi.spyOn(audio, 'stop').mockImplementation(() => undefined);

    fixture.componentRef.setInput('lastMove', { from: 'a1', to: 'a8', piece: 'rook', captured: 'rook' });
    fixture.componentRef.setInput('checkSquare', 'g8');
    fixture.componentRef.setInput('checkmate', true);
    fixture.componentRef.setInput('fen', 'R5k1/5ppp/8/8/8/8/8/6K1 b - - 0 1');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(play).toHaveBeenCalledTimes(2);
    expect(play.mock.calls[0][0]).toEqual(expect.objectContaining({ attacker: 'rook', victim: 'rook' }));
    expect(play.mock.calls[1][0]).toEqual(expect.objectContaining({ finisher: true }));
    expect(play.mock.calls[1][1]).toBe(play.mock.calls[0][0].totalMs);

    const stopsBefore = stop.mock.calls.length;
    (el.querySelector('[data-test="skip-animation"]') as HTMLButtonElement).click();
    expect(stop.mock.calls.length).toBe(stopsBefore + 1);
  });

  it('libera a cena ao sair', async () => {
    const { fixture, scene } = await render();
    fixture.destroy();
    expect(scene.disposed).toBe(true);
  });

  it('se o 3D falhar, avisa para usar o 2D', async () => {
    await TestBed.configureTestingModule({
      imports: [Board3d],
      providers: [{ provide: BOARD_SCENE_FACTORY, useValue: () => Promise.reject(new Error('sem WebGL')) }],
    }).compileComponents();
    const fixture = TestBed.createComponent(Board3d);
    fixture.componentRef.setInput('fen', START);
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();

    expect((fixture.nativeElement as HTMLElement).querySelector('[data-test="failed-3d"]')).not.toBeNull();
  });
});
