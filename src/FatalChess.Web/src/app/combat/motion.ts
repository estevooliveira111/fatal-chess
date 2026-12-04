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

/** Velocidade das animações escolhida pelo jogador. */
export type AnimationSpeed = 'full' | 'fast' | 'off';

/** Quanto cada velocidade encurta as animações (off = nada é encenado). */
export const SPEED_FACTOR: Record<AnimationSpeed, number> = { full: 1, fast: 0.45, off: 0 };

interface WalkStyle {
  /** Tempo fixo (ms) + tempo por casa andada. */
  baseMs: number;
  perSquareMs: number;
  /** Altura dos passinhos (ou do salto). */
  height: number;
  /** Passos por casa (0 = desliza ou salta sem passos). */
  stepsPerSquare: number;
  lean: number;
}

/**
 * Animação `walk`: o soldado marcha, o golem pisa forte (anda aos trancos), o cavalo salta,
 * o feiticeiro flutua, a guerreira avança deslizando e o rei caminha devagar, de peito estufado.
 */
export const WALK_STYLES: Record<PieceType, WalkStyle> = {
  pawn: { baseMs: 260, perSquareMs: 130, height: 0.06, stepsPerSquare: 2, lean: 0.12 },
  rook: { baseMs: 300, perSquareMs: 120, height: 0.1, stepsPerSquare: 1, lean: 0.06 },
  knight: { baseMs: 560, perSquareMs: 0, height: 0.75, stepsPerSquare: 0, lean: 0.18 },
  bishop: { baseMs: 320, perSquareMs: 95, height: 0.16, stepsPerSquare: 0, lean: 0.05 },
  queen: { baseMs: 220, perSquareMs: 65, height: 0.04, stepsPerSquare: 0, lean: 0.22 },
  king: { baseMs: 420, perSquareMs: 160, height: 0.035, stepsPerSquare: 2, lean: -0.04 },
};

/** Quanto tempo (ms) o personagem leva para andar `distance` casas. */
export function walkDuration(type: PieceType, distance: number, speed: AnimationSpeed = 'full'): number {
  const style = WALK_STYLES[type];
  return Math.min(1200, style.baseMs + style.perSquareMs * Math.max(0, distance)) * SPEED_FACTOR[speed];
}

export interface WalkFrame extends BodyMotion {
  /** Quanto do caminho já foi feito (0 = origem, 1 = destino). */
  progress: number;
}

/** Quadro da caminhada em `t` (0…1) para um trajeto de `distance` casas. */
export function walkMotion(type: PieceType, t: number, distance: number): WalkFrame {
  const x = Math.min(1, Math.max(0, t));
  const style = WALK_STYLES[type];
  const steps = Math.max(1, Math.round(style.stepsPerSquare * Math.max(1, distance)));
  const smooth = x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;

  switch (type) {
    case 'knight': {
      // Agacha, salta num arco alto e amortece a queda.
      const arc = Math.sin(Math.PI * x);
      const squash = x < 0.12 ? 1 - 0.12 * Math.sin((x / 0.12) * Math.PI) : x > 0.88 ? 1 - 0.12 * Math.sin(((x - 0.88) / 0.12) * Math.PI) : 1 + 0.08 * arc;
      return { progress: smooth, lift: arc * style.height, stretch: squash, lean: style.lean * Math.cos(Math.PI * x), sway: 0 };
    }
    case 'rook': {
      // Avança aos trancos: cada passo é um "tum" que amassa o golem ao pisar.
      const phase = x * steps;
      const step = Math.min(steps, Math.floor(phase));
      const within = phase - step;
      const progress = x >= 1 ? 1 : (step + (1 - Math.cos(Math.PI * within)) / 2) / steps;
      const hop = Math.sin(Math.PI * within);
      const landing = within > 0.8 ? 1 - 0.1 * Math.sin(((within - 0.8) / 0.2) * Math.PI) : 1;
      return { progress, lift: hop * style.height, stretch: landing, lean: style.lean * Math.sin(Math.PI * x), sway: Math.sin(Math.PI * phase) * 0.04 };
    }
    case 'bishop':
      // Flutua: sobe, desliza e desce devagar, com um leve rodopio.
      return { progress: smooth, lift: Math.sin(Math.PI * x) * style.height, stretch: 1 + 0.03 * Math.sin(Math.PI * x), lean: style.lean * Math.sin(Math.PI * x), sway: Math.sin(Math.PI * 2 * x) * 0.05 };
    case 'queen':
      return { progress: smooth, lift: Math.sin(Math.PI * x) * style.height, stretch: 1 - 0.05 * Math.sin(Math.PI * x), lean: style.lean * Math.sin(Math.PI * x), sway: 0 };
    default: {
      // Marcha: passinhos com o corpo balançando de um lado para o outro.
      const bob = Math.abs(Math.sin(Math.PI * steps * x));
      return {
        progress: smooth,
        lift: bob * style.height,
        stretch: 1 + bob * 0.03,
        lean: style.lean * Math.sin(Math.PI * x),
        sway: Math.sin(Math.PI * steps * x) * 0.06 * Math.sin(Math.PI * x),
      };
    }
  }
}

/** Distância (em casas) entre duas casas, para a caminhada. */
export function squareDistance(from: string, to: string): number {
  const df = from.charCodeAt(0) - to.charCodeAt(0);
  const dr = Number(from[1]) - Number(to[1]);
  return Math.hypot(df, dr);
}
