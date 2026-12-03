import { TestBed } from '@angular/core/testing';
import { Piece } from '../core/models';
import { BOARD_SCENE_FACTORY, BoardScene, SceneHighlights } from './board-scene';
import { Board3d } from './board3d';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

class FakeScene implements BoardScene {
  positions: { pieces: readonly (Piece | null)[]; move: { from: string; to: string } | null }[] = [];
  highlights: SceneHighlights | null = null;
  orientation: string | null = null;
  disposed = false;
  click: (square: string) => void = () => undefined;

  setPosition(pieces: readonly (Piece | null)[], move: { from: string; to: string } | null): void {
    this.positions.push({ pieces, move });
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
