import { PieceType } from '../core/models';
import { characterParts } from './characters';
import { pieceHeight, radiusAt } from './geometry';

const TYPES: PieceType[] = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];

describe('personagens das peças', () => {
  it('toda peça tem dois olhos com pupilas, e eles piscam', () => {
    for (const type of TYPES) {
      const parts = characterParts(type);
      expect(parts.filter((p) => p.material === 'eye').length, type).toBe(2);
      expect(parts.filter((p) => p.material === 'pupil' && p.blink).length, type).toBe(2);
    }
  });

  it('olhos ficam à frente (rosto para +Z), simétricos, exceto no cavalo de perfil', () => {
    for (const type of TYPES.filter((t) => t !== 'knight')) {
      const [left, right] = characterParts(type).filter((p) => p.material === 'eye');
      expect(left.position[2], type).toBeGreaterThan(0);
      expect(left.position[0]).toBeCloseTo(-right.position[0]);
      expect(left.position[1]).toBeCloseTo(right.position[1]);
    }
  });

  it('pupila fica na frente do olho', () => {
    for (const type of TYPES) {
      const parts = characterParts(type);
      const eye = parts.find((p) => p.material === 'eye')!;
      const pupil = parts.find((p) => p.material === 'pupil')!;
      expect(Math.abs(pupil.position[2]), type).toBeGreaterThan(Math.abs(eye.position[2]));
    }
  });

  it('rosto encosta na superfície do corpo (nem enterrado, nem flutuando)', () => {
    for (const type of TYPES.filter((t) => t !== 'knight')) {
      const eye = characterParts(type).find((p) => p.material === 'eye')!;
      const [x, y, z] = eye.position;
      const surface = radiusAt(type, y);
      expect(Math.hypot(x, z), type).toBeLessThan(surface);
      expect(Math.hypot(x, z), type).toBeGreaterThan(surface - 0.03);
    }
  });

  it('cada personagem tem seu acessório (capacete, óculos, coroa, cruz, crina…)', () => {
    for (const type of TYPES) {
      const parts = characterParts(type);
      expect(parts.some((p) => p.material === 'accent' || p.material === 'hair'), type).toBe(true);
    }
  });

  it('rei continua a peça mais alta, com a cruz acima da dama', () => {
    const top = (type: PieceType) =>
      Math.max(pieceHeight(type), ...characterParts(type).map((p) => p.position[1]));
    expect(top('king')).toBeGreaterThan(top('queen'));
  });

  it('raio do corpo segue o perfil', () => {
    expect(radiusAt('pawn', 0.6)).toBeCloseTo(0.13);
    expect(radiusAt('rook', 0.7)).toBeCloseTo(0.26);
    expect(radiusAt('king', 5)).toBe(0);
  });
});
