import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  untracked,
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
import { CombatAudio } from '../audio/combat-audio';
import { AnimationQueue, stageFor, StagedAnimation } from '../combat/animation-queue';
import { DuelPlan, planDuel, planFinisher } from '../combat/duel';
import { AnimationSpeed, squareDistance, walkDuration } from '../combat/motion';
import { Color, Piece, PieceType } from '../core/models';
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
  /** Último lance do servidor. Com `piece`/`captured`, a captura vira duelo. */
  readonly lastMove = input<BoardMove | null>(null);
  readonly animationSpeed = input<AnimationSpeed>('full');
  /** Sangue e desmembramento (desligado: nocaute com faíscas e poeira). */
  readonly blood = input(true);
  /** A posição é xeque-mate: depois do lance, o rei é executado. */
  readonly checkmate = input(false);
  readonly checkSquare = input<string | null>(null);
  readonly interactive = input(true);

  readonly move = output<string>();

  protected readonly selected = signal<string | null>(null);
  protected readonly pendingPromotion = signal<{ from: string; to: string; color: Color } | null>(null);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  protected readonly promotionChoices = PROMOTION_CHOICES;
  protected readonly glyph = pieceGlyph;

  /** O que está sendo encenado agora (o estado do jogo já valeu). */
  protected readonly queue = new AnimationQueue();

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly createScene = inject(BOARD_SCENE_FACTORY);
  private readonly audio = inject(CombatAudio);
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
      this.queue.dispose();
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
    // O estado já valeu: a cena só encena o que aconteceu.
    let previousFen: string | null = null;
    let previousPieces: (Piece | null)[] | null = null;
    effect(() => {
      const fen = this.fen();
      const scene = this.scene();
      const pieces = this.pieces();
      this.selected.set(null);
      this.pendingPromotion.set(null);
      if (!scene) return;
      const move = previousFen !== null && previousFen !== fen ? this.lastMove() : null;
      untracked(() => {
        const speed = this.animationSpeed();
        const blood = this.blood();
        const duel = move ? duelFor(move, previousPieces, speed, blood) : null;
        scene.setPosition(pieces, move && speed !== 'off' ? move : null, duel);
        if (move) this.audio.stop();
        if (duel) void this.audio.playDuel(duel);
        const stages: StagedAnimation[] = duel ? [stageFor(duel)] : [];

        // Xeque-mate: quem deu o mate executa o rei depois de terminar o próprio lance.
        const king = this.checkSquare();
        const mater = move ? pieces[squareIndex(move.to)] : null;
        if (move && mater && king && this.checkmate()) {
          const finisher = planFinisher({ square: move.to, piece: mater.type }, king, speed, blood);
          const delay = duel?.totalMs ?? walkDuration(mater.type, squareDistance(move.from, move.to), speed);
          if (finisher) {
            scene.playFinisher(finisher, delay);
            void this.audio.playDuel(finisher, delay);
            const stage = stageFor(finisher);
            stages.push(duel ? stage : { ...stage, durationMs: delay + stage.durationMs });
          }
        }
        // Posição nova passa na frente: a fila troca pelo que esta posição vai encenar.
        this.queue.replace(stages);
      });
      previousFen = fen;
      previousPieces = pieces;
    });

    effect(() => {
      this.scene()?.setOrientation(this.orientation());
    });

    effect(() => {
      this.scene()?.setAnimationSpeed(this.animationSpeed());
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

  /** Pula a cena em andamento: o tabuleiro vai direto para a posição atual. */
  skipAnimation(): void {
    this.scene()?.skipAnimations();
    this.audio.stop();
    this.queue.skip();
  }

  /** Clique numa casa: seleciona a peça, joga para uma casa de destino ou desmarca. */
  clickSquare(square: string): void {
    if (!this.interactive() || this.pendingPromotion()) return;
    // Jogar durante uma cena pula a cena: o tempo da animação não prende ninguém.
    if (this.queue.playing()) this.skipAnimation();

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

export interface BoardMove {
  from: string;
  to: string;
  piece?: PieceType;
  captured?: PieceType | null;
}

/** Duelo da captura (se houve). En passant: o destino estava vazio antes do lance. */
function duelFor(move: BoardMove, before: readonly (Piece | null)[] | null, speed: AnimationSpeed, blood: boolean): DuelPlan | null {
  if (!move.piece || !move.captured) return null;
  const enPassant = move.piece === 'pawn' && !!before && before[squareIndex(move.to)] === null;
  return planDuel({ from: move.from, to: move.to, piece: move.piece, captured: move.captured, enPassant }, speed, blood);
}
