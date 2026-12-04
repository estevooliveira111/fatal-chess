import { Burst, ParticleKind } from './gore';

/** Uma partícula solta no ar (sangue, faísca, poeira, brasa ou fumaça). */
export interface Particle {
  kind: ParticleKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Segundos de vida que restam. */
  life: number;
  maxLife: number;
  size: number;
}

interface ParticleLook {
  color: number;
  size: number;
  /** Gravidade (unidades/s²); negativa = sobe (fumaça, brasa). */
  gravity: number;
  /** Freio do ar por segundo (0 = nenhum). */
  drag: number;
  life: [number, number];
}

export const PARTICLE_LOOK: Record<ParticleKind, ParticleLook> = {
  blood: { color: 0x9c0a0e, size: 0.07, gravity: 9, drag: 0.4, life: [0.9, 1.6] },
  spark: { color: 0xffd37a, size: 0.05, gravity: 6, drag: 1.2, life: [0.25, 0.5] },
  dust: { color: 0x9b8b78, size: 0.12, gravity: 0.6, drag: 2.5, life: [0.5, 0.9] },
  ember: { color: 0xff6a1a, size: 0.06, gravity: -1.2, drag: 1.5, life: [0.6, 1.2] },
  smoke: { color: 0x3a3438, size: 0.2, gravity: -0.8, drag: 1.8, life: [0.8, 1.4] },
};

/** Teto de partículas vivas: celular fraco não trava numa chuva de sangue. */
export const MAX_PARTICLES = 500;

/**
 * Cria as partículas de um jato. `away` é a direção (no chão) para longe do atacante;
 * o jato sai inclinado para cima nessa direção, aberto conforme `spread`.
 */
export function spawnBurst(
  burst: Burst,
  origin: { x: number; y: number; z: number },
  away: { x: number; z: number },
  random: () => number = Math.random,
  scale = 1,
): Particle[] {
  const look = PARTICLE_LOOK[burst.kind];
  const count = Math.max(0, Math.round(burst.count * scale));
  const length = Math.hypot(away.x, away.z) || 1;
  const dir = { x: away.x / length, z: away.z / length };
  const particles: Particle[] = [];
  for (let i = 0; i < count; i++) {
    // Mistura a direção do golpe com uma direção aleatória (spread).
    const angle = random() * Math.PI * 2;
    const rx = Math.cos(angle);
    const rz = Math.sin(angle);
    const hx = dir.x * (1 - burst.spread) + rx * burst.spread;
    const hz = dir.z * (1 - burst.spread) + rz * burst.spread;
    const speed = burst.speed * (0.5 + random() * 0.7);
    const up = burst.origin === 'cut' ? 1.4 + random() * 0.6 : 0.5 + random() * 0.9;
    const life = look.life[0] + random() * (look.life[1] - look.life[0]);
    particles.push({
      kind: burst.kind,
      x: origin.x + (random() - 0.5) * 0.12,
      y: origin.y + (random() - 0.5) * 0.08,
      z: origin.z + (random() - 0.5) * 0.12,
      vx: hx * speed * 0.6,
      vy: up * speed * 0.6,
      vz: hz * speed * 0.6,
      life,
      maxLife: life,
      size: look.size * (0.6 + random() * 0.8),
    });
  }
  return particles;
}

/**
 * Avança a simulação `dt` segundos. Sangue que toca o tabuleiro vira mancha (`landed`);
 * o resto quica de leve ou some quando a vida acaba.
 */
export function stepParticles(particles: Particle[], dt: number, floorY: number): { alive: Particle[]; landed: Particle[] } {
  const alive: Particle[] = [];
  const landed: Particle[] = [];
  for (const p of particles) {
    const look = PARTICLE_LOOK[p.kind];
    p.life -= dt;
    if (p.life <= 0) continue;
    const drag = Math.max(0, 1 - look.drag * dt);
    p.vx *= drag;
    p.vz *= drag;
    p.vy = p.vy * drag - look.gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    if (p.y <= floorY) {
      if (p.kind === 'blood') {
        p.y = floorY;
        landed.push(p);
        continue;
      }
      p.y = floorY;
      p.vy = Math.abs(p.vy) * 0.3;
    }
    alive.push(p);
  }
  return { alive, landed };
}

/** Junta partículas novas sem passar do teto (as mais velhas saem primeiro). */
export function addParticles(current: Particle[], fresh: Particle[], max = MAX_PARTICLES): Particle[] {
  const all = current.concat(fresh);
  return all.length > max ? all.slice(all.length - max) : all;
}
