import { ChangeDetectionStrategy, Component, computed, effect, ElementRef, input, output, signal, viewChild } from '@angular/core';
import { parseFenBoard, pieceGlyph, pieceName, squareIndex, squareName } from '../core/chess';
import { Color, Piece, PieceType } from '../core/models';

interface BoardSquare {
  name: string;
  x: number;
  y: number;
  light: boolean;
  piece: Piece | null;
  label: string;
}

const PROMOTION_CHOICES: { type: PieceType; letter: string; label: string }[] = [
  { type: 'queen', letter: 'q', label: 'Dama' },
  { type: 'rook', letter: 'r', label: 'Torre' },
  { type: 'bishop', letter: 'b', label: 'Bispo' },
  { type: 'knight', letter: 'n', label: 'Cavalo' },
];

/**
 * Tabuleiro em SVG. Não conhece as regras: recebe do servidor a lista de lances legais (UCI)
 * e emite o lance escolhido (UCI) por clique-clique ou arrastar e soltar.
 */
@Component({
  selector: 'fc-board',
  templateUrl: './board.html',
  styleUrl: './board.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Board {
  readonly fen = input.required<string>();
  readonly orientation = input<Color>('white');
  readonly legalMoves = input<readonly string[]>([]);
  readonly lastMove = input<{ from: string; to: string } | null>(null);
  readonly checkSquare = input<string | null>(null);
  readonly interactive = input(true);

  readonly move = output<string>();

  protected readonly selected = signal<string | null>(null);
  protected readonly pendingPromotion = signal<{ from: string; to: string; color: Color } | null>(null);
  protected readonly drag = signal<{ from: string; x: number; y: number } | null>(null);
  protected readonly promotionChoices = PROMOTION_CHOICES;
  protected readonly glyph = pieceGlyph;

  private readonly svg = viewChild.required<ElementRef<SVGSVGElement>>('svg');
  private selectedBeforePointerDown: string | null = null;

  private readonly pieces = computed(() => parseFenBoard(this.fen()));

  protected readonly squares = computed<BoardSquare[]>(() => {
    const pieces = this.pieces();
    const flipped = this.orientation() === 'black';
    const list: BoardSquare[] = [];
    for (let index = 0; index < 64; index++) {
      const file = index % 8;
      const rank = Math.floor(index / 8);
      const piece = pieces[index];
      const name = squareName(index);
      list.push({
        name,
        x: flipped ? 7 - file : file,
        y: flipped ? rank : 7 - rank,
        light: (file + rank) % 2 === 1,
        piece,
        label: piece ? `${name}, ${pieceName(piece)}` : name,
      });
    }
    return list;
  });

  protected readonly fileLabels = computed(() =>
    this.orientation() === 'black' ? [...'hgfedcba'] : [...'abcdefgh'],
  );

  protected readonly rankLabels = computed(() =>
    this.orientation() === 'black' ? [...'12345678'] : [...'87654321'],
  );

  /** Casas de destino do lance selecionado. */
  protected readonly targets = computed(() => {
    const from = this.selected();
    if (!from) return new Set<string>();
    return new Set(this.legalMoves().filter((m) => m.startsWith(from)).map((m) => m.slice(2, 4)));
  });

  constructor() {
    // Posição nova (lance do adversário, etc.) → limpa seleção pendente.
    effect(() => {
      this.fen();
      this.selected.set(null);
      this.pendingPromotion.set(null);
      this.drag.set(null);
    });
  }

  protected isSelectable(square: string): boolean {
    return this.interactive() && this.legalMoves().some((m) => m.startsWith(square));
  }

  protected onPointerDown(event: PointerEvent, square: string): void {
    if (!this.interactive() || this.pendingPromotion()) return;
    event.preventDefault();

    const from = this.selected();
    if (from && from !== square && this.targets().has(square)) {
      this.tryMove(from, square);
      return;
    }

    if (this.isSelectable(square)) {
      this.selectedBeforePointerDown = from;
      this.selected.set(square);
      const point = this.toBoardPoint(event);
      this.drag.set({ from: square, x: point.x, y: point.y });
      try {
        (event.target as Element | null)?.setPointerCapture?.(event.pointerId);
      } catch {
        // Alguns navegadores/ambientes de teste não suportam captura; o arrasto continua funcionando no SVG.
      }
    } else {
      this.selected.set(null);
    }
  }

  protected onPointerMove(event: PointerEvent): void {
    const current = this.drag();
    if (!current) return;
    const point = this.toBoardPoint(event);
    this.drag.set({ ...current, x: point.x, y: point.y });
  }

  protected onPointerUp(event: PointerEvent): void {
    const current = this.drag();
    if (!current) return;
    this.drag.set(null);

    const target = this.squareAt(this.toBoardPoint(event));
    if (target && target !== current.from && this.targets().has(target)) {
      this.tryMove(current.from, target);
    } else if (target === current.from && this.selectedBeforePointerDown === current.from) {
      // Clicou de novo na peça já selecionada: desmarca.
      this.selected.set(null);
    }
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

  /** Converte coordenadas da tela para o sistema 0..8 do SVG. */
  private toBoardPoint(event: PointerEvent): { x: number; y: number } {
    const rect = this.svg().nativeElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: -1, y: -1 };
    return {
      x: ((event.clientX - rect.left) / rect.width) * 8,
      y: ((event.clientY - rect.top) / rect.height) * 8,
    };
  }

  private squareAt(point: { x: number; y: number }): string | null {
    const col = Math.floor(point.x);
    const row = Math.floor(point.y);
    if (col < 0 || col > 7 || row < 0 || row > 7) return null;
    return this.squares().find((s) => s.x === col && s.y === row)?.name ?? null;
  }
}
