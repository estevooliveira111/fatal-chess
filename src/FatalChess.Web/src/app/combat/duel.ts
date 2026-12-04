import { PieceType } from '../core/models';
import { Burst, deathBursts, DeathStyle, deathStyle } from './gore';
import { AnimationSpeed, SPEED_FACTOR, squareDistance, walkDuration } from './motion';

/**
 * Duelo de uma captura: quem ataca, quem morre e a linha do tempo da cena (em ms desde o início).
 * Só regras e números — o componente monta o plano a partir do `lastMove` do servidor e a cena
 * 3D apenas encena o que já aconteceu.
 */

/** Estilo de ataque de cada personagem. */
export type AttackStyle = 'thrust' | 'smash' | 'charge' | 'spell' | 'combo' | 'cleave';

export const ATTACK_STYLES: Record<PieceType, AttackStyle> = {
  pawn: 'thrust', // soldado: estocada de lança
  rook: 'smash', // golem: esmaga com a maça
  knight: 'charge', // cavaleiro: investida com salto e lança de justa
  bishop: 'spell', // feiticeiro: bola de fogo à distância
  queen: 'combo', // guerreira: sequência rápida de espadadas
  king: 'cleave', // monarca: machadada de cima para baixo
};

/** Quantos golpes cada alvo aguenta antes de cair (os grandes são mais duros). */
export const TOUGHNESS: Record<PieceType, number> = { pawn: 1, knight: 1, bishop: 1, rook: 2, queen: 2, king: 2 };

interface StyleTiming {
  windupMs: number;
  /** Duração de cada golpe. */
  strikeMs: number;
  /** Em que fração do golpe ele acerta. */
  impactAt: number;
  /** Golpes do ataque básico (a guerreira dá três de uma vez). */
  baseHits: number;
  /** A que distância (casas) do alvo o atacante para para golpear. */
  reach: number;
  recoverMs: number;
}

export const STYLE_TIMING: Record<AttackStyle, StyleTiming> = {
  thrust: { windupMs: 240, strikeMs: 200, impactAt: 0.45, baseHits: 1, reach: 0.62, recoverMs: 160 },
  smash: { windupMs: 420, strikeMs: 240, impactAt: 0.55, baseHits: 1, reach: 0.58, recoverMs: 240 },
  charge: { windupMs: 140, strikeMs: 220, impactAt: 0.5, baseHits: 1, reach: 0.55, recoverMs: 180 },
  spell: { windupMs: 480, strikeMs: 420, impactAt: 1, baseHits: 1, reach: 3.2, recoverMs: 200 },
  combo: { windupMs: 160, strikeMs: 150, impactAt: 0.5, baseHits: 3, reach: 0.6, recoverMs: 180 },
  cleave: { windupMs: 440, strikeMs: 240, impactAt: 0.55, baseHits: 1, reach: 0.6, recoverMs: 240 },
};

/** Duração da morte do alvo. */
export const DEATH_MS = 1100;

export interface DuelMove {
  from: string;
  to: string;
  piece: PieceType;
  captured: PieceType | null;
  /** O peão capturado não estava na casa de destino (en passant). */
  enPassant?: boolean;
}

export interface DuelPlan {
  attacker: PieceType;
  victim: PieceType;
  style: AttackStyle;
  from: string;
  to: string;
  /** Casa onde o alvo estava (no en passant não é a casa de destino). */
  victimSquare: string;
  /** Quanto (em casas) antes do alvo o atacante para para golpear (0 = golpeia de onde está). */
  strikeDistance: number;
  approachMs: number;
  windupMs: number;
  strikeMs: number;
  hits: number;
  /** Instantes (ms) em que cada golpe acerta. */
  impacts: number[];
  deathStart: number;
  deathMs: number;
  recoverMs: number;
  /** Quando o atacante volta a andar para ocupar a casa. */
  advanceStart: number;
  advanceMs: number;
  totalMs: number;
  /** Sangue ligado? Sem sangue, nocaute com poeira e faíscas. */
  blood: boolean;
  death: DeathStyle;
  /** Jatos de partículas (sangue, faíscas, brasas…) ao longo do duelo. */
  bursts: Burst[];
  /** Execução do rei no xeque-mate (o atacante volta para a casa dele no fim). */
  finisher: boolean;
}

