import { PieceType } from '../core/models';
import { radiusAt } from './geometry';

/**
 * Rostos e acessórios que transformam cada peça num personagem.
 * Tudo no espaço da peça (antes da escala), com o rosto olhando para +Z.
 * Aqui só tem dados: a cena 3D transforma cada parte em malha.
 */
export type PartMaterial = 'eye' | 'pupil' | 'mouth' | 'cheek' | 'accent' | 'hair';

export type PartShape =
  | { kind: 'sphere'; radius: number; scale?: [number, number, number] }
  | { kind: 'box'; size: [number, number, number] }
  | { kind: 'torus'; radius: number; tube: number; arc?: number };

export interface CharacterPart {
  shape: PartShape;
  material: PartMaterial;
  position: [number, number, number];
  rotation?: [number, number, number];
  /** Pisca junto com os olhos. */
  blink?: boolean;
}

/** Ponto na superfície do corpo, à frente, deslocado `x` para o lado. */
function surfaceZ(type: PieceType, x: number, y: number, inset = 0): number {
  const r = radiusAt(type, y);
  return Math.sqrt(Math.max(0, r * r - x * x)) - inset;
}

function eyes(type: PieceType, y: number, spread: number, size: number, look = 0): CharacterPart[] {
  const parts: CharacterPart[] = [];
  for (const side of [-1, 1]) {
    const x = side * spread;
    const z = surfaceZ(type, x, y, size * 0.35);
    parts.push(
      { shape: { kind: 'sphere', radius: size, scale: [1, 1.1, 0.75] }, material: 'eye', position: [x, y, z], blink: true },
      {
        shape: { kind: 'sphere', radius: size * 0.55 },
        material: 'pupil',
        position: [x + look * size * 0.25, y - size * 0.05, z + size * 0.5],
        blink: true,
      },
    );
  }
  return parts;
}

function smile(type: PieceType, y: number, width: number, material: PartMaterial = 'mouth'): CharacterPart {
  return {
    shape: { kind: 'torus', radius: width, tube: width * 0.22, arc: Math.PI },
    material,
    position: [0, y + width * 0.6, surfaceZ(type, 0, y, 0.004)],
    rotation: [0, 0, Math.PI],
  };
}

function cheeks(type: PieceType, y: number, spread: number): CharacterPart[] {
  return [-1, 1].map((side) => ({
    shape: { kind: 'sphere', radius: 0.028, scale: [1.3, 0.8, 0.4] },
    material: 'cheek' as const,
    position: [side * spread, y, surfaceZ(type, side * spread, y, 0.006)] as [number, number, number],
  }));
}

function brows(type: PieceType, y: number, spread: number, angle: number, width = 0.07): CharacterPart[] {
  return [-1, 1].map((side) => ({
    shape: { kind: 'box', size: [width, 0.016, 0.02] },
    material: 'hair' as const,
    position: [side * spread, y, surfaceZ(type, side * spread, y, 0.002)] as [number, number, number],
    rotation: [0, 0, side * angle] as [number, number, number],
  }));
}

