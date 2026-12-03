import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { parseFenBoard, pieceGlyph, squareIndex } from '../core/chess';
import { Color, PieceType } from '../core/models';
import { BOARD_SCENE_FACTORY, BoardScene } from './board-scene';

const PROMOTION_CHOICES: { type: PieceType; letter: string; label: string }[] = [
  { type: 'queen', letter: 'q', label: 'Dama' },
  { type: 'rook', letter: 'r', label: 'Torre' },
  { type: 'bishop', letter: 'b', label: 'Bispo' },
  { type: 'knight', letter: 'n', label: 'Cavalo' },
];

/**
 * Tabuleiro 3D (Three.js). Mesma interface do tabuleiro 2D: recebe a posição e os lances legais
 * do servidor e emite o lance escolhido em UCI. Toque/clique escolhe; arrastar gira a câmera.
 */
@Component({
  selector: 'fc-board-3d',
  templateUrl: './board3d.html',
  styleUrl: './board3d.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Board3d {
  readonly fen = input.required<string>();
  readonly orientation = input<Color>('white');
  readonly legalMoves = input<readonly string[]>([]);
  readonly lastMove = input<{ from: string; to: string } | null>(null);
  readonly checkSquare = input<string | null>(null);
  readonly interactive = input(true);

  readonly move = output<string>();

  protected readonly selected = signal<string | null>(null);
  protected readonly pendingPromotion = signal<{ from: string; to: string; color: Color } | null>(null);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  protected readonly promotionChoices = PROMOTION_CHOICES;
  protected readonly glyph = pieceGlyph;

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly createScene = inject(BOARD_SCENE_FACTORY);
  private readonly scene = signal<BoardScene | null>(null);
  private readonly pieces = computed(() => parseFenBoard(this.fen()));

  /** Casas de destino da peça selecionada. */
  protected readonly targets = computed(() => {
    const from = this.selected();
    if (!from) return new Set<string>();
    return new Set(this.legalMoves().filter((m) => m.startsWith(from)).map((m) => m.slice(2, 4)));
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    let destroyed = false;
    destroyRef.onDestroy(() => {
      destroyed = true;
      this.scene()?.dispose();
    });

    afterNextRender(() => {
      this.createScene(this.canvas().nativeElement).then(
        (scene) => {
          if (destroyed) {
            scene.dispose();
            return;
          }
          scene.onSquareClick((square) => this.clickSquare(square));
          this.scene.set(scene);
          this.loading.set(false);
        },
        () => {
          this.loading.set(false);
          this.failed.set(true);
        },
      );
    });

    // Posição nova → limpa a seleção e desenha (com animação do último lance).
    let previousFen: string | null = null;
    effect(() => {
      const fen = this.fen();
      const scene = this.scene();
      this.selected.set(null);
      this.pendingPromotion.set(null);
      if (!scene) return;
      const animate = previousFen !== null && previousFen !== fen ? this.lastMove() : null;
      previousFen = fen;
      scene.setPosition(this.pieces(), animate);
    });

    effect(() => {
      this.scene()?.setOrientation(this.orientation());
    });

    effect(() => {
      this.scene()?.setHighlights({
        selected: this.selected(),
        targets: this.targets(),
        lastMove: this.lastMove(),
        check: this.checkSquare(),
      });
    });
  }

  /** Clique numa casa: seleciona a peça, joga para uma casa de destino ou desmarca. */
  clickSquare(square: string): void {
    if (!this.interactive() || this.pendingPromotion()) return;

    const from = this.selected();
    if (from && from !== square && this.targets().has(square)) {
      this.tryMove(from, square);
      return;
    }
    if (from === square) {
      this.selected.set(null);
      return;
    }
    this.selected.set(this.legalMoves().some((m) => m.startsWith(square)) ? square : null);
  }

  protected choosePromotion(letter: string): void {
    const pending = this.pendingPromotion();
    if (!pending) return;
    this.pendingPromotion.set(null);
    this.selected.set(null);
    this.move.emit(pending.from + pending.to + letter);
  }

  protected cancelPromotion(): void {
    this.pendingPromotion.set(null);
    this.selected.set(null);
  }

  private tryMove(from: string, to: string): void {
    const candidates = this.legalMoves().filter((m) => m.startsWith(from + to));
    if (candidates.length === 0) return;
    if (candidates.some((m) => m.length === 5)) {
      const piece = this.pieces()[squareIndex(from)];
      this.pendingPromotion.set({ from, to, color: piece?.color ?? 'white' });
      return;
    }
    this.selected.set(null);
    this.move.emit(candidates[0]);
  }
}
