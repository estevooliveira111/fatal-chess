import { Color, PieceType } from '../core/models';

/** Lado de uma casa em unidades do mundo 3D. O tabuleiro vai de -4 a 4 em X e Z. */
export const SQUARE_SIZE = 1;

/**
 * Centro da casa no mundo 3D. Coluna a→h cresce em X; fileira 1→8 vai de +Z (lado das brancas)
 * para −Z (lado das pretas).
 */
export function squareToWorld(name: string): { x: number; z: number } {
  const file = name.charCodeAt(0) - 97;
  const rank = Number(name[1]) - 1;
  return { x: file - 3.5, z: 3.5 - rank };
}

/** Casa sob um ponto (x, z) do mundo, ou null fora do tabuleiro. */
export function worldToSquare(x: number, z: number): string | null {
  const file = Math.floor(x + 4);
  const rank = Math.floor(4 - z);
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  return String.fromCharCode(97 + file) + (rank + 1);
}

/** Câmera atrás das peças de quem está "embaixo", olhando o tabuleiro de cima em ângulo. */
export function cameraPosition(orientation: Color): { x: number; y: number; z: number } {
  return { x: 0, y: 11.5, z: orientation === 'white' ? 9.5 : -9.5 };
}

/**
 * Perfil (raio, altura) de cada peça, girado em torno do eixo Y (torno) para formar a peça.
 * O cavalo usa a base do peão e ganha uma cabeça modelada à parte.
 */
export function pieceProfile(type: PieceType): [number, number][] {
  const base: [number, number][] = [
    [0, 0],
    [0.36, 0],
    [0.36, 0.06],
    [0.31, 0.1],
    [0.3, 0.14],
    [0.24, 0.18],
  ];
  switch (type) {
    case 'pawn':
      return [...base, [0.15, 0.24], [0.11, 0.42], [0.18, 0.45], [0.12, 0.49], [0.15, 0.56], [0.15, 0.64], [0.1, 0.71], [0, 0.73]];
    case 'rook':
      return [...base, [0.22, 0.26], [0.19, 0.58], [0.25, 0.62], [0.25, 0.8], [0.18, 0.8], [0.18, 0.74], [0, 0.74]];
    case 'bishop':
      return [...base, [0.15, 0.3], [0.12, 0.6], [0.2, 0.63], [0.12, 0.68], [0.16, 0.78], [0.15, 0.88], [0.08, 0.96], [0.05, 0.99], [0.06, 1.02], [0, 1.05]];
    case 'queen':
      return [...base, [0.17, 0.32], [0.12, 0.72], [0.22, 0.76], [0.14, 0.8], [0.2, 0.98], [0.15, 1.02], [0.08, 1.04], [0.06, 1.08], [0.07, 1.12], [0, 1.14]];
    case 'king':
      return [...base, [0.18, 0.34], [0.13, 0.86], [0.24, 0.9], [0.15, 0.94], [0.21, 1.16], [0.12, 1.19], [0, 1.2]];
    case 'knight':
      return [...base, [0.2, 0.26], [0.2, 0.3], [0, 0.3]];
  }
}

/** Altura do topo de cada peça (para a cruz do rei, coroa, etc.). */
export function pieceHeight(type: PieceType): number {
  const profile = pieceProfile(type);
  return Math.max(...profile.map(([, y]) => y));
}
