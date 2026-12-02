import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Board } from './board';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const START_MOVES = ['a2a3', 'a2a4', 'b1a3', 'b1c3', 'e2e3', 'e2e4', 'g1f3', 'g1h3'];
const SIZE = 800; // px simulados do tabuleiro (100 px por casa)

describe('Board', () => {
  let fixture: ComponentFixture<Board>;
  let el: HTMLElement;
  let emitted: string[];

  async function setup(inputs: Record<string, unknown>) {
    fixture = TestBed.createComponent(Board);
    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
    emitted = [];
    fixture.componentInstance.move.subscribe((m) => emitted.push(m));
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
    const svg = el.querySelector('svg')!;
    svg.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: SIZE, height: SIZE, right: SIZE, bottom: SIZE, x: 0, y: 0, toJSON() {} }) as DOMRect;
  }

  /** Centro da casa em pixels, para tabuleiro com brancas embaixo. */
  function center(square: string, flipped = false) {
    const file = square.charCodeAt(0) - 97;
    const rank = Number(square[1]) - 1;
    const col = flipped ? 7 - file : file;
    const row = flipped ? rank : 7 - rank;
    return { clientX: (col + 0.5) * 100, clientY: (row + 0.5) * 100 };
  }

  function rectOf(square: string) {
    return el.querySelector(`[data-square="${square}"] rect`) as SVGRectElement;
  }

  async function pointer(type: string, square: string, flipped = false) {
    const target = type === 'pointerdown' ? rectOf(square) : el.querySelector('svg')!;
    target.dispatchEvent(new MouseEvent(type, { bubbles: true, ...center(square, flipped) }));
    await fixture.whenStable();
  }

  async function click(square: string) {
    await pointer('pointerdown', square);
    await pointer('pointerup', square);
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [Board] }).compileComponents();
  });

  it('desenha 64 casas e 32 peças na posição inicial', async () => {
    await setup({ fen: START });
    expect(el.querySelectorAll('[data-square]').length).toBe(64);
    expect(el.querySelectorAll('.piece').length).toBe(32);
    expect(el.querySelector('[data-square="e1"] [data-piece]')?.getAttribute('data-piece')).toBe('white-king');
  });

  it('vira o tabuleiro para as pretas', async () => {
    await setup({ fen: START, orientation: 'black' });
    expect(rectOf('a1').getAttribute('x')).toBe('7');
    expect(rectOf('a1').getAttribute('y')).toBe('0');
    expect(rectOf('h8').getAttribute('x')).toBe('0');
  });

  it('brancas embaixo por padrão', async () => {
    await setup({ fen: START });
    expect(rectOf('a1').getAttribute('x')).toBe('0');
    expect(rectOf('a1').getAttribute('y')).toBe('7');
  });

  it('selecionar peça destaca os destinos legais', async () => {
    await setup({ fen: START, legalMoves: START_MOVES });
    await click('e2');
    expect(rectOf('e2').classList).toContain('selected');
    expect(el.querySelectorAll('.target').length).toBe(2);
  });

  it('clique-clique emite o lance', async () => {
    await setup({ fen: START, legalMoves: START_MOVES });
    await click('g1');
    await click('f3');
    expect(emitted).toEqual(['g1f3']);
  });

  it('clicar de novo na peça selecionada desmarca', async () => {
    await setup({ fen: START, legalMoves: START_MOVES });
    await click('e2');
    await click('e2');
    expect(el.querySelectorAll('.target').length).toBe(0);
  });

  it('peça sem lances não é selecionada', async () => {
    await setup({ fen: START, legalMoves: START_MOVES });
    await click('d1');
    expect(el.querySelector('rect.selected')).toBeNull();
  });

  it('arrastar e soltar emite o lance', async () => {
    await setup({ fen: START, legalMoves: START_MOVES });
    await pointer('pointerdown', 'e2');
    await pointer('pointermove', 'e3');
    expect(el.querySelector('.piece.dragging')).not.toBeNull();
    await pointer('pointerup', 'e4');
    expect(emitted).toEqual(['e2e4']);
  });

  it('arrastar com o tabuleiro virado usa as casas certas', async () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';
    await setup({ fen, orientation: 'black', legalMoves: ['e7e5', 'e7e6'] });
    await pointer('pointerdown', 'e7', true);
    await pointer('pointerup', 'e5', true);
    expect(emitted).toEqual(['e7e5']);
  });

  it('soltar em casa ilegal não emite', async () => {
    await setup({ fen: START, legalMoves: START_MOVES });
    await pointer('pointerdown', 'e2');
    await pointer('pointerup', 'e5');
    expect(emitted).toEqual([]);
  });

  it('promoção abre a escolha e emite a peça escolhida', async () => {
    await setup({ fen: '4k3/P7/8/8/8/8/8/4K3 w - - 0 1', legalMoves: ['a7a8q', 'a7a8r', 'a7a8b', 'a7a8n'] });
    await click('a7');
    await click('a8');
    expect(emitted).toEqual([]);
    const dialog = el.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();

    (el.querySelector('[data-promotion="n"]') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(emitted).toEqual(['a7a8n']);
    expect(el.querySelector('[role="dialog"]')).toBeNull();
  });

  it('cancelar a promoção não emite', async () => {
    await setup({ fen: '4k3/P7/8/8/8/8/8/4K3 w - - 0 1', legalMoves: ['a7a8q', 'a7a8r', 'a7a8b', 'a7a8n'] });
    await click('a7');
    await click('a8');
    (el.querySelector('.promotion .cancel') as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(emitted).toEqual([]);
    expect(el.querySelector('[role="dialog"]')).toBeNull();
  });

  it('destaca último lance e xeque', async () => {
    await setup({ fen: START, lastMove: { from: 'e2', to: 'e4' }, checkSquare: 'e1' });
    expect(rectOf('e2').classList).toContain('last-move');
    expect(rectOf('e4').classList).toContain('last-move');
    expect(rectOf('e1').classList).toContain('check');
  });

  it('não interativo ignora cliques', async () => {
    await setup({ fen: START, legalMoves: START_MOVES, interactive: false });
    await click('e2');
    expect(el.querySelector('rect.selected')).toBeNull();
  });

  it('posição nova limpa a seleção', async () => {
    await setup({ fen: START, legalMoves: START_MOVES });
    await click('e2');
    fixture.componentRef.setInput('fen', 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1');
    await fixture.whenStable();
    expect(el.querySelector('rect.selected')).toBeNull();
  });
});
