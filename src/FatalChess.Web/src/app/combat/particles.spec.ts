import { Burst } from './gore';
import { addParticles, MAX_PARTICLES, Particle, spawnBurst, stepParticles } from './particles';

function seeded(seed = 1): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const burst = (partial: Partial<Burst> = {}): Burst => ({ at: 0, kind: 'blood', count: 30, speed: 3, spread: 0.3, origin: 'body', ...partial });

describe('spawnBurst', () => {
  it('cria a quantidade pedida, saindo para cima e para longe do atacante', () => {
    const particles = spawnBurst(burst(), { x: 0, y: 0.5, z: 0 }, { x: 1, z: 0 }, seeded());
    expect(particles.length).toBe(30);
    expect(particles.every((p) => p.vy > 0)).toBe(true);
    const meanVx = particles.reduce((sum, p) => sum + p.vx, 0) / particles.length;
    expect(meanVx).toBeGreaterThan(0.5);
  });

  it('com qualidade reduzida, solta menos partículas', () => {
    expect(spawnBurst(burst(), { x: 0, y: 0, z: 0 }, { x: 0, z: 1 }, seeded(), 0.5).length).toBe(15);
  });
});

describe('stepParticles', () => {
  it('sangue cai com a gravidade e vira mancha ao tocar o tabuleiro', () => {
    let particles = spawnBurst(burst(), { x: 0, y: 0.5, z: 0 }, { x: 1, z: 0 }, seeded());
    const landed: Particle[] = [];
    for (let i = 0; i < 120 && particles.length; i++) {
      const step = stepParticles(particles, 1 / 60, 0.05);
      particles = step.alive;
      landed.push(...step.landed);
    }
    expect(landed.length).toBeGreaterThan(20);
    expect(landed.every((p) => p.y === 0.05)).toBe(true);
  });

  it('fumaça e brasa sobem; nada vive para sempre', () => {
    let particles = spawnBurst(burst({ kind: 'smoke' }), { x: 0, y: 0.5, z: 0 }, { x: 1, z: 0 }, seeded());
    const start = particles.map((p) => p.y);
    particles = stepParticles(particles, 0.5, 0).alive;
    expect(particles.filter((p, i) => p.y > start[i]).length).toBe(particles.length);
    for (let i = 0; i < 200; i++) particles = stepParticles(particles, 1 / 30, 0).alive;
    expect(particles.length).toBe(0);
  });

  it('faísca não atravessa o chão: quica', () => {
    const [spark] = spawnBurst(burst({ kind: 'spark', count: 1 }), { x: 0, y: 0.01, z: 0 }, { x: 1, z: 0 }, seeded());
    spark.vy = -5;
    const { alive } = stepParticles([spark], 1 / 60, 0);
    expect(alive[0].y).toBe(0);
    expect(alive[0].vy).toBeGreaterThan(0);
  });
});

describe('addParticles', () => {
  it('respeita o teto descartando as mais velhas', () => {
    const old = spawnBurst(burst({ count: MAX_PARTICLES }), { x: 0, y: 0, z: 0 }, { x: 1, z: 0 }, seeded());
    const fresh = spawnBurst(burst({ count: 10, kind: 'spark' }), { x: 0, y: 0, z: 0 }, { x: 1, z: 0 }, seeded(2));
    const all = addParticles(old, fresh);
    expect(all.length).toBe(MAX_PARTICLES);
    expect(all.slice(-10).every((p) => p.kind === 'spark')).toBe(true);
  });
});
