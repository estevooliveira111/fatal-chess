import { PieceType } from '../core/models';
import type { AttackStyle, DuelPlan } from '../combat/duel';

/**
 * Efeitos sonoros sintetizados (Web Audio): nada de arquivo de som de terceiros. Cada som é uma
 * receita de camadas — ruído filtrado (golpes, sangue, poeira) e osciladores (metal, magia,
 * gritos). Só dados: o motor de áudio transforma em nós do Web Audio.
 */
export type Wave = 'sine' | 'square' | 'sawtooth' | 'triangle';

export interface SoundLayer {
  source: 'noise' | Wave;
  /** Início (ms) dentro do som. */
  at: number;
  /** Duração (ms). */
  ms: number;
  /** Volume no pico (0…1). */
  gain: number;
  /** Frequência no começo e no fim (Hz). No ruído, é o corte do filtro. */
  from: number;
  to: number;
  filter?: 'lowpass' | 'highpass' | 'bandpass';
  /** Tremor na altura (grito, relincho). */
  vibrato?: { rate: number; depth: number };
}

export interface Sound {
  name: string;
  layers: SoundLayer[];
}

/** Golpe de cada estilo (o "swing" da arma), começando no início do golpe. */
export function strikeSound(style: AttackStyle): Sound {
  switch (style) {
    case 'thrust':
      return {
        name: 'estocada',
        layers: [
          { source: 'noise', at: 0, ms: 140, gain: 0.5, from: 1200, to: 3500, filter: 'bandpass' },
          { source: 'triangle', at: 60, ms: 160, gain: 0.25, from: 1400, to: 1300 },
        ],
      };
    case 'smash':
      return {
        name: 'maçada',
        layers: [
          { source: 'noise', at: 0, ms: 220, gain: 0.45, from: 400, to: 1400, filter: 'bandpass' },
          { source: 'sine', at: 90, ms: 320, gain: 0.9, from: 130, to: 38 },
          { source: 'noise', at: 100, ms: 260, gain: 0.6, from: 900, to: 200, filter: 'lowpass' },
        ],
      };
    case 'charge':
      return {
        name: 'investida',
        // Galope (três batidas) e a lança cortando o ar.
        layers: [
          ...[0, 85, 170].map((at): SoundLayer => ({ source: 'noise', at, ms: 70, gain: 0.55, from: 500, to: 200, filter: 'lowpass' })),
          { source: 'noise', at: 150, ms: 180, gain: 0.45, from: 1500, to: 4000, filter: 'bandpass' },
        ],
      };
    case 'spell':
      return {
        name: 'bola de fogo',
        layers: [
          { source: 'sine', at: 0, ms: 420, gain: 0.35, from: 220, to: 880, vibrato: { rate: 14, depth: 25 } },
          { source: 'noise', at: 0, ms: 460, gain: 0.35, from: 2500, to: 600, filter: 'highpass' },
          { source: 'sawtooth', at: 30, ms: 300, gain: 0.12, from: 110, to: 330 },
        ],
      };
    case 'combo':
      return {
        name: 'combo de espada',
        layers: [0, 150, 300].flatMap((at): SoundLayer[] => [
          { source: 'noise', at, ms: 110, gain: 0.45, from: 2500, to: 5000, filter: 'highpass' },
          { source: 'triangle', at: at + 50, ms: 220, gain: 0.22, from: 2200, to: 2100 },
        ]),
      };
    case 'cleave':
      return {
        name: 'machadada',
        layers: [
          { source: 'noise', at: 0, ms: 260, gain: 0.5, from: 600, to: 2600, filter: 'bandpass' },
          { source: 'sine', at: 130, ms: 260, gain: 0.8, from: 180, to: 55 },
          { source: 'noise', at: 130, ms: 120, gain: 0.7, from: 3000, to: 800, filter: 'lowpass' },
        ],
      };
  }
}

