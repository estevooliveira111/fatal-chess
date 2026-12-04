// Cena 3D de mentira para os testes (jsdom não tem WebGL): só registra o que o componente pediu.
import { DuelPlan } from '../combat/duel';
import { Piece } from '../core/models';
import { BoardScene, SceneHighlights } from './board-scene';

export class FakeScene implements BoardScene {
  positions: { pieces: readonly (Piece | null)[]; move: { from: string; to: string } | null; duel: DuelPlan | null }[] = [];
  finishers: { plan: DuelPlan; delayMs: number }[] = [];
  highlights: SceneHighlights | null = null;
  speed: string | null = null;
  skips = 0;
  disposed = false;
  click: (square: string) => void = () => undefined;

  setPosition(pieces: readonly (Piece | null)[], move: { from: string; to: string } | null, duel?: DuelPlan | null): void {
    this.positions.push({ pieces, move, duel: duel ?? null });
  }
  playFinisher(plan: DuelPlan, delayMs: number): void {
    this.finishers.push({ plan, delayMs });
  }
  setAnimationSpeed(speed: string): void {
    this.speed = speed;
  }
  skipAnimations(): void {
    this.skips++;
  }
  setHighlights(highlights: SceneHighlights): void {
    this.highlights = highlights;
  }
  setOrientation(): void {}
  onSquareClick(handler: (square: string) => void): void {
    this.click = handler;
  }
  dispose(): void {
    this.disposed = true;
  }

  /** O que está desenhado agora (última posição recebida). */
  get shown(): readonly (Piece | null)[] {
    return this.positions.at(-1)?.pieces ?? [];
  }
}
