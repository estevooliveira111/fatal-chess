import { Color, GameResult } from '../core/models';
import { Sound, SoundLayer } from './sfx';

/**
 * Trilha original do Fatal Chess, composta em código: marcha sombria em Ré menor
 * (i – VI – iv – V) com baixo, acordes, arpejo e tambor de guerra. Mais os temas de
 * vitória, derrota e empate. Só notas: o tocador transforma em som.
 */
export const BPM = 84;
export const BEAT = 60 / BPM;
/** Compasso 4/4 (segundos). */
export const BAR = BEAT * 4;

/** Nota MIDI → Hz (A4 = 69 = 440 Hz). */
export function hz(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

/** Ré menor natural (as notas que a trilha pode usar) + Dó# da dominante (Lá maior). */
export const SCALE = new Set([2, 4, 5, 7, 9, 10, 0, 1]);

/** Acordes do ciclo (notas MIDI, da fundamental para cima). */
export const PROGRESSION: readonly (readonly number[])[] = [
  [50, 53, 57], // Ré menor
  [46, 50, 53], // Si♭ maior
  [43, 46, 50], // Sol menor
  [45, 49, 52], // Lá maior (dominante, puxa de volta para Ré)
];

export interface MusicNote {
  /** Segundos desde o início do compasso. */
  at: number;
  midi: number;
  /** Duração (s). */
  dur: number;
  voice: 'bass' | 'pad' | 'arp' | 'drum';
}

/** Notas do compasso `bar` do ciclo (repete a cada 4 compassos). */
export function musicBar(bar: number): MusicNote[] {
  const chord = PROGRESSION[((bar % 4) + 4) % 4];
  const root = chord[0];
  const notes: MusicNote[] = [
    // Baixo: fundamental em mínimas, uma oitava abaixo.
    { at: 0, midi: root - 12, dur: BEAT * 2, voice: 'bass' },
    { at: BEAT * 2, midi: root - 12, dur: BEAT * 2, voice: 'bass' },
    // Acorde sustentado.
    ...chord.map((midi): MusicNote => ({ at: 0, midi: midi + 12, dur: BAR, voice: 'pad' })),
  ];
  // Arpejo em colcheias, subindo e descendo pelo acorde.
  const pattern = [0, 1, 2, 1, 0, 1, 2, 3];
  pattern.forEach((step, i) => {
    const midi = step === 3 ? chord[0] + 12 : chord[step];
    notes.push({ at: (i * BEAT) / 2, midi: midi + 24, dur: BEAT / 2, voice: 'arp' });
  });
  // Tambor de guerra nos tempos 1 e 3 (e um repique no fim do ciclo).
  notes.push({ at: 0, midi: 0, dur: 0.25, voice: 'drum' }, { at: BEAT * 2, midi: 0, dur: 0.25, voice: 'drum' });
  if (bar % 4 === 3) notes.push({ at: BEAT * 3.5, midi: 0, dur: 0.18, voice: 'drum' });
  return notes;
}

/** Converte notas em som (camadas) para o motor de áudio. */
export function notesToSound(notes: readonly MusicNote[], name = 'música'): Sound {
  const layers = notes.map((note): SoundLayer => {
    const ms = note.dur * 1000;
    const at = note.at * 1000;
    switch (note.voice) {
      case 'bass':
        return { source: 'sawtooth', at, ms, gain: 0.22, from: hz(note.midi), to: hz(note.midi), filter: 'lowpass' };
      case 'pad':
        return { source: 'triangle', at, ms, gain: 0.07, from: hz(note.midi), to: hz(note.midi), vibrato: { rate: 4.5, depth: 2 } };
      case 'arp':
        return { source: 'sine', at, ms: ms * 0.9, gain: 0.09, from: hz(note.midi), to: hz(note.midi) };
      case 'drum':
        return { source: 'noise', at, ms, gain: 0.5, from: 220, to: 60, filter: 'lowpass' };
    }
  });
  return { name, layers };
}

export type JingleKind = 'victory' | 'defeat' | 'draw';

/** Tema do fim da partida. */
export function jingle(kind: JingleKind): MusicNote[] {
  const q = BEAT / 2;
  switch (kind) {
    // Fanfarra em Ré maior subindo até a oitava, com acorde final.
    case 'victory':
      return [
        ...[62, 66, 69, 74].map((midi, i): MusicNote => ({ at: i * q, midi, dur: q * 0.95, voice: 'arp' })),
        ...[62, 66, 69, 74].map((midi): MusicNote => ({ at: 4 * q, midi, dur: BEAT * 3, voice: 'pad' })),
        { at: 4 * q, midi: 38, dur: BEAT * 3, voice: 'bass' },
        { at: 4 * q, midi: 0, dur: 0.3, voice: 'drum' },
      ];
    // Ré menor descendo devagar até o grave.
    case 'defeat':
      return [
        ...[69, 65, 62, 57].map((midi, i): MusicNote => ({ at: i * BEAT, midi, dur: BEAT * 0.95, voice: 'arp' })),
        ...[50, 53, 57].map((midi): MusicNote => ({ at: 4 * BEAT, midi, dur: BEAT * 3, voice: 'pad' })),
        { at: 4 * BEAT, midi: 26, dur: BEAT * 3, voice: 'bass' },
      ];
    // Suspenso: dois acordes sem resolver.
    case 'draw':
      return [
        ...[57, 62, 64].map((midi): MusicNote => ({ at: 0, midi, dur: BEAT * 2, voice: 'pad' })),
        ...[57, 62, 66].map((midi): MusicNote => ({ at: BEAT * 2, midi, dur: BEAT * 3, voice: 'pad' })),
        { at: 0, midi: 38, dur: BEAT * 5, voice: 'bass' },
      ];
  }
}

/**
 * Qual tema tocar no fim, do ponto de vista de quem está jogando. No modo local (os dois no
 * mesmo aparelho) quem ganhou sempre está ali: vitória.
 */
export function resultJingle(result: GameResult, role: Color | 'both' | null): JingleKind | null {
  if (result === 'ongoing') return null;
  if (result === 'draw') return 'draw';
  if (role === 'both' || role === null) return 'victory';
  const winner: Color = result === 'whiteWins' ? 'white' : 'black';
  return winner === role ? 'victory' : 'defeat';
}
