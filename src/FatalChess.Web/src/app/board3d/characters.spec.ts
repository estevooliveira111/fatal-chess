import { PieceType } from '../core/models';
import { character, weaponFor } from './characters';
import { pieceHeight, radiusAt } from './geometry';

const TYPES: PieceType[] = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
const FRONT: PieceType[] = TYPES.filter((t) => t !== 'knight');

describe('personagens das peças', () => {
  it('toda peça tem dois olhos', () => {
    for (const type of TYPES) expect(character(type).face.eyes.length, type).toBe(2);
  });

  it('peças de frente têm sobrancelhas e boca para fazer expressões', () => {
    for (const type of FRONT) {
      const { face } = character(type);
      expect(face.brows.map((b) => b.side), type).toEqual([-1, 1]);
      expect(face.mouth, type).not.toBeNull();
    }
  });

  it('olhos ficam à frente (rosto para +Z) e simétricos', () => {
    for (const type of FRONT) {
      const [left, right] = character(type).face.eyes;
      expect(left.position[2], type).toBeGreaterThan(0);
      expect(left.normal).toEqual([0, 0, 1]);
      expect(left.position[0]).toBeCloseTo(-right.position[0]);
      expect(left.position[1]).toBeCloseTo(right.position[1]);
    }
  });

  it('cavalo de perfil: um olho de cada lado da cabeça', () => {
    const [a, b] = character('knight').face.eyes;
    expect(a.normal[2]).toBe(-1);
    expect(b.normal[2]).toBe(1);
  });

  it('olhos encostam na superfície do corpo (nem enterrados, nem flutuando)', () => {
    for (const type of FRONT) {
      const { position: [x, y, z] } = character(type).face.eyes[0];
      const surface = radiusAt(type, y);
      expect(Math.hypot(x, z), type).toBeLessThan(surface);
      expect(Math.hypot(x, z), type).toBeGreaterThan(surface - 0.03);
    }
  });

  it('sobrancelha fica acima do olho e a boca abaixo', () => {
    for (const type of FRONT) {
      const { face } = character(type);
      const eyeTop = face.eyes[0].position[1] + face.eyes[0].size;
      expect(face.brows[0].position[1], type).toBeGreaterThan(eyeTop - 0.01);
      expect(face.mouth!.position[1], type).toBeLessThan(face.eyes[0].position[1] - face.eyes[0].size);
    }
  });

  it('torre tem cara fechada e dama cara doce', () => {
    expect(character('rook').face.browTilt).toBeLessThan(0);
    expect(character('queen').face.browTilt).toBeGreaterThan(0);
  });

  it('cada personagem tem seu acessório (capacete, óculos, coroa, cruz, crina…)', () => {
    for (const type of TYPES) {
      const { accessories } = character(type);
      expect(accessories.some((p) => p.material === 'accent' || p.material === 'hair'), type).toBe(true);
    }
  });

  it('rei continua a peça mais alta, com a cruz acima da dama', () => {
    const top = (type: PieceType) =>
      Math.max(pieceHeight(type), ...character(type).accessories.map((p) => p.position[1]));
    expect(top('king')).toBeGreaterThan(top('queen'));
  });

  it('raio do corpo segue o perfil', () => {
    expect(radiusAt('pawn', 0.6)).toBeCloseTo(0.13);
    expect(radiusAt('rook', 0.7)).toBeCloseTo(0.26);
    expect(radiusAt('king', 5)).toBe(0);
  });

  it('todo personagem anda armado, com aço ou magia', () => {
    const names = TYPES.map((type) => weaponFor(type).name);
    expect(new Set(names).size).toBe(TYPES.length);
    for (const type of TYPES) {
      const { weapon } = character(type);
      expect(weapon.parts.some((p) => p.material === 'steel' || p.material === 'glow'), type).toBe(true);
    }
  });

  it('a arma fica na mão, do lado de fora do corpo', () => {
    for (const type of FRONT) {
      const [x, y] = character(type).weapon.hand;
      expect(Math.abs(x), type).toBeGreaterThan(radiusAt(type, y) - 0.02);
    }
  });

  it('arma aponta para cima a partir da mão (fica mais alta que o punho)', () => {
    for (const type of FRONT) {
      const top = Math.max(...character(type).weapon.parts.map((p) => p.position[1]));
      expect(top, type).toBeGreaterThan(0.3);
    }
  });

  it('peças com mãos têm a outra mão fechada do outro lado', () => {
    for (const type of FRONT) {
      const fists = character(type).accessories.filter((p) => p.material === 'body');
      expect(fists.length, type).toBe(1);
      expect(fists[0].position[0], type).toBeLessThan(0);
    }
  });
});
