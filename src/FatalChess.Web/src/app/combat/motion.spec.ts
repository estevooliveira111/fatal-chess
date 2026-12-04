import { PieceType } from '../core/models';
import { IDLE_STYLES, idleMotion } from './motion';

const TYPES: PieceType[] = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];

function sample(type: PieceType, seed: number, ms = 6000, step = 16) {
  const frames = [];
  for (let t = 0; t <= ms; t += step) frames.push(idleMotion(type, t, seed));
  return frames;
}

describe('idleMotion', () => {
  it('todos respiram: o corpo estica e encolhe dentro de limites pequenos', () => {
    for (const type of TYPES) {
      const stretch = sample(type, 1).map((f) => f.stretch);
      const amount = IDLE_STYLES[type].breath;
      expect(Math.max(...stretch)).toBeGreaterThan(1 + amount * 0.9);
      expect(Math.min(...stretch)).toBeLessThan(1 - amount * 0.9);
      expect(Math.max(...stretch)).toBeLessThanOrEqual(1 + amount + 1e-9);
      expect(Math.min(...stretch)).toBeGreaterThanOrEqual(1 - amount - 1e-9);
    }
  });

  it('é cíclico: depois de uma respiração inteira volta ao mesmo ponto', () => {
    for (const type of TYPES) {
      const { breathMs } = IDLE_STYLES[type];
      expect(idleMotion(type, 1000 + breathMs, 3).stretch).toBeCloseTo(idleMotion(type, 1000, 3).stretch, 6);
    }
  });

  it('o golem respira mais devagar que o soldado, e o cavalo bufa mais rápido de todos', () => {
    expect(IDLE_STYLES.rook.breathMs).toBeGreaterThan(IDLE_STYLES.pawn.breathMs);
    for (const type of TYPES.filter((t) => t !== 'knight')) {
      expect(IDLE_STYLES.knight.breathMs).toBeLessThan(IDLE_STYLES[type].breathMs);
    }
  });

  it('só o feiticeiro flutua, e nunca afunda no tabuleiro', () => {
    for (const type of TYPES) {
      const lifts = sample(type, 2).map((f) => f.lift);
      if (type === 'bishop') {
        expect(Math.max(...lifts)).toBeGreaterThan(0.02);
        expect(Math.min(...lifts)).toBeGreaterThanOrEqual(0);
      } else {
        expect(lifts.every((l) => l === 0)).toBe(true);
      }
    }
  });

  it('peças com sementes diferentes não respiram em coro', () => {
    const a = sample('pawn', 1).map((f) => f.stretch);
    const b = sample('pawn', 7).map((f) => f.stretch);
    const differences = a.filter((value, i) => Math.abs(value - b[i]) > 0.005).length;
    expect(differences).toBeGreaterThan(a.length / 3);
  });

  it('o balanço e a inclinação ficam sutis (o personagem não sai da casa)', () => {
    for (const type of TYPES) {
      for (const f of sample(type, 5)) {
        expect(Math.abs(f.sway)).toBeLessThan(0.03);
        expect(Math.abs(f.lean)).toBeLessThan(0.08);
      }
    }
  });
});