/** Monta o duelo de uma captura. `null` se não houve captura ou se as animações estão desligadas. */
export function planDuel(move: DuelMove, speed: AnimationSpeed = 'full', blood = true): DuelPlan | null {
  if (!move.captured || speed === 'off') return null;
  const factor = SPEED_FACTOR[speed];
  const style = ATTACK_STYLES[move.piece];
  const timing = STYLE_TIMING[style];

  // En passant: o peão capturado está ao lado da casa de origem, não no destino.
  const enPassant = move.enPassant === true && move.piece === 'pawn';
  const victimSquare = enPassant ? move.to[0] + move.from[1] : move.to;

  const distance = squareDistance(move.from, victimSquare);
  // O feiticeiro ataca de longe: só se aproxima se o alvo estiver fora do alcance.
  const strikeDistance = Math.min(distance, timing.reach);
  const approach = Math.max(0, distance - strikeDistance);

  const extra = Math.max(0, TOUGHNESS[move.captured] - 1);
  const hits = timing.baseHits + extra;

  const approachMs = approach > 0.01 ? walkDuration(move.piece, approach) * (style === 'charge' ? 0.7 : 1) * factor : 0;
  const windupMs = timing.windupMs * factor;
  // A bola de fogo demora mais quando o alvo está longe.
  const strikeMs = (style === 'spell' ? timing.strikeMs + strikeDistance * 60 : timing.strikeMs) * factor;
  const strikeStart = approachMs + windupMs;
  const impacts = Array.from({ length: hits }, (_, k) => strikeStart + (k + timing.impactAt) * strikeMs);
  const deathStart = impacts[impacts.length - 1];
  const deathMs = DEATH_MS * factor;
  const recoverMs = timing.recoverMs * factor;
  const advanceStart = Math.max(strikeStart + hits * strikeMs + recoverMs, deathStart + deathMs * 0.45);
  const advanceDistance = squareDistance(move.from, move.to) - approach;
  const advanceMs = advanceDistance > 0.01 ? walkDuration(move.piece, advanceDistance) * factor : 0;
  const death = deathStyle(style, blood);

  return {
    attacker: move.piece,
    victim: move.captured,
    style,
    from: move.from,
    to: move.to,
    victimSquare,
    strikeDistance,
    approachMs,
    windupMs,
    strikeMs,
    hits,
    impacts,
    deathStart,
    deathMs,
    recoverMs,
    advanceStart,
    advanceMs,
    totalMs: Math.max(advanceStart + advanceMs, deathStart + deathMs),
    blood,
    death,
    bursts: deathBursts(impacts, deathStart, deathMs, death, blood),
    finisher: false,
  };
}

/** A execução é mais longa e mais sangrenta que um duelo comum. */
export const FINISHER_DEATH_FACTOR = 1.6;

/**
 * Xeque-mate: a peça que deu o mate vai até o rei, executa (decapitação; sem sangue, o rei
 * tomba) e volta para a casa dela. O rei não sai do estado do jogo — é só a encenação final.
 */
export function planFinisher(
  mater: { square: string; piece: PieceType },
  kingSquare: string,
  speed: AnimationSpeed = 'full',
  blood = true,
): DuelPlan | null {
  const base = planDuel({ from: mater.square, to: kingSquare, piece: mater.piece, captured: 'king' }, speed, blood);
  if (!base) return null;
  const factor = SPEED_FACTOR[speed];
  const approach = Math.max(0, squareDistance(mater.square, kingSquare) - base.strikeDistance);
  const deathMs = base.deathMs * FINISHER_DEATH_FACTOR;
  const death: DeathStyle = blood ? 'beheaded' : 'knockout';
  const strikeEnd = base.approachMs + base.windupMs + base.hits * base.strikeMs;
  const advanceStart = Math.max(strikeEnd + base.recoverMs, base.deathStart + deathMs * 0.6);
  const advanceMs = approach > 0.01 ? walkDuration(mater.piece, approach) * factor : 0;
  // Chafariz final: o dobro de sangue saindo do pescoço do rei.
  const bursts = deathBursts(base.impacts, base.deathStart, deathMs, death, blood).map((b) =>
    b.origin === 'cut' ? { ...b, count: b.count * 2 } : b,
  );
  if (blood) bursts.push({ at: base.deathStart + deathMs * 0.4, kind: 'blood', count: 60, speed: 3, spread: 1, origin: 'ground' });
  return {
    ...base,
    to: mater.square,
    death,
    deathMs,
    advanceStart,
    advanceMs,
    totalMs: Math.max(advanceStart + advanceMs, base.deathStart + deathMs),
    bursts: bursts.sort((a, b) => a.at - b.at),
    finisher: true,
  };
}

