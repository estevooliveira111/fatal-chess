import { GameState } from './models';
import { parseFenBoard, pieceName, squareIndex, squareName, statusText } from './chess';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function state(partial: Partial<GameState>): GameState {
  return {
    id: 'x',
    mode: 'local',
    fen: START,
    sideToMove: 'white',
    status: 'inProgress',
    result: 'ongoing',
    isCheck: false,
    checkSquare: null,
    lastMove: null,
    sanMoves: [],
    legalMoves: [],
    players: { white: null, black: null },
    waitingForOpponent: false,
    drawOfferedBy: null,
    clock: null,
    version: 1,
    ...partial,
  };
}

describe('chess utils', () => {
  it('converte casas em índice e de volta', () => {
    expect(squareIndex('a1')).toBe(0);
    expect(squareIndex('h8')).toBe(63);
    expect(squareIndex('e4')).toBe(28);
    expect(squareName(28)).toBe('e4');
  });

  it('lê as peças do FEN', () => {
    const board = parseFenBoard(START);
    expect(board[squareIndex('e1')]).toEqual({ type: 'king', color: 'white' });
    expect(board[squareIndex('d8')]).toEqual({ type: 'queen', color: 'black' });
    expect(board[squareIndex('e4')]).toBeNull();
    expect(board.filter((p) => p !== null).length).toBe(32);
  });

  it('nomeia peças em português', () => {
    expect(pieceName({ type: 'queen', color: 'white' })).toBe('dama branca');
    expect(pieceName({ type: 'pawn', color: 'black' })).toBe('peão preto');
  });

  it('descreve a situação da partida', () => {
    expect(statusText(state({}))).toBe('Vez das brancas');
    expect(statusText(state({ sideToMove: 'black', isCheck: true }))).toBe('Xeque! Vez das pretas');
    expect(statusText(state({ status: 'checkmate', result: 'blackWins' }))).toBe('Xeque-mate — Pretas vencem');
    expect(statusText(state({ status: 'stalemate', result: 'draw' }))).toBe('Afogamento — empate');
    expect(statusText(state({ waitingForOpponent: true }))).toBe('Aguardando o adversário entrar…');
    expect(statusText(state({ status: 'timeout', result: 'draw' }))).toBe('Tempo esgotado — empate');
  });

  it('contra o computador: avisa quando ele está pensando', () => {
    const bot = { mode: 'bot' as const, botColor: 'black' as const, botLevel: 'easy' as const };
    expect(statusText(state({ ...bot, sideToMove: 'black' }))).toBe('Computador pensando…');
    expect(statusText(state({ ...bot, sideToMove: 'black', isCheck: true }))).toBe('Xeque! Computador pensando…');
    expect(statusText(state({ ...bot, sideToMove: 'white' }))).toBe('Vez das brancas');
    expect(statusText(state({ ...bot, sideToMove: 'black', status: 'checkmate', result: 'whiteWins' }))).toBe(
      'Xeque-mate — Brancas vencem',
    );
  });
});
