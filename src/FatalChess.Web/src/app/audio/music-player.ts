import { AudioEngine } from './audio-engine';
import { BAR, jingle, JingleKind, musicBar, notesToSound } from './music';

export interface Timers {
  setInterval(callback: () => void, ms: number): unknown;
  clearInterval(id: unknown): void;
}

const browserTimers: Timers = {
  setInterval: (callback, ms) => setInterval(callback, ms),
  clearInterval: (id) => clearInterval(id as ReturnType<typeof setInterval>),
};

/** Segundos de música agendados à frente (o navegador pode atrasar timers em segundo plano). */
const LOOKAHEAD = 1.2;

/** Toca a trilha em ciclo, compasso a compasso, e os temas do fim da partida. */
export class MusicPlayer {
  private timer: unknown = null;
  private nextBar = 0;
  private nextBarTime = 0;

  constructor(
    private readonly engine: AudioEngine,
    private readonly timers: Timers = browserTimers,
  ) {}

  get playing(): boolean {
    return this.timer !== null;
  }

  start(): void {
    if (this.timer !== null) return;
    this.nextBar = 0;
    this.nextBarTime = this.engine.context.currentTime + 0.1;
    this.fill();
    this.timer = this.timers.setInterval(() => this.fill(), 250);
  }

  stop(): void {
    if (this.timer !== null) this.timers.clearInterval(this.timer);
    this.timer = null;
    this.engine.stopMusic();
  }

  /** Para o ciclo e toca o tema do fim (vitória, derrota ou empate). */
  playJingle(kind: JingleKind): void {
    this.stop();
    this.engine.playMusic(notesToSound(jingle(kind), kind), this.engine.context.currentTime + 0.05);
  }

  private fill(): void {
    const horizon = this.engine.context.currentTime + LOOKAHEAD;
    while (this.nextBarTime < horizon) {
      this.engine.playMusic(notesToSound(musicBar(this.nextBar)), this.nextBarTime);
      this.nextBar++;
      this.nextBarTime += BAR;
    }
  }
}
