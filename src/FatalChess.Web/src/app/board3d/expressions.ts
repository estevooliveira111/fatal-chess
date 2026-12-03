/**
 * Expressões dos personagens. Só regras e números: a cena 3D aplica nas malhas do rosto.
 */
export type Expression = 'neutral' | 'proud' | 'fierce' | 'happy' | 'scared' | 'panic' | 'sad';

export type MouthShape = 'smile' | 'grin' | 'open' | 'frown' | 'flat';

export interface FacePose {
  /** Tamanho do olho (1 = normal; >1 arregalado; <1 apertado). */
  eyeScale: number;
  /** Tamanho da pupila (pupila pequena = medo). */
  pupilScale: number;
  /** Quanto a sobrancelha sobe. */
  browLift: number;
  /** Inclinação extra: positiva = preocupada (ponta de dentro sobe); negativa = brava. */
  browTilt: number;
  mouth: MouthShape;
  mouthScale: number;
  /** Altura dos pulinhos (comemorar, estar "na mão"). */
  hop: number;
  /** Velocidade dos pulinhos (ms por pulo). */
  hopMs: number;
  /** Tremedeira (medo). */
  shake: number;
  /** Inclinação do corpo para frente (+) ou para trás (−). */
  lean: number;
}

export const POSES: Record<Expression, FacePose> = {
  neutral: { eyeScale: 1, pupilScale: 1, browLift: 0, browTilt: 0, mouth: 'smile', mouthScale: 1, hop: 0, hopMs: 400, shake: 0, lean: 0 },
  proud: { eyeScale: 1.05, pupilScale: 1.1, browLift: 0.014, browTilt: 0, mouth: 'grin', mouthScale: 1.25, hop: 0.05, hopMs: 180, shake: 0, lean: -0.06 },
  fierce: { eyeScale: 0.8, pupilScale: 1.15, browLift: -0.008, browTilt: -0.55, mouth: 'grin', mouthScale: 1.2, hop: 0.03, hopMs: 140, shake: 0, lean: 0.12 },
  happy: { eyeScale: 0.7, pupilScale: 1.2, browLift: 0.018, browTilt: 0.1, mouth: 'grin', mouthScale: 1.5, hop: 0.16, hopMs: 130, shake: 0, lean: 0 },
  scared: { eyeScale: 1.4, pupilScale: 0.5, browLift: 0.02, browTilt: 0.5, mouth: 'open', mouthScale: 1.1, hop: 0, hopMs: 400, shake: 0.035, lean: -0.12 },
  panic: { eyeScale: 1.55, pupilScale: 0.4, browLift: 0.026, browTilt: 0.65, mouth: 'open', mouthScale: 1.5, hop: 0.04, hopMs: 90, shake: 0.07, lean: -0.15 },
  sad: { eyeScale: 0.85, pupilScale: 0.9, browLift: 0.006, browTilt: 0.55, mouth: 'frown', mouthScale: 1.1, hop: 0, hopMs: 400, shake: 0, lean: 0.1 },
};

export interface ExpressionContext {
  selected: string | null;
  /** Casas com peça que a peça selecionada pode capturar. */
  threatened: ReadonlySet<string>;
  /** Casa do rei em xeque. */
  check: string | null;
  /** Peça que acabou de jogar (comemorando). */
  celebrating: string | null;
}

/** Qual cara a peça desta casa deve fazer agora. Mais urgente primeiro. */
export function expressionFor(square: string, context: ExpressionContext): Expression {
  if (square === context.check) return 'panic';
  if (square === context.celebrating) return 'happy';
  if (square === context.selected) return context.threatened.size > 0 ? 'fierce' : 'proud';
  if (context.threatened.has(square)) return 'scared';
  return 'neutral';
}

/** Mistura duas poses (t = 0 → a, t = 1 → b). A boca troca na metade do caminho. */
export function blendPose(a: FacePose, b: FacePose, t: number): FacePose {
  const mix = (x: number, y: number) => x + (y - x) * t;
  return {
    eyeScale: mix(a.eyeScale, b.eyeScale),
    pupilScale: mix(a.pupilScale, b.pupilScale),
    browLift: mix(a.browLift, b.browLift),
    browTilt: mix(a.browTilt, b.browTilt),
    mouth: t < 0.5 ? a.mouth : b.mouth,
    mouthScale: mix(a.mouthScale, b.mouthScale),
    hop: mix(a.hop, b.hop),
    hopMs: mix(a.hopMs, b.hopMs),
    shake: mix(a.shake, b.shake),
    lean: mix(a.lean, b.lean),
  };
}

/** Pupilas passeando quando a peça está parada (cada peça no seu ritmo). */
export function idleGaze(time: number, seed: number): { x: number; y: number } {
  const slow = time / 1000 + seed;
  // Olha para um lado, para, olha para o outro: soma de senos com períodos diferentes.
  const x = Math.sin(slow * 0.7) * 0.6 + Math.sin(slow * 1.9) * 0.25;
  const y = Math.sin(slow * 0.5 + 1.3) * 0.3;
  return { x: clamp(x, -1, 1), y: clamp(y, -1, 1) };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