/** Impacto do golpe: carne (com sangue) ou metal e faíscas (sem sangue). */
export function impactSound(blood: boolean, heavy = false): Sound {
  return blood
    ? {
        name: 'impacto com sangue',
        layers: [
          { source: 'noise', at: 0, ms: heavy ? 260 : 170, gain: 0.8, from: 1100, to: 250, filter: 'lowpass' },
          { source: 'sine', at: 0, ms: 140, gain: 0.45, from: 160, to: 60 },
          { source: 'noise', at: 40, ms: 200, gain: 0.25, from: 600, to: 300, filter: 'bandpass' },
        ],
      }
    : {
        name: 'impacto de metal',
        layers: [
          { source: 'square', at: 0, ms: 200, gain: 0.18, from: 1900, to: 1750 },
          { source: 'triangle', at: 0, ms: 380, gain: 0.25, from: 3100, to: 3000 },
          { source: 'noise', at: 0, ms: 60, gain: 0.4, from: 6000, to: 3000, filter: 'highpass' },
        ],
      };
}

/** Voz de cada personagem: tom do grito (Hz) e quanto treme. */
export const VOICES: Record<PieceType, { pitch: number; wave: Wave; vibrato: number }> = {
  pawn: { pitch: 520, wave: 'sawtooth', vibrato: 6 }, // soldado: grito agudo
  knight: { pitch: 760, wave: 'sawtooth', vibrato: 18 }, // cavalo: relincho tremido
  bishop: { pitch: 430, wave: 'triangle', vibrato: 9 }, // feiticeiro: lamento
  rook: { pitch: 150, wave: 'square', vibrato: 3 }, // golem: ronco de pedra
  queen: { pitch: 640, wave: 'sawtooth', vibrato: 11 }, // guerreira: berro
  king: { pitch: 240, wave: 'sawtooth', vibrato: 7 }, // monarca: urro
};

/** Morte de cada personagem. Sem sangue: "bonk" e assobio de queda, sem grito de dor. */
export function deathSound(victim: PieceType, blood: boolean): Sound {
  const voice = VOICES[victim];
  if (!blood) {
    return {
      name: 'nocaute',
      layers: [
        { source: 'sine', at: 0, ms: 160, gain: 0.5, from: 700, to: 320 },
        { source: 'sine', at: 120, ms: 520, gain: 0.25, from: voice.pitch * 2, to: voice.pitch * 0.7 },
        { source: 'noise', at: 560, ms: 160, gain: 0.35, from: 500, to: 200, filter: 'lowpass' },
      ],
    };
  }
  const layers: SoundLayer[] = [
    // O grito cai de tom enquanto o personagem morre.
    { source: voice.wave, at: 0, ms: 620, gain: 0.28, from: voice.pitch, to: voice.pitch * 0.45, vibrato: { rate: 9, depth: voice.vibrato }, filter: 'lowpass' },
    { source: 'noise', at: 380, ms: 240, gain: 0.45, from: 700, to: 180, filter: 'lowpass' },
  ];
  // O golem desmorona: pedras rolando.
  if (victim === 'rook') {
    for (let i = 0; i < 5; i++) layers.push({ source: 'noise', at: 200 + i * 90, ms: 80, gain: 0.4, from: 900, to: 300, filter: 'bandpass' });
  }
  return { name: `morte do ${victim}`, layers };
}

/** Quando (ms desde o início do duelo) cada som do duelo toca. */
export interface TimedSound {
  at: number;
  sound: Sound;
}

/** Trilha sonora de um duelo, alinhada com a animação. */
export function duelSounds(plan: DuelPlan): TimedSound[] {
  const strikeStart = plan.approachMs + plan.windupMs;
  const heavy = plan.style === 'smash' || plan.style === 'cleave' || plan.style === 'charge';
  const sounds: TimedSound[] = [];
  // A guerreira já tem os três golpes no mesmo som; os outros repetem o golpe a cada acerto.
  const swings = plan.style === 'combo' ? 1 : plan.hits;
  for (let i = 0; i < swings; i++) sounds.push({ at: strikeStart + i * plan.strikeMs, sound: strikeSound(plan.style) });
  for (const at of plan.impacts) sounds.push({ at, sound: impactSound(plan.blood, heavy) });
  sounds.push({ at: plan.deathStart, sound: deathSound(plan.victim, plan.blood) });
  return sounds.sort((a, b) => a.at - b.at);
}

/** Duração total de um som (ms). */
export function soundLength(sound: Sound): number {
  return Math.max(0, ...sound.layers.map((layer) => layer.at + layer.ms));
}