export type AttackPhase = 'approach' | 'windup' | 'strike' | 'recover' | 'advance' | 'done';

/** Pose do atacante num instante do duelo. */
export interface AttackFrame {
  phase: AttackPhase;
  /** Andando: quanto do trecho atual já foi feito (0…1). */
  walk: number;
  /** Avanço extra na direção do alvo (estocada, investida). */
  lunge: number;
  lift: number;
  lean: number;
  sway: number;
  stretch: number;
  /** Arma: 0 = descansando, 1 = apontada para o inimigo, >1 = descendo no golpe, <0 = levantada para trás. */
  weapon: number;
  /** Brilho do orbe do feiticeiro (0…1). */
  glow: number;
  /** Bola de fogo: 0 = saindo do cajado, 1 = acertou; null = sem projétil no ar. */
  projectile: number | null;
}

const IDLE_FRAME: Omit<AttackFrame, 'phase' | 'walk'> = {
  lunge: 0,
  lift: 0,
  lean: 0,
  sway: 0,
  stretch: 1,
  weapon: 0.15,
  glow: 0,
  projectile: null,
};

function clamp01(x: number): number {
  return Math.min(1, Math.max(0, x));
}

/** Pose de preparo (t: 0…1) de cada estilo. */
function windup(style: AttackStyle, t: number): Omit<AttackFrame, 'phase' | 'walk'> {
  const e = Math.sin((clamp01(t) * Math.PI) / 2);
  switch (style) {
    case 'thrust':
      return { ...IDLE_FRAME, weapon: 0.15 + 0.85 * e, lunge: -0.08 * e, lean: -0.1 * e };
    case 'smash':
      return { ...IDLE_FRAME, weapon: 0.15 - 0.75 * e, lift: 0.12 * e, stretch: 1 + 0.1 * e, lean: -0.15 * e };
    case 'charge':
      return { ...IDLE_FRAME, weapon: 0.15 + 0.85 * e, lean: 0.3 * e, stretch: 1 - 0.08 * e };
    case 'spell':
      return { ...IDLE_FRAME, weapon: 0.15 + 1.25 * e, lift: 0.1 * e, glow: e, lean: -0.08 * e };
    case 'combo':
      return { ...IDLE_FRAME, weapon: 0.15 - 0.45 * e, lean: 0.1 * e, sway: -0.2 * e };
    case 'cleave':
      return { ...IDLE_FRAME, weapon: 0.15 - 0.85 * e, lean: -0.2 * e, stretch: 1 + 0.06 * e };
  }
}

/** Pose de um golpe (u: 0…1), começando da pose final do preparo. */
function strike(style: AttackStyle, u: number, hit: number): Omit<AttackFrame, 'phase' | 'walk'> {
  const x = clamp01(u);
  const pulse = Math.sin(Math.PI * x);
  const fast = 1 - (1 - x) ** 3;
  switch (style) {
    case 'thrust':
      return { ...IDLE_FRAME, weapon: 1 + 0.2 * pulse, lunge: -0.08 + 0.35 * pulse, lean: 0.25 * pulse };
    case 'smash':
      return { ...IDLE_FRAME, weapon: -0.6 + 2.5 * fast, lift: 0.12 * (1 - fast), stretch: 1.1 - 0.28 * fast, lunge: 0.15 * pulse, lean: 0.35 * fast };
    case 'charge':
      return { ...IDLE_FRAME, weapon: 1, lunge: 0.45 * pulse, lift: 0.1 * pulse, lean: 0.3, stretch: 1 + 0.06 * pulse };
    case 'spell':
      return { ...IDLE_FRAME, weapon: 1.4 - 0.4 * fast, glow: 1 - 0.6 * x, lift: 0.1, projectile: x, lean: 0.12 * fast };
    case 'combo': {
      // Golpes alternados: um de cima para baixo, outro de baixo para cima.
      const down = hit % 2 === 0;
      return {
        ...IDLE_FRAME,
        weapon: down ? -0.3 + 2 * fast : 1.7 - 2 * fast,
        sway: (down ? 0.3 : -0.3) * pulse,
        lunge: 0.18 * pulse,
        lean: 0.15,
      };
    }
    case 'cleave':
      return { ...IDLE_FRAME, weapon: -0.7 + 2.7 * fast, lunge: 0.22 * pulse, lean: -0.2 + 0.55 * fast, stretch: 1.06 - 0.12 * fast };
  }
}

