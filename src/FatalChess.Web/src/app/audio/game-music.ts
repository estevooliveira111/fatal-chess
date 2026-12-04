import { inject, Injectable } from '@angular/core';
import { CombatAudio } from './combat-audio';
import type { JingleKind } from './result-jingle';
import type { MusicPlayer } from './music-player';

/**
 * Trilha de fundo da partida e temas do fim. Usa o mesmo motor dos efeitos (carregado sob
 * demanda) e só começa a tocar depois de um toque/clique (regra dos navegadores).
 */
@Injectable({ providedIn: 'root' })
export class GameMusic {
  private readonly audio = inject(CombatAudio);
  private player: Promise<MusicPlayer | null> | null = null;
  /** O que foi pedido por último (pedidos podem chegar antes do motor carregar). */
  private wanted: 'playing' | 'stopped' | JingleKind = 'stopped';

  start(): void {
    this.wanted = 'playing';
    void this.load().then((player) => {
      if (player && this.wanted === 'playing') player.start();
    });
  }

  stop(): void {
    this.wanted = 'stopped';
    void this.player?.then((player) => player?.stop());
  }

  playJingle(kind: JingleKind): void {
    this.wanted = kind;
    void this.load().then((player) => {
      if (player && this.wanted === kind) player.playJingle(kind);
    });
  }

  private load(): Promise<MusicPlayer | null> {
    this.player ??= Promise.all([this.audio.load(), import('./music-player')]).then(([engine, { MusicPlayer }]) => {
      if (!engine) return null;
      // Navegadores só liberam o som depois de um gesto: o primeiro toque destrava.
      if (typeof document !== 'undefined') {
        document.addEventListener('pointerdown', () => void engine.context.resume?.().catch(() => undefined), { once: true });
      }
      return new MusicPlayer(engine);
    });
    return this.player;
  }
}
