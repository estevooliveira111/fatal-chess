import { computed, signal } from '@angular/core';
import { PieceType } from '../core/models';
import { DuelPlan } from './duel';

/** Uma cena na fila (o estado do jogo já valeu; isto é só o que está sendo encenado). */
export interface StagedAnimation {
  kind: 'duel' | 'finisher';
  durationMs: number;
  /** Texto curto para leitores de tela ("Dama ataca Torre"). */
  label: string;
}

const NAMES: Record<PieceType, string> = {
  pawn: 'Peão',
  knight: 'Cavalo',
  bishop: 'Bispo',
  rook: 'Torre',
  queen: 'Dama',
  king: 'Rei',
};

export function stageFor(plan: DuelPlan): StagedAnimation {
  return plan.finisher
    ? { kind: 'finisher', durationMs: plan.totalMs, label: `${NAMES[plan.attacker]} executa o Rei` }
    : { kind: 'duel', durationMs: plan.totalMs, label: `${NAMES[plan.attacker]} ataca ${NAMES[plan.victim]}` };
}

type Schedule = (callback: () => void, ms: number) => () => void;

const defaultSchedule: Schedule = (callback, ms) => {
  const id = setTimeout(callback, ms);
  return () => clearTimeout(id);
};

/**
 * Fila de animações: as cenas tocam uma depois da outra. Uma posição nova sempre passa na frente
 * (o que estava tocando é encerrado), para o tabuleiro nunca ficar atrás do jogo.
 */
export class AnimationQueue {
  private readonly items = signal<readonly StagedAnimation[]>([]);
  private cancel: (() => void) | null = null;

  /** Cena tocando agora (null = nada em cena). */
  readonly current = computed<StagedAnimation | null>(() => this.items()[0] ?? null);
  readonly playing = computed(() => this.items().length > 0);

  constructor(private readonly schedule: Schedule = defaultSchedule) {}

  /** Troca o que está na fila pelas cenas da posição nova. */
  replace(stages: readonly StagedAnimation[]): void {
    this.stopTimer();
    this.items.set(stages.filter((stage) => stage.durationMs > 0));
    this.startTimer();
  }

  /** Pula tudo: a fila esvazia na hora. */
  skip(): void {
    this.stopTimer();
    this.items.set([]);
  }

  dispose(): void {
    this.stopTimer();
  }

  private startTimer(): void {
    const head = this.items()[0];
    if (!head) return;
    this.cancel = this.schedule(() => {
      this.cancel = null;
      this.items.update((items) => items.slice(1));
      this.startTimer();
    }, head.durationMs);
  }

  private stopTimer(): void {
    this.cancel?.();
    this.cancel = null;
  }
}
