import { PieceType } from '../core/models';
import { pieceHeight, radiusAt } from '../board3d/geometry';
import type { AttackStyle } from './duel';

/**
 * Golpe e morte: como cada alvo morre, os jatos de partículas e o corte do desmembramento
 * (estilizado — as peças são de madeira envernizada com "recheio" vermelho).
 * Sem sangue (classificação etária), ninguém é cortado: o alvo leva um nocaute e some numa
 * nuvem de poeira, e os golpes soltam faíscas.
 */
export type DeathStyle = 'impaled' | 'crushed' | 'trampled' | 'burned' | 'sliced' | 'beheaded' | 'knockout';

export const DEATH_BY_ATTACK: Record<AttackStyle, DeathStyle> = {
  thrust: 'impaled', // lança atravessa, o alvo é erguido e cai
  smash: 'crushed', // a maça achata o alvo no tabuleiro
  charge: 'trampled', // a investida arremessa o alvo longe
  spell: 'burned', // a bola de fogo carboniza e vira cinza
  combo: 'sliced', // a espada corta o alvo ao meio
  cleave: 'beheaded', // o machado arranca a cabeça
};

export function deathStyle(attack: AttackStyle, blood: boolean): DeathStyle {
  return blood ? DEATH_BY_ATTACK[attack] : 'knockout';
}

export type ParticleKind = 'blood' | 'spark' | 'dust' | 'ember' | 'smoke';

/** Jato de partículas num instante do duelo. */
export interface Burst {
  /** ms desde o início do duelo. */
  at: number;
  kind: ParticleKind;
  count: number;
  /** Velocidade inicial (unidades/s). */
  speed: number;
  /** Abertura do jato: 0 = só na direção do golpe, 1 = para todo lado. */
  spread: number;
  /** De onde sai: do corpo do alvo, do corte ou do chão. */
  origin: 'body' | 'cut' | 'ground';
}

/** Jatos do golpe e da morte. A direção é sempre "para longe do atacante". */
export function deathBursts(
  impacts: readonly number[],
  deathStart: number,
  deathMs: number,
  style: DeathStyle,
  blood: boolean,
): Burst[] {
  const bursts: Burst[] = impacts.map((at, i) => {
    const last = i === impacts.length - 1;
    return blood
      ? { at, kind: 'blood', count: last ? 34 : 16, speed: last ? 3.2 : 2.4, spread: 0.45, origin: 'body' }
      : { at, kind: 'spark', count: last ? 18 : 10, speed: 2.6, spread: 0.6, origin: 'body' };
  });

  switch (style) {
    case 'sliced':
    case 'beheaded':
      // O corte esguicha por um tempo (três jatos seguidos para cima).
      for (let i = 0; i < 3; i++) {
        bursts.push({ at: deathStart + i * deathMs * 0.12, kind: 'blood', count: 22, speed: 2.6, spread: 0.35, origin: 'cut' });
      }
      break;
    case 'crushed':
      bursts.push({ at: deathStart, kind: 'blood', count: 46, speed: 2.8, spread: 1, origin: 'ground' });
      bursts.push({ at: deathStart, kind: 'dust', count: 16, speed: 1.2, spread: 1, origin: 'ground' });
      break;
    case 'impaled':
      bursts.push({ at: deathStart + deathMs * 0.3, kind: 'blood', count: 20, speed: 1.6, spread: 0.6, origin: 'body' });
      break;
    case 'trampled':
      bursts.push({ at: deathStart + deathMs * 0.55, kind: 'dust', count: 18, speed: 1.4, spread: 1, origin: 'ground' });
      bursts.push({ at: deathStart + deathMs * 0.55, kind: 'blood', count: 18, speed: 1.8, spread: 1, origin: 'ground' });
      break;
    case 'burned':
      bursts.push({ at: deathStart, kind: 'ember', count: 40, speed: 1.6, spread: 1, origin: 'body' });
      bursts.push({ at: deathStart + deathMs * 0.5, kind: 'smoke', count: 18, speed: 0.6, spread: 1, origin: 'body' });
      break;
    case 'knockout':
      bursts.push({ at: deathStart + deathMs * 0.55, kind: 'dust', count: 26, speed: 1.3, spread: 1, origin: 'ground' });
      break;
  }
  return bursts.sort((a, b) => a.at - b.at);
}

