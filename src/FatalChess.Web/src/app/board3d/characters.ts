import { PieceType } from '../core/models';
import { radiusAt } from './geometry';

/**
 * Personagens das peças: acessórios fixos + um "rosto articulado" (olhos, pupilas, sobrancelhas
 * e boca) que a cena anima conforme a expressão. Tudo no espaço da peça (antes da escala),
 * com o rosto olhando para +Z. Aqui só tem dados: a cena 3D transforma em malhas.
 */
export type PartMaterial = 'eye' | 'pupil' | 'mouth' | 'cheek' | 'accent' | 'hair';

export type Vec3 = [number, number, number];

export type PartShape =
  | { kind: 'sphere'; radius: number; scale?: Vec3 }
  | { kind: 'box'; size: Vec3 }
  | { kind: 'torus'; radius: number; tube: number; arc?: number };

export interface CharacterPart {
  shape: PartShape;
  material: PartMaterial;
  position: Vec3;
  rotation?: Vec3;
}

export interface EyeRig {
  position: Vec3;
  size: number;
  /** Para onde o olho aponta (a pupila fica nessa direção). */
  normal: Vec3;
}

export interface BrowRig {
  position: Vec3;
  width: number;
  /** −1 = sobrancelha da esquerda, +1 = da direita. */
  side: -1 | 1;
}

export interface MouthRig {
  position: Vec3;
  width: number;
}

export interface FaceRig {
  eyes: EyeRig[];
  brows: BrowRig[];
  mouth: MouthRig | null;
  /** Inclinação natural das sobrancelhas (negativa = cara fechada, positiva = cara doce). */
  browTilt: number;
}

export interface Character {
  accessories: CharacterPart[];
  face: FaceRig;
}

/** Ponto na superfície do corpo, à frente, deslocado `x` para o lado. */
function surfaceZ(type: PieceType, x: number, y: number, inset = 0): number {
  const r = radiusAt(type, y);
  return Math.sqrt(Math.max(0, r * r - x * x)) - inset;
}

function eyes(type: PieceType, y: number, spread: number, size: number): EyeRig[] {
  return [-1, 1].map((side) => {
    const x = side * spread;
    return { position: [x, y, surfaceZ(type, x, y, size * 0.35)], size, normal: [0, 0, 1] };
  });
}

function brows(type: PieceType, y: number, spread: number, width: number): BrowRig[] {
  return ([-1, 1] as const).map((side) => ({
    position: [side * spread, y, surfaceZ(type, side * spread, y, 0.004)],
    width,
    side,
  }));
}

function mouth(type: PieceType, y: number, width: number): MouthRig {
  return { position: [0, y, surfaceZ(type, 0, y, 0.004)], width };
}

function cheeks(type: PieceType, y: number, spread: number): CharacterPart[] {
  return [-1, 1].map((side) => ({
    shape: { kind: 'sphere', radius: 0.03, scale: [1.3, 0.8, 0.4] },
    material: 'cheek' as const,
    position: [side * spread, y, surfaceZ(type, side * spread, y, 0.006)] as Vec3,
  }));
}

