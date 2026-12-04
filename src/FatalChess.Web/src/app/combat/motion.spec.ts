import { PieceType } from '../core/models';
import { IDLE_STYLES, idleMotion, squareDistance, walkDuration, walkMotion } from './motion';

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

describe('walkMotion', () => {
  it('sai da origem e chega exatamente no destino, para todos os personagens', () => {
    for (const type of TYPES) {
      for (const distance of [1, 2.24, 5]) {
        expect(walkMotion(type, 0, distance).progress).toBeCloseTo(0, 6);
        expect(walkMotion(type, 1, distance).progress).toBeCloseTo(1, 6);
        expect(walkMotion(type, 1, distance).lift).toBeCloseTo(0, 6);
      }
    }
  });

  it('nunca anda para trás no meio do caminho', () => {
    for (const type of TYPES) {
      let last = -1;
      for (let t = 0; t <= 1.0001; t += 0.01) {
        const { progress } = walkMotion(type, t, 3);
        expect(progress).toBeGreaterThanOrEqual(last - 1e-9);
        last = progress;
      }
    }
  });

  it('o cavalo salta bem mais alto que os outros e amortece ao pousar', () => {
    const peak = (type: PieceType) => Math.max(...Array.from({ length: 101 }, (_, i) => walkMotion(type, i / 100, 2.24).lift));
    for (const type of TYPES.filter((t) => t !== 'knight')) expect(peak('knight')).toBeGreaterThan(peak(type) * 3);
    expect(walkMotion('knight', 0.94, 2.24).stretch).toBeLessThan(1);
  });

  it('o golem anda aos trancos: para entre um passo e outro', () => {
    // No fim de cada passo o avanço quase não muda (pisa e para).
    const a = walkMotion('rook', 0.49, 2).progress;
    const b = walkMotion('rook', 0.5, 2).progress;
    const c = walkMotion('rook', 0.25, 2).progress;
    const d = walkMotion('rook', 0.26, 2).progress;
    expect(b - a).toBeLessThan(d - c);
  });

  it('o soldado marcha com passinhos (o corpo sobe e desce várias vezes)', () => {
    let bounces = 0;
    let prev = 0;
    let rising = true;
    for (let t = 0; t <= 1; t += 0.005) {
      const { lift } = walkMotion('pawn', t, 2);
      if (rising && lift < prev) {
        bounces++;
        rising = false;
      } else if (!rising && lift > prev) rising = true;
      prev = lift;
    }
    expect(bounces).toBeGreaterThanOrEqual(3);
  });
});

describe('walkDuration', () => {
  it('casas mais longe levam mais tempo (menos o salto do cavalo, que é sempre igual)', () => {
    for (const type of TYPES.filter((t) => t !== 'knight')) {
      expect(walkDuration(type, 5)).toBeGreaterThan(walkDuration(type, 1));
    }
    expect(walkDuration('knight', 2.24)).toBe(walkDuration('knight', 2.23));
  });

  it('a guerreira é a mais rápida e o rei o mais lento dos que andam', () => {
    for (const type of TYPES) {
      expect(walkDuration('queen', 1)).toBeLessThanOrEqual(walkDuration(type, 1));
      if (type !== 'knight') expect(walkDuration('king', 1)).toBeGreaterThanOrEqual(walkDuration(type, 1));
    }
  });

  it('ao chegar, o corpo volta ao normal (sem ficar esticado ou inclinado)', () => {
    for (const type of TYPES) {
      const end = walkMotion(type, 1, 3);
      expect(end.stretch).toBeCloseTo(1, 2);
      expect(Math.abs(end.sway)).toBeLessThan(0.01);
    }
  });

  it('nunca passa de 1,2 s e encurta nas velocidades rápida/desligada', () => {
    expect(walkDuration('king', 7)).toBeLessThanOrEqual(1200);
    expect(walkDuration('rook', 3, 'fast')).toBeLessThan(walkDuration('rook', 3, 'full'));
    expect(walkDuration('rook', 3, 'off')).toBe(0);
  });

  it('squareDistance mede em casas (diagonal e salto do cavalo)', () => {
    expect(squareDistance('e2', 'e4')).toBe(2);
    expect(squareDistance('a1', 'h8')).toBeCloseTo(Math.SQRT2 * 7, 6);
    expect(squareDistance('g1', 'f3')).toBeCloseTo(Math.sqrt(5), 6);
  });
});