export function characterParts(type: PieceType): CharacterPart[] {
  switch (type) {
    // Soldadinho: olhos grandes, sorriso e capacete com aba.
    case 'pawn':
      return [
        ...eyes(type, 0.615, 0.054, 0.043),
        smile(type, 0.55, 0.036),
        { shape: { kind: 'torus', radius: 0.118, tube: 0.016 }, material: 'accent', position: [0, 0.655, 0], rotation: [Math.PI / 2, 0, 0] },
        { shape: { kind: 'sphere', radius: 0.02 }, material: 'accent', position: [0, 0.74, 0] },
      ];

    // Torre: guardião bravo, sobrancelhas franzidas e boca reta.
    case 'rook':
      return [
        ...eyes(type, 0.71, 0.095, 0.056),
        ...brows(type, 0.785, 0.095, -0.35, 0.1),
        { shape: { kind: 'box', size: [0.11, 0.018, 0.02] }, material: 'mouth', position: [0, 0.655, surfaceZ(type, 0, 0.655, 0.002)] },
        // Portão dourado na base do corpo.
        { shape: { kind: 'box', size: [0.08, 0.1, 0.02] }, material: 'accent', position: [0, 0.3, surfaceZ(type, 0, 0.3, 0.004)] },
      ];

    // Bispo: sábio de óculos redondos.
    case 'bishop':
      return [
        ...eyes(type, 0.84, 0.062, 0.042),
        ...[-1, 1].map((side) => ({
          shape: { kind: 'torus', radius: 0.056, tube: 0.008 } as PartShape,
          material: 'accent' as const,
          position: [side * 0.062, 0.84, surfaceZ(type, side * 0.062, 0.84, -0.014)] as [number, number, number],
        })),
        { shape: { kind: 'box', size: [0.03, 0.008, 0.01] }, material: 'accent', position: [0, 0.845, surfaceZ(type, 0, 0.845, -0.014)] },
        smile(type, 0.77, 0.038),
        { shape: { kind: 'sphere', radius: 0.03 }, material: 'accent', position: [0, 1.085, 0] },
      ];

    // Dama: cílios, bochechas rosadas, batom e coroa de joias.
    case 'queen':
      return [
        ...eyes(type, 0.935, 0.068, 0.046),
        ...brows(type, 0.995, 0.07, 0.25, 0.06),
        ...cheeks(type, 0.895, 0.1),
        smile(type, 0.868, 0.036),
        ...Array.from({ length: 8 }, (_, i): CharacterPart => {
          const angle = (i / 8) * Math.PI * 2;
          return { shape: { kind: 'sphere', radius: 0.036 }, material: 'accent', position: [Math.cos(angle) * 0.2, 1.035, Math.sin(angle) * 0.2] };
        }),
        { shape: { kind: 'sphere', radius: 0.06 }, material: 'accent', position: [0, 1.135, 0] },
      ];

    // Rei: bigode e barba, olhar sério e coroa com cruz.
    case 'king':
      return [
        ...eyes(type, 1.065, 0.072, 0.046),
        ...brows(type, 1.125, 0.074, -0.15, 0.07),
        ...[-1, 1].map((side) => ({
          shape: { kind: 'sphere', radius: 0.045, scale: [1.3, 0.45, 0.6] } as PartShape,
          material: 'hair' as const,
          position: [side * 0.042, 1.0, surfaceZ(type, side * 0.042, 1.0, 0.004)] as [number, number, number],
          rotation: [0, 0, side * -0.25] as [number, number, number],
        })),
        { shape: { kind: 'sphere', radius: 0.06, scale: [1, 1.1, 0.6] }, material: 'hair', position: [0, 0.94, surfaceZ(type, 0, 0.94, 0.02)] },
        { shape: { kind: 'box', size: [0.065, 0.24, 0.065] }, material: 'accent', position: [0, 1.31, 0] },
        { shape: { kind: 'box', size: [0.2, 0.065, 0.065] }, material: 'accent', position: [0, 1.34, 0] },
        { shape: { kind: 'torus', radius: 0.2, tube: 0.022 }, material: 'accent', position: [0, 1.14, 0], rotation: [Math.PI / 2, 0, 0] },
      ];

    // Cavalo: olhos dos dois lados da cabeça, narinas e crina.
    case 'knight': {
      const parts: CharacterPart[] = [];
      for (const side of [-1, 1]) {
        parts.push(
          { shape: { kind: 'sphere', radius: 0.052, scale: [1, 1.1, 0.6] }, material: 'eye', position: [-0.11, 0.75, side * 0.135], blink: true },
          { shape: { kind: 'sphere', radius: 0.029 }, material: 'pupil', position: [-0.125, 0.745, side * 0.162], blink: true },
          { shape: { kind: 'sphere', radius: 0.018 }, material: 'pupil', position: [-0.33, 0.56, side * 0.06] },
        );
      }
      const mane: [number, number][] = [[0.22, 0.4], [0.225, 0.52], [0.2, 0.64], [0.15, 0.75], [0.09, 0.84]];
      for (const [x, y] of mane) {
        parts.push({ shape: { kind: 'box', size: [0.07, 0.1, 0.06] }, material: 'hair', position: [x, y, 0], rotation: [0, 0, -0.5] });
      }
      return parts;
    }
  }
}
