// Utilitários só para os testes.
import { GameState } from './models';

export function fakeState(partial: Partial<GameState> = {}): GameState {
  return {
    id: 'g1',
    mode: 'local',
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    sideToMove: 'white',
    status: 'inProgress',
    result: 'ongoing',
    isCheck: false,
    checkSquare: null,
    lastMove: null,
    sanMoves: [],
    legalMoves: ['e2e4'],
    players: { white: { nickname: 'Brancas', connected: false }, black: { nickname: 'Pretas', connected: false } },
    waitingForOpponent: false,
    drawOfferedBy: null,
    clock: null,
    version: 1,
    spectators: 0,
    ...partial,
  };
}
