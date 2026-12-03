import { PieceType } from '../core/models';
import { radiusAt } from './geometry';

/**
 * Personagens das peças: acessórios fixos + um "rosto articulado" (olhos, pupilas, sobrancelhas
 * e boca) que a cena anima conforme a expressão. Tudo no espaço da peça (antes da escala),
 * com o rosto olhando para +Z. Aqui só tem dados: a cena 3D transforma em malhas.
 */
export type PartMaterial = 'body' | 'eye' | 'pupil' | 'mouth' | 'cheek' | 'accent' | 'hair' | 'steel' | 'wood' | 'glow';

export type Vec3 = [number, number, number];

export type PartShape =
  | { kind: 'sphere'; radius: number; scale?: Vec3 }
  | { kind: 'box'; size: Vec3 }
  | { kind: 'torus'; radius: number; tube: number; arc?: number }
  | { kind: 'cylinder'; radius: number; height: number; radiusTop?: number; segments?: number }
  | { kind: 'cone'; radius: number; height: number; segments?: number };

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

/**
 * Arma na mão do personagem. As partes ficam relativas à mão (o pivô): a cena gira a arma
 * em volta da mão para ameaçar, brandir e golpear.
 */
export interface WeaponRig {
  name: string;
  hand: Vec3;
  /** Eixo do golpe: 'x' aponta a arma para frente (para quem olha); 'z' levanta e abaixa (lança do cavalo). */
  swingAxis: 'x' | 'z';
  parts: CharacterPart[];
}

export interface Character {
  accessories: CharacterPart[];
  face: FaceRig;
  weapon: WeaponRig;
}

const fist = (radius = 0.045): CharacterPart => ({ shape: { kind: 'sphere', radius }, material: 'body', position: [0, 0, 0] });

/** Mão livre do outro lado do corpo, fechada. */
function otherFist(type: PieceType, y: number): CharacterPart {
  return { shape: { kind: 'sphere', radius: 0.045 }, material: 'body', position: [-(radiusAt(type, y) + 0.03), y, 0.04] };
}

/** Bola cravejada de espinhos (maça). */
function spikedBall(y: number, radius: number): CharacterPart[] {
  const parts: CharacterPart[] = [{ shape: { kind: 'sphere', radius }, material: 'steel', position: [0, y, 0] }];
  const dirs: Vec3[] = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0.7, 0.7, 0], [-0.7, 0.7, 0], [0, 0.7, 0.7], [0, 0.7, -0.7]];
  for (const [dx, dy, dz] of dirs) {
    parts.push({
      shape: { kind: 'cone', radius: radius * 0.28, height: radius * 0.75, segments: 8 },
      material: 'steel',
      position: [dx * radius * 1.15, y + dy * radius * 1.15, dz * radius * 1.15],
      // Cone nasce apontando para +Y: gira para a direção do espinho.
      rotation: [Math.atan2(dz, dy) , 0, -Math.atan2(dx, Math.hypot(dy, dz))],
    });
  }
  return parts;
}

