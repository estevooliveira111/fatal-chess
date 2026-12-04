import { InjectionToken } from '@angular/core';
import { DuelPlan } from '../combat/duel';
import { AnimationSpeed } from '../combat/motion';
import { Color, Piece } from '../core/models';

export interface SceneHighlights {
  selected: string | null;
  targets: ReadonlySet<string>;
  lastMove: { from: string; to: string } | null;
  check: string | null;
}

/** O que o componente precisa de uma cena 3D. A implementação real usa Three.js (WebGL). */
export interface BoardScene {
  /**
   * Mostra a posição (o estado já valeu; a cena só encena). Se `move` for informado, a peça anda
   * da origem ao destino; se `duel` vier junto, a captura vira um duelo animado.
   * Uma posição nova termina na hora qualquer animação anterior (o tabuleiro nunca fica para trás).
   */
  setPosition(pieces: readonly (Piece | null)[], move: { from: string; to: string } | null, duel?: DuelPlan | null): void;
  /**
   * Xeque-mate: depois de `delayMs` (o lance do mate terminar), a peça que deu o mate executa
   * o rei. O estado do jogo não muda — é só a encenação final.
   */
  playFinisher(plan: DuelPlan, delayMs: number): void;
  /** Velocidade das caminhadas (rápidas encurtam; os duelos já vêm com o tempo certo no plano). */
  setAnimationSpeed(speed: AnimationSpeed): void;
  /** Termina na hora todas as animações em andamento (botão "Pular"). */
  skipAnimations(): void;
  setHighlights(highlights: SceneHighlights): void;
  setOrientation(orientation: Color): void;
  /** Clique/toque numa casa (ou numa peça sobre ela). Arrastar gira a câmera, não conta como clique. */
  onSquareClick(handler: (square: string) => void): void;
  dispose(): void;
}

export type BoardSceneFactory = (canvas: HTMLCanvasElement) => Promise<BoardScene>;

/** Trocável nos testes (jsdom não tem WebGL). */
export const BOARD_SCENE_FACTORY = new InjectionToken<BoardSceneFactory>('BOARD_SCENE_FACTORY', {
  providedIn: 'root',
  // Three.js só é baixado quando o tabuleiro 3D aparece (chunk separado).
  factory: () => async (canvas) => {
    const { ThreeBoardScene } = await import('./three-board-scene');
    return new ThreeBoardScene(canvas);
  },
});

/** O navegador consegue desenhar em 3D? */
export function isWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

/** Injetável para os testes poderem simular um aparelho com/sem WebGL. */
export const WEBGL_AVAILABLE = new InjectionToken<boolean>('WEBGL_AVAILABLE', {
  providedIn: 'root',
  factory: isWebGLAvailable,
});