/** Altura do corte (espaço da peça, antes da escala). Pescoço para decapitar, cintura para cortar ao meio. */
export function cutHeight(type: PieceType, style: DeathStyle): number | null {
  if (style !== 'sliced' && style !== 'beheaded') return null;
  const height = type === 'knight' ? 0.28 : pieceHeight(type);
  if (style === 'sliced') return height * (type === 'knight' ? 0.6 : 0.42);
  const neck: Record<PieceType, number> = { pawn: 0.67, rook: 0.6, knight: 0.9, bishop: 0.66, queen: 0.74, king: 0.72 };
  return height * neck[type];
}

/** Raio do corte (tampa vermelha no toco e na parte que voa). */
export function cutRadius(type: PieceType, y: number): number {
  return Math.max(0.03, radiusAt(type, y));
}

/**
 * Divide o perfil do torno numa altura: a parte de baixo e a de cima, cada uma fechada no eixo,
 * com um ponto novo exatamente no corte (as duas metades se encaixam).
 */
export function splitProfile(profile: readonly [number, number][], cutY: number): { bottom: [number, number][]; top: [number, number][] } {
  const bottom: [number, number][] = [];
  const top: [number, number][] = [];
  let cutPoint: [number, number] | null = null;

  for (let i = 0; i < profile.length; i++) {
    const [r, y] = profile[i];
    if (y <= cutY && !cutPoint) bottom.push([r, y]);
    if (i > 0 && !cutPoint) {
      const [r0, y0] = profile[i - 1];
      if (y0 <= cutY && y > cutY) {
        const k = (cutY - y0) / (y - y0);
        cutPoint = [r0 + (r - r0) * k, cutY];
        bottom.push(cutPoint, [0, cutY]);
        top.push([0, cutY], cutPoint);
      }
    }
    if (cutPoint && y > cutY) top.push([r, y]);
  }
  if (!cutPoint) return { bottom: [...profile] as [number, number][], top: [] };
  return { bottom, top };
}

/** Pose do alvo morrendo (t: 0…1). Termina sempre sumido (escala zero ou afundado). */
export interface DeathFrame {
  /** Tombo para trás (rad). */
  fall: number;
  /** Quanto foi arremessado para longe do atacante (casas). */
  knock: number;
  /** Altura (voo do arremesso, erguido na lança). */
  lift: number;
  /** Achatamento vertical (1 = normal). */
  squash: number;
  /** Escala geral (some no fim). */
  scale: number;
  /** Carbonização: 0 = cor normal, 1 = preto. */
  char: number;
  /** Parte de cima separada: altura do voo e giro (só sliced/beheaded). */
  severed: { rise: number; drift: number; spin: number } | null;
}

function clamp01(x: number): number {
  return Math.min(1, Math.max(0, x));
}

function smooth(x: number): number {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
}

export function deathFrame(style: DeathStyle, t: number): DeathFrame {
  const x = clamp01(t);
  const vanish = 1 - smooth((x - 0.78) / 0.22);
  const base: DeathFrame = { fall: 0, knock: 0, lift: 0, squash: 1, scale: vanish, char: 0, severed: null };
  switch (style) {
    case 'impaled': {
      // Erguido na ponta da lança, se debate e despenca.
      const up = Math.sin(Math.PI * clamp01(x / 0.5));
      return { ...base, lift: 0.25 * up, fall: smooth((x - 0.35) / 0.3) * (Math.PI / 2.1), knock: 0.2 * smooth(x / 0.6) };
    }
    case 'crushed':
      return { ...base, squash: 1 - 0.85 * smooth(x / 0.12), scale: vanish };
    case 'trampled': {
      // Arremessado num arco, girando, e cai longe.
      const flight = clamp01(x / 0.55);
      return { ...base, knock: 1.3 * smooth(flight), lift: Math.sin(Math.PI * flight) * 0.7, fall: x * Math.PI * 2.4 };
    }
    case 'burned':
      return { ...base, char: smooth(x / 0.35), squash: 1 - 0.5 * smooth((x - 0.45) / 0.4), scale: vanish };
    case 'sliced':
    case 'beheaded': {
      const flight = clamp01(x / 0.7);
      return {
        ...base,
        fall: smooth((x - 0.25) / 0.35) * (Math.PI / 2.3),
        severed: {
          rise: Math.max(0, Math.sin(Math.PI * flight) * (style === 'beheaded' ? 0.9 : 0.45) - flight * 0.4),
          drift: (style === 'beheaded' ? 0.9 : 0.5) * smooth(flight),
          spin: flight * Math.PI * (style === 'beheaded' ? 3 : 1.4),
        },
      };
    }
    case 'knockout':
      return { ...base, fall: smooth((x - 0.25) / 0.4) * (Math.PI / 2.2), knock: 0.15 * smooth(x) };
  }
}