export function weaponFor(type: PieceType): WeaponRig {
  switch (type) {
    // Soldado: lança comprida com ponta de aço.
    case 'pawn':
      return {
        name: 'lança',
        hand: [0.2, 0.36, 0.05],
        swingAxis: 'x',
        parts: [
          fist(),
          { shape: { kind: 'cylinder', radius: 0.012, height: 0.78 }, material: 'wood', position: [0, 0.2, 0] },
          { shape: { kind: 'cone', radius: 0.032, height: 0.11, segments: 4 }, material: 'steel', position: [0, 0.645, 0] },
          { shape: { kind: 'sphere', radius: 0.022 }, material: 'accent', position: [0, 0.57, 0] },
        ],
      };
    // Torre: maça de espinhos gigante.
    case 'rook':
      return {
        name: 'maça de espinhos',
        hand: [0.3, 0.42, 0.06],
        swingAxis: 'x',
        parts: [fist(0.05), { shape: { kind: 'cylinder', radius: 0.02, height: 0.36 }, material: 'wood', position: [0, 0.12, 0] }, ...spikedBall(0.35, 0.075)],
      };
    // Bispo: cajado de feiticeiro com orbe brilhando.
    case 'bishop':
      return {
        name: 'cajado mágico',
        hand: [0.22, 0.45, 0.05],
        swingAxis: 'x',
        parts: [
          fist(),
          { shape: { kind: 'cylinder', radius: 0.014, height: 0.92 }, material: 'wood', position: [0, 0.2, 0] },
          { shape: { kind: 'sphere', radius: 0.055 }, material: 'glow', position: [0, 0.72, 0] },
          ...[0, 1, 2].map((i): CharacterPart => {
            const angle = (i / 3) * Math.PI * 2;
            return {
              shape: { kind: 'cone', radius: 0.012, height: 0.1, segments: 6 },
              material: 'accent',
              position: [Math.cos(angle) * 0.05, 0.69, Math.sin(angle) * 0.05],
              rotation: [Math.sin(angle) * 0.5, 0, -Math.cos(angle) * 0.5],
            };
          }),
        ],
      };
    // Dama: espada longa.
    case 'queen':
      return {
        name: 'espada',
        hand: [0.25, 0.42, 0.06],
        swingAxis: 'x',
        parts: [
          fist(),
          { shape: { kind: 'sphere', radius: 0.022 }, material: 'accent', position: [0, -0.07, 0] },
          { shape: { kind: 'cylinder', radius: 0.014, height: 0.11 }, material: 'hair', position: [0, -0.005, 0] },
          { shape: { kind: 'box', size: [0.15, 0.024, 0.032] }, material: 'accent', position: [0, 0.06, 0] },
          { shape: { kind: 'box', size: [0.038, 0.5, 0.01] }, material: 'steel', position: [0, 0.32, 0] },
          { shape: { kind: 'cone', radius: 0.027, height: 0.07, segments: 4 }, material: 'steel', position: [0, 0.605, 0], rotation: [0, Math.PI / 4, 0] },
        ],
      };
    // Rei: machado de guerra.
    case 'king':
      return {
        name: 'machado de guerra',
        hand: [0.26, 0.48, 0.06],
        swingAxis: 'x',
        parts: [
          fist(0.05),
          { shape: { kind: 'cylinder', radius: 0.017, height: 0.86 }, material: 'wood', position: [0, 0.2, 0] },
          { shape: { kind: 'cylinder', radius: 0.15, height: 0.016, segments: 24 }, material: 'steel', position: [0.07, 0.52, 0], rotation: [Math.PI / 2, 0, 0] },
          { shape: { kind: 'box', size: [0.1, 0.06, 0.03] }, material: 'accent', position: [0, 0.52, 0] },
          { shape: { kind: 'cone', radius: 0.03, height: 0.1, segments: 6 }, material: 'steel', position: [-0.07, 0.52, 0], rotation: [0, 0, Math.PI / 2] },
          { shape: { kind: 'cone', radius: 0.025, height: 0.1, segments: 6 }, material: 'steel', position: [0, 0.68, 0] },
        ],
      };
    // Cavalo: lança de justa presa ao lado, apontando para frente do focinho.
    case 'knight':
      return {
        name: 'lança de justa',
        hand: [0.02, 0.5, 0.19],
        swingAxis: 'z',
        parts: [
          { shape: { kind: 'cylinder', radius: 0.018, radiusTop: 0.008, height: 0.85 }, material: 'wood', position: [-0.3, 0, 0], rotation: [0, 0, Math.PI / 2] },
          { shape: { kind: 'cone', radius: 0.05, height: 0.08, segments: 16 }, material: 'steel', position: [0.08, 0, 0], rotation: [0, 0, -Math.PI / 2] },
          { shape: { kind: 'cone', radius: 0.012, height: 0.08, segments: 6 }, material: 'steel', position: [-0.76, 0, 0], rotation: [0, 0, Math.PI / 2] },
        ],
      };
  }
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

function baseCharacter(type: PieceType): Omit<Character, 'weapon'> {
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

/** Mão livre do outro lado, na altura da mão da arma. */
const FREE_HAND_Y: Record<PieceType, number | null> = { pawn: 0.36, rook: 0.42, bishop: 0.45, queen: 0.42, king: 0.48, knight: null };

export function character(type: PieceType): Character {
  const base = baseCharacter(type);
  const accessories = [...base.accessories];
  const handY = FREE_HAND_Y[type];
  if (handY !== null) accessories.push(otherFist(type, handY));
  if (type === 'knight') {
    // Chifre de aço na testa: cavalo de guerra.
    accessories.push({ shape: { kind: 'cone', radius: 0.035, height: 0.16, segments: 10 }, material: 'steel', position: [-0.14, 0.9, 0], rotation: [0, 0, 0.7] });
  }
  return { ...base, accessories, weapon: weaponFor(type) };
}
