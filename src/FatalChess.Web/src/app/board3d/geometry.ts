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

/** Câmera atrás das peças de quem está "embaixo", mais baixa para ver o rosto dos personagens. */
export function cameraPosition(orientation: Color): { x: number; y: number; z: number } {
  return { x: 0, y: 8.2, z: orientation === 'white' ? 11.2 : -11.2 };
}

/**
 * Perfil (raio, altura) de cada peça, girado em torno do eixo Y (torno) para formar a peça.
 * O cavalo usa a base do peão e ganha uma cabeça modelada à parte.
 */
export function pieceProfile(type: PieceType): [number, number][] {
  // Base Staunton: degrau largo, anel e saia que afunila até o corpo.
  const base: [number, number][] = [
    [0, 0],
    [0.37, 0],
    [0.37, 0.035],
    [0.355, 0.055],
    [0.355, 0.085],
    [0.325, 0.11],
    [0.3, 0.15],
    [0.265, 0.17],
    [0.245, 0.2],
  ];
  switch (type) {
    case 'pawn':
      return [...base, [0.17, 0.24], [0.13, 0.35], [0.115, 0.42], [0.19, 0.44], [0.19, 0.47], [0.12, 0.49],
        [0.095, 0.505], [0.12, 0.54], [0.13, 0.6], [0.12, 0.65], [0.09, 0.69], [0.05, 0.72], [0, 0.73]];
    case 'rook':
      return [...base, [0.225, 0.25], [0.2, 0.4], [0.19, 0.56], [0.24, 0.6], [0.26, 0.64], [0.26, 0.8],
        [0.2, 0.8], [0.2, 0.74], [0, 0.74]];
    case 'bishop':
      return [...base, [0.165, 0.28], [0.125, 0.5], [0.105, 0.62], [0.2, 0.65], [0.2, 0.68], [0.12, 0.7],
        [0.15, 0.74], [0.17, 0.8], [0.16, 0.87], [0.12, 0.93], [0.07, 0.97], [0.04, 0.99], [0.05, 1.01],
        [0.055, 1.03], [0.035, 1.06], [0, 1.07]];
    case 'queen':
      return [...base, [0.18, 0.3], [0.13, 0.55], [0.11, 0.72], [0.22, 0.75], [0.22, 0.78], [0.13, 0.8],
        [0.15, 0.86], [0.2, 0.98], [0.22, 1.02], [0.17, 1.03], [0.12, 1.06], [0.07, 1.09], [0, 1.1]];
    case 'king':
      return [...base, [0.19, 0.3], [0.14, 0.6], [0.12, 0.82], [0.23, 0.85], [0.23, 0.88], [0.14, 0.9],
        [0.16, 0.96], [0.22, 1.12], [0.2, 1.15], [0.12, 1.17], [0.1, 1.2], [0, 1.2]];
    case 'knight':
      return [...base, [0.22, 0.24], [0.22, 0.28], [0, 0.28]];
  }
}

/** Altura do topo de cada peça (para a cruz do rei, coroa, etc.). */
export function pieceHeight(type: PieceType): number {
  const profile = pieceProfile(type);
  return Math.max(...profile.map(([, y]) => y));
}

/** Suavização das animações (câmera e lances): começa e termina devagar. */
export function easeInOutCubic(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
}

/** Campo de visão vertical: 36° em telas largas; em telas em pé, mantém ~36° na horizontal. */
export function verticalFov(aspect: number): number {
  const base = 36;
  if (aspect >= 1) return base;
  const half = (base * Math.PI) / 360;
  return Math.min(80, (2 * Math.atan(Math.tan(half) / aspect) * 180) / Math.PI);
}

/** Raio do corpo da peça numa altura y (o maior, se o perfil passar duas vezes por ali). */
export function radiusAt(type: PieceType, y: number): number {
  const profile = pieceProfile(type);
  let radius = 0;
  for (let i = 1; i < profile.length; i++) {
    const [r0, y0] = profile[i - 1];
    const [r1, y1] = profile[i];
    const low = Math.min(y0, y1);
    const high = Math.max(y0, y1);
    if (y < low || y > high) continue;
    const r = high === low ? Math.max(r0, r1) : r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
    radius = Math.max(radius, r);
  }
  return radius;
}