export function character(type: PieceType): Character {
  switch (type) {
    // Soldadinho: olhos grandes e capacete com aba.
    case 'pawn':
      return {
        face: {
          eyes: eyes(type, 0.6, 0.052, 0.043),
          brows: brows(type, 0.655, 0.054, 0.045),
          mouth: mouth(type, 0.54, 0.034),
          browTilt: 0,
        },
        accessories: [
          { shape: { kind: 'torus', radius: 0.108, tube: 0.016 }, material: 'accent', position: [0, 0.68, 0], rotation: [Math.PI / 2, 0, 0] },
          { shape: { kind: 'sphere', radius: 0.02 }, material: 'accent', position: [0, 0.745, 0] },
        ],
      };

    // Torre: guardião de cara fechada, com portão dourado.
    case 'rook':
      return {
        face: {
          eyes: eyes(type, 0.71, 0.095, 0.056),
          brows: brows(type, 0.785, 0.095, 0.1),
          mouth: mouth(type, 0.625, 0.045),
          browTilt: -0.3,
        },
        accessories: [
          { shape: { kind: 'box', size: [0.08, 0.1, 0.02] }, material: 'accent', position: [0, 0.3, surfaceZ(type, 0, 0.3, 0.004)] },
        ],
      };

    // Bispo: sábio de óculos redondos.
    case 'bishop':
      return {
        face: {
          eyes: eyes(type, 0.84, 0.062, 0.042),
          brows: brows(type, 0.905, 0.064, 0.05),
          mouth: mouth(type, 0.77, 0.036),
          browTilt: 0.1,
        },
        accessories: [
          ...[-1, 1].map((side) => ({
            shape: { kind: 'torus', radius: 0.056, tube: 0.008 } as PartShape,
            material: 'accent' as const,
            position: [side * 0.062, 0.84, surfaceZ(type, side * 0.062, 0.84, -0.014)] as Vec3,
          })),
          { shape: { kind: 'box', size: [0.03, 0.008, 0.01] }, material: 'accent', position: [0, 0.845, surfaceZ(type, 0, 0.845, -0.016)] },
          { shape: { kind: 'sphere', radius: 0.03 }, material: 'accent', position: [0, 1.085, 0] },
        ],
      };

    // Dama: bochechas rosadas, batom e coroa de joias.
    case 'queen':
      return {
        face: {
          eyes: eyes(type, 0.935, 0.068, 0.046),
          brows: brows(type, 0.995, 0.07, 0.06),
          mouth: mouth(type, 0.868, 0.034),
          browTilt: 0.15,
        },
        accessories: [
          ...cheeks(type, 0.895, 0.105),
          ...Array.from({ length: 8 }, (_, i): CharacterPart => {
            const angle = (i / 8) * Math.PI * 2;
            return { shape: { kind: 'sphere', radius: 0.036 }, material: 'accent', position: [Math.cos(angle) * 0.2, 1.035, Math.sin(angle) * 0.2] };
          }),
          { shape: { kind: 'sphere', radius: 0.06 }, material: 'accent', position: [0, 1.135, 0] },
        ],
      };

    // Rei: bigode e barba, coroa com cruz.
    case 'king':
      return {
        face: {
          eyes: eyes(type, 1.065, 0.072, 0.046),
          brows: brows(type, 1.125, 0.074, 0.07),
          mouth: mouth(type, 0.965, 0.03),
          browTilt: -0.1,
        },
        accessories: [
          ...[-1, 1].map((side) => ({
            shape: { kind: 'sphere', radius: 0.045, scale: [1.3, 0.45, 0.6] } as PartShape,
            material: 'hair' as const,
            position: [side * 0.042, 1.005, surfaceZ(type, side * 0.042, 1.005, 0.004)] as Vec3,
            rotation: [0, 0, side * -0.25] as Vec3,
          })),
          { shape: { kind: 'sphere', radius: 0.06, scale: [1, 1.1, 0.6] }, material: 'hair', position: [0, 0.92, surfaceZ(type, 0, 0.92, 0.02)] },
          { shape: { kind: 'box', size: [0.065, 0.24, 0.065] }, material: 'accent', position: [0, 1.31, 0] },
          { shape: { kind: 'box', size: [0.2, 0.065, 0.065] }, material: 'accent', position: [0, 1.34, 0] },
          { shape: { kind: 'torus', radius: 0.2, tube: 0.022 }, material: 'accent', position: [0, 1.14, 0], rotation: [Math.PI / 2, 0, 0] },
        ],
      };

    // Cavalo: olhos dos dois lados da cabeça, narinas e crina.
    case 'knight': {
      const accessories: CharacterPart[] = [];
      for (const side of [-1, 1]) {
        accessories.push({ shape: { kind: 'sphere', radius: 0.018 }, material: 'pupil', position: [-0.33, 0.56, side * 0.06] });
      }
      const mane: [number, number][] = [[0.22, 0.4], [0.225, 0.52], [0.2, 0.64], [0.15, 0.75], [0.09, 0.84]];
      for (const [x, y] of mane) {
        accessories.push({ shape: { kind: 'box', size: [0.07, 0.1, 0.06] }, material: 'hair', position: [x, y, 0], rotation: [0, 0, -0.5] });
      }
      return {
        face: {
          eyes: [-1, 1].map((side) => ({ position: [-0.11, 0.75, side * 0.135] as Vec3, size: 0.052, normal: [0, 0, side] as Vec3 })),
          brows: [],
          mouth: null,
          browTilt: 0,
        },
        accessories,
      };
    }
  }
}
