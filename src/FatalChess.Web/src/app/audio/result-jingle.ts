import { Color, GameResult } from '../core/models';

export type JingleKind = 'victory' | 'defeat' | 'draw';

/**
 * Qual tema tocar no fim, do ponto de vista de quem está jogando. No modo local (os dois no
 * mesmo aparelho) quem ganhou sempre está ali: vitória. Arquivo à parte para a página da
 * partida não carregar a trilha inteira só para decidir isso.
 */
export function resultJingle(result: GameResult, role: Color | 'both' | null): JingleKind | null {
  if (result === 'ongoing') return null;
  if (result === 'draw') return 'draw';
  if (role === 'both' || role === null) return 'victory';
  const winner: Color = result === 'whiteWins' ? 'white' : 'black';
  return winner === role ? 'victory' : 'defeat';
}
