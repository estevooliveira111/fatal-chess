import { TestBed } from '@angular/core/testing';
import { CombatAudio } from './audio/combat-audio';
import { BOARD_SCENE_FACTORY } from './board3d/board-scene';
import { Board3d } from './board3d/board3d';
import { FakeScene } from './board3d/testing';
import { ATTACK_STYLES } from './combat/duel';
import { parseFenBoard } from './core/chess';
import { PieceType } from './core/models';

/**
 * Critério de aceite da Etapa 2: toda captura dispara um duelo animado coerente com as peças
 * envolvidas, dá para pular a animação, e o jogo continua 100% sincronizado entre os dois
 * jogadores (a animação só encena; o estado vale na hora para os dois).
 */

const LETTER: Record<PieceType, string> = { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' };

/** FEN a partir de um mapa casa → peça (maiúscula = brancas). */
function fen(pieces: Record<string, string>, side: 'w' | 'b'): string {
  const rows: string[] = [];
  for (let rank = 8; rank >= 1; rank--) {
    let row = '';
    let empty = 0;
    for (let file = 0; file < 8; file++) {
      const piece = pieces[String.fromCharCode(97 + file) + rank];
      if (piece) {
        row += (empty || '') + piece;
        empty = 0;
      } else empty++;
    }
    rows.push(row + (empty || ''));
  }
  return `${rows.join('/')} ${side} - - 0 1`;
}

/** Uma captura legal de cada atacante branco partindo de d4. */
const TARGET: Record<PieceType, string> = { pawn: 'e5', knight: 'f5', bishop: 'g7', rook: 'd7', queen: 'g7', king: 'e5' };
const VICTIMS: PieceType[] = ['pawn', 'knight', 'bishop', 'rook', 'queen'];

async function players(count: number) {
  const scenes = Array.from({ length: count }, () => new FakeScene());
  const queue = [...scenes];
  TestBed.resetTestingModule();
  await TestBed.configureTestingModule({
    imports: [Board3d],
    providers: [{ provide: BOARD_SCENE_FACTORY, useValue: () => Promise.resolve(queue.shift()!) }],
  }).compileComponents();
  // Sem som nos testes (o motor real é testado à parte).
  const audio = TestBed.inject(CombatAudio);
  vi.spyOn(audio, 'playDuel').mockResolvedValue(undefined);
  vi.spyOn(audio, 'stop').mockImplementation(() => undefined);

  const boards = scenes.map(() => TestBed.createComponent(Board3d));
  return { scenes, boards };
}

async function show(boards: ReturnType<typeof TestBed.createComponent<Board3d>>[], inputs: Record<string, unknown>) {
  for (const board of boards) {
    for (const [name, value] of Object.entries(inputs)) board.componentRef.setInput(name, value);
  }
  for (const board of boards) {
    await board.whenStable();
    await new Promise((r) => setTimeout(r));
    await board.whenStable();
    board.detectChanges();
  }
}

describe('Etapa 2 — aceite: capturas viram duelos', () => {
  it('toda captura (6 atacantes × 5 alvos) dispara o duelo certo, com o estilo do atacante', async () => {
    let checked = 0;
    for (const attacker of Object.keys(TARGET) as PieceType[]) {
      for (const victim of VICTIMS) {
        const { scenes, boards } = await players(1);
        const to = TARGET[attacker];
        const kings: Record<string, string> = attacker === 'king' ? { a8: 'k' } : { h1: 'K', a8: 'k' };
        await show(boards, { fen: fen({ ...kings, d4: LETTER[attacker].toUpperCase(), [to]: LETTER[victim] }, 'w') });
        await show(boards, {
          lastMove: { from: 'd4', to, piece: attacker, captured: victim },
          fen: fen({ ...kings, [to]: LETTER[attacker].toUpperCase() }, 'b'),
        });

        const duel = scenes[0].positions.at(-1)!.duel!;
        expect(duel.attacker, `${attacker} × ${victim}`).toBe(attacker);
        expect(duel.victim).toBe(victim);
        expect(duel.style).toBe(ATTACK_STYLES[attacker]);
        expect(duel.victimSquare).toBe(to);
        expect(boards[0].nativeElement.querySelector('[data-test="stage-label"]').textContent).toContain('ataca');
        checked++;
      }
    }
    expect(checked).toBe(30);
  });

  it('en passant e promoção com captura também viram duelo', async () => {
    const ep = await players(1);
    await show(ep.boards, { fen: fen({ h1: 'K', a8: 'k', e5: 'P', d5: 'p' }, 'w') });
    await show(ep.boards, { lastMove: { from: 'e5', to: 'd6', piece: 'pawn', captured: 'pawn' }, fen: fen({ h1: 'K', a8: 'k', d6: 'P' }, 'b') });
    expect(ep.scenes[0].positions.at(-1)!.duel).toEqual(expect.objectContaining({ attacker: 'pawn', victimSquare: 'd5' }));

    const promo = await players(1);
    await show(promo.boards, { fen: fen({ h1: 'K', a1: 'k', g7: 'P', h8: 'r' }, 'w') });
    await show(promo.boards, { lastMove: { from: 'g7', to: 'h8', piece: 'pawn', captured: 'rook' }, fen: fen({ h1: 'K', a1: 'k', h8: 'Q' }, 'b') });
    expect(promo.scenes[0].positions.at(-1)!.duel).toEqual(expect.objectContaining({ attacker: 'pawn', victim: 'rook' }));
  });

  it('xeque-mate termina com a execução do rei', async () => {
    const { scenes, boards } = await players(1);
    await show(boards, { fen: fen({ g1: 'K', a1: 'R', g8: 'k', f7: 'p', g7: 'p', h7: 'p' }, 'w') });
    await show(boards, {
      lastMove: { from: 'a1', to: 'a8', piece: 'rook', captured: null },
      checkSquare: 'g8',
      checkmate: true,
      fen: fen({ g1: 'K', a8: 'R', g8: 'k', f7: 'p', g7: 'p', h7: 'p' }, 'b'),
    });
    expect(scenes[0].finishers[0].plan).toEqual(expect.objectContaining({ attacker: 'rook', victim: 'king', finisher: true }));
  });
});

describe('Etapa 2 — aceite: dá para pular', () => {
  it('botão Pular encerra a cena na hora', async () => {
    const { scenes, boards } = await players(1);
    await show(boards, { fen: fen({ h1: 'K', a8: 'k', d1: 'Q', d5: 'r' }, 'w') });
    await show(boards, { lastMove: { from: 'd1', to: 'd5', piece: 'queen', captured: 'rook' }, fen: fen({ h1: 'K', a8: 'k', d5: 'Q' }, 'b') });

    const el = boards[0].nativeElement as HTMLElement;
    (el.querySelector('[data-test="skip-animation"]') as HTMLButtonElement).click();
    boards[0].detectChanges();

    expect(scenes[0].skips).toBeGreaterThan(0);
    expect(el.querySelector('[data-test="skip-animation"]')).toBeNull();
  });
});

describe('Etapa 2 — aceite: os dois jogadores continuam sincronizados', () => {
  /** Partida curta com capturas, jogada lance a lance nos dois navegadores. */
  const GAME: { fen: string; lastMove: { from: string; to: string; piece: PieceType; captured: PieceType | null } | null }[] = [
    { fen: fen({ e1: 'K', e8: 'k', d1: 'Q', d7: 'p', b5: 'B', c6: 'n' }, 'w'), lastMove: null },
    { fen: fen({ e1: 'K', e8: 'k', d1: 'Q', d7: 'p', c6: 'B' }, 'b'), lastMove: { from: 'b5', to: 'c6', piece: 'bishop', captured: 'knight' } },
    { fen: fen({ e1: 'K', e8: 'k', d1: 'Q', c6: 'p' }, 'w'), lastMove: { from: 'd7', to: 'c6', piece: 'pawn', captured: 'bishop' } },
    { fen: fen({ e1: 'K', e8: 'k', d7: 'Q', c6: 'p' }, 'b'), lastMove: { from: 'd1', to: 'd7', piece: 'queen', captured: null } },
    { fen: fen({ e1: 'K', d7: 'k', c6: 'p' }, 'w'), lastMove: { from: 'e8', to: 'd7', piece: 'king', captured: 'queen' } },
  ];

  it('cada lance chega aos dois tabuleiros na hora, com ou sem animação, e terminam iguais ao estado do jogo', async () => {
    const { scenes, boards } = await players(2);
    // Um jogador com animações completas, o outro com elas desligadas.
    boards[1].componentRef.setInput('animationSpeed', 'off');

    for (const step of GAME) {
      await show(boards, step.lastMove ? { lastMove: step.lastMove, fen: step.fen } : { fen: step.fen });
      const expected = parseFenBoard(step.fen);
      // O estado vale na hora: os dois desenham a posição nova sem esperar animação nenhuma.
      expect(scenes[0].shown).toEqual(expected);
      expect(scenes[1].shown).toEqual(expected);
    }
    // Quem tinha animação viu os duelos; quem desligou, não — mas a posição é a mesma.
    expect(scenes[0].positions.filter((p) => p.duel).map((p) => `${p.duel!.attacker}×${p.duel!.victim}`)).toEqual([
      'bishop×knight',
      'pawn×bishop',
      'king×queen',
    ]);
    expect(scenes[1].positions.some((p) => p.duel)).toBe(false);
  });

  it('lance novo no meio de um duelo: o duelo antigo é encerrado e a posição nova aparece', async () => {
    const { scenes, boards } = await players(1);
    await show(boards, { fen: GAME[0].fen });
    await show(boards, { lastMove: GAME[1].lastMove, fen: GAME[1].fen });
    expect(boards[0].nativeElement.querySelector('[data-test="skip-animation"]')).not.toBeNull();

    // O adversário responde rápido, antes do duelo terminar.
    await show(boards, { lastMove: GAME[2].lastMove, fen: GAME[2].fen });

    expect(scenes[0].shown).toEqual(parseFenBoard(GAME[2].fen));
    expect(scenes[0].positions.at(-1)!.duel).toEqual(expect.objectContaining({ attacker: 'pawn', victim: 'bishop' }));
    expect(boards[0].nativeElement.querySelector('[data-test="stage-label"]').textContent).toContain('Peão ataca Bispo');
  });

  it('jogar durante a animação não espera: o lance sai na hora (o relógio não pune a animação)', async () => {
    const { scenes, boards } = await players(1);
    const moves: string[] = [];
    boards[0].componentInstance.move.subscribe((m) => moves.push(m));
    await show(boards, { fen: GAME[0].fen, legalMoves: [] });
    await show(boards, { lastMove: GAME[1].lastMove, fen: GAME[1].fen.replace(' b ', ' w '), legalMoves: ['d1d7', 'd1d2'] });

    scenes[0].click('d1');
    scenes[0].click('d7');

    expect(moves).toEqual(['d1d7']);
    expect(scenes[0].skips).toBeGreaterThan(0);
  });
});
