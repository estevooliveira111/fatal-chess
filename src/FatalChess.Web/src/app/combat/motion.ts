import { PieceType } from '../core/models';

/**
 * Movimento do corpo de um personagem num instante. Só números: a cena 3D aplica no grupo do
 * corpo (por cima das expressões do rosto).
 */
export interface BodyMotion {
  /** Quanto o corpo sobe (unidades do mundo, antes da escala da peça). */
  lift: number;
  /** Escala vertical: >1 estica, <1 agacha/amassa. */
  stretch: number;
  /** Inclinação para frente (+) ou para trás (−), em radianos. */
  lean: number;
  /** Balanço de um lado para o outro, em radianos. */
  sway: number;
}

export const REST: BodyMotion = { lift: 0, stretch: 1, lean: 0, sway: 0 };

interface IdleStyle {
  /** Duração de uma respiração (ms). */
  breathMs: number;
  /** Quanto o peito enche (fração da altura). */
  breath: number;
  /** Balanço lateral (rad). */
  sway: number;
  swayMs: number;
  /** Flutua no ar (bispo feiticeiro). */
  float: number;
  /** Postura parada: peito estufado (−) ou corcunda (+). */
  posture: number;
}

/**
 * Cada personagem respira do seu jeito: o soldado é inquieto, o golem é lento e pesado,
 * o cavalo bufa, o feiticeiro flutua, a guerreira troca o peso de perna e o rei estufa o peito.
 */
export const IDLE_STYLES: Record<PieceType, IdleStyle> = {
  pawn: { breathMs: 650, breath: 0.018, sway: 0.016, swayMs: 1700, float: 0, posture: 0.02 },
  rook: { breathMs: 1150, breath: 0.026, sway: 0.006, swayMs: 3100, float: 0, posture: 0.04 },
  knight: { breathMs: 480, breath: 0.022, sway: 0.01, swayMs: 1300, float: 0, posture: 0 },
  bishop: { breathMs: 900, breath: 0.014, sway: 0.012, swayMs: 2300, float: 0.03, posture: 0 },
  queen: { breathMs: 720, breath: 0.016, sway: 0.022, swayMs: 2000, float: 0, posture: -0.02 },
  king: { breathMs: 820, breath: 0.017, sway: 0.01, swayMs: 2600, float: 0, posture: -0.05 },
};

/**
 * Animação `idle`: personagem respirando parado na casa. `seed` desencontra as peças para
 * ninguém respirar em coro.
 */
export function idleMotion(type: PieceType, time: number, seed: number): BodyMotion {
  const style = IDLE_STYLES[type];
  const breath = Math.sin(((time + seed * 997) / style.breathMs) * Math.PI * 2);
  const sway = Math.sin(((time + seed * 613) / style.swayMs) * Math.PI * 2);
  // O feiticeiro flutua sempre acima do chão (nunca encosta e nunca afunda).
  const float = style.float * (0.5 + 0.5 * Math.sin(((time + seed * 331) / (style.breathMs * 2)) * Math.PI * 2));
  return {
    lift: float,
    stretch: 1 + breath * style.breath,
    // Ao encher o peito, o corpo vai um tiquinho para trás.
    lean: style.posture - breath * style.breath * 0.5,
    sway: sway * style.sway,
  };
}