/** Pose do atacante em `elapsed` ms desde o início do duelo. */
export function attackFrame(plan: DuelPlan, elapsed: number): AttackFrame {
  const strikeStart = plan.approachMs + plan.windupMs;
  const strikeEnd = strikeStart + plan.hits * plan.strikeMs;

  if (elapsed < plan.approachMs) {
    return { phase: 'approach', walk: clamp01(elapsed / plan.approachMs), ...IDLE_FRAME, weapon: 0.6 };
  }
  if (elapsed < strikeStart) {
    return { phase: 'windup', walk: 1, ...windup(plan.style, (elapsed - plan.approachMs) / plan.windupMs) };
  }
  if (elapsed < strikeEnd) {
    const hit = Math.min(plan.hits - 1, Math.floor((elapsed - strikeStart) / plan.strikeMs));
    const u = (elapsed - strikeStart - hit * plan.strikeMs) / plan.strikeMs;
    return { phase: 'strike', walk: 1, ...strike(plan.style, u, hit) };
  }
  if (elapsed < plan.advanceStart) {
    // Volta devagar para a pose de descanso.
    const last = strike(plan.style, 1, plan.hits - 1);
    const t = plan.recoverMs > 0 ? clamp01((elapsed - strikeEnd) / plan.recoverMs) : 1;
    const mix = (a: number, b: number) => a + (b - a) * t;
    return {
      phase: 'recover',
      walk: 1,
      lunge: mix(last.lunge, 0),
      lift: mix(last.lift, 0),
      lean: mix(last.lean, 0),
      sway: mix(last.sway, 0),
      stretch: mix(last.stretch, 1),
      weapon: mix(last.weapon, 0.15),
      glow: mix(last.glow, 0),
      projectile: null,
    };
  }
  if (elapsed < plan.advanceStart + plan.advanceMs) {
    return { phase: 'advance', walk: clamp01((elapsed - plan.advanceStart) / plan.advanceMs), ...IDLE_FRAME };
  }
  return { phase: 'done', walk: 1, ...IDLE_FRAME };
}

export type VictimPhase = 'braced' | 'hit' | 'dying' | 'gone';

export interface VictimFrame {
  phase: VictimPhase;
  /** Recuo pelo impacto (casas), decai depois de cada golpe. */
  flinch: number;
  /** Golpes já recebidos. */
  hitsTaken: number;
  /** Progresso da morte (0…1). */
  death: number;
}

/** Estado do alvo em `elapsed` ms desde o início do duelo. */
export function victimFrame(plan: DuelPlan, elapsed: number): VictimFrame {
  const hitsTaken = plan.impacts.filter((at) => elapsed >= at).length;
  if (elapsed >= plan.deathStart + plan.deathMs) return { phase: 'gone', flinch: 0, hitsTaken, death: 1 };
  if (elapsed >= plan.deathStart) {
    return { phase: 'dying', flinch: 0, hitsTaken, death: clamp01((elapsed - plan.deathStart) / plan.deathMs) };
  }
  if (hitsTaken === 0) return { phase: 'braced', flinch: 0, hitsTaken, death: 0 };
  const since = elapsed - plan.impacts[hitsTaken - 1];
  return { phase: 'hit', flinch: 0.18 * Math.exp(-since / 90), hitsTaken, death: 0 };
}
