import { inject, Injectable, InjectionToken } from '@angular/core';
import type { DuelPlan } from '../combat/duel';
import type { AudioEngine } from './audio-engine';

/** Cria o AudioContext (null se o navegador não tem Web Audio). Trocável nos testes. */
export const AUDIO_CONTEXT_FACTORY = new InjectionToken<() => AudioContext | null>('AUDIO_CONTEXT_FACTORY', {
  providedIn: 'root',
  factory: () => () => {
    const Ctor = globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    return Ctor ? new Ctor() : null;
  },
});

/**
 * Sons dos duelos. O motor (e as receitas) só é baixado e criado no primeiro som — quem nunca
 * vê uma captura não paga nada.
 */
@Injectable({ providedIn: 'root' })
export class CombatAudio {
  private readonly createContext = inject(AUDIO_CONTEXT_FACTORY);
  private engine: Promise<AudioEngine | null> | null = null;
  private volumes = { sfx: 0.8, music: 0.35 };
  /** Aumenta a cada "parar": sons de um duelo antigo que ainda estavam carregando não tocam. */
  private generation = 0;

  /** Toca os sons do duelo (ou da execução do rei) alinhados com a animação. Resolve quando agendou. */
  playDuel(plan: DuelPlan, delayMs = 0): Promise<void> {
    const generation = this.generation;
    return Promise.all([this.load(), import('./sfx')]).then(([engine, { duelSounds }]) => {
      if (engine && generation === this.generation) engine.schedule(duelSounds(plan), delayMs);
    });
  }

  /** Para os efeitos em andamento ("Pular" ou posição nova). */
  stop(): void {
    this.generation++;
    void this.engine?.then((engine) => engine?.stopEffects());
  }

  setVolumes(sfx: number, music: number): void {
    this.volumes = { sfx, music };
    void this.engine?.then((engine) => engine?.setVolumes(sfx, music));
  }

  /** Motor carregado (para a música, que usa o mesmo contexto). */
  load(): Promise<AudioEngine | null> {
    this.engine ??= import('./audio-engine').then(({ AudioEngine }) => {
      let context: AudioContext | null = null;
      try {
        context = this.createContext();
      } catch {
        context = null;
      }
      if (!context) return null;
      const engine = new AudioEngine(context);
      engine.setVolumes(this.volumes.sfx, this.volumes.music);
      return engine;
    });
    return this.engine;
  }
}
