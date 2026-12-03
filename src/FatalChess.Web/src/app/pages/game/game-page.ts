import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Board } from '../../board/board';
import { WEBGL_AVAILABLE } from '../../board3d/board-scene';
import { Board3d } from '../../board3d/board3d';
import { ClockView } from '../../clock/clock';
import { colorName, statusText } from '../../core/chess';
import { GameClient } from '../../core/game-client';
import { GameHub } from '../../core/game-hub';
import { Color } from '../../core/models';
import { MoveList } from '../../move-list/move-list';
import { PrefsStore } from '../../core/prefs-store';

@Component({
  selector: 'fc-game-page',
  imports: [Board, Board3d, MoveList, RouterLink, FormsModule, ClockView],
  providers: [GameClient, GameHub],
  templateUrl: './game-page.html',
  styleUrl: './game-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GamePage {
  /** Vem da rota /game/:id. */
  readonly id = input.required<string>();

  protected readonly client = inject(GameClient);
  protected readonly flipped = signal(false);
  /** No 3D em tela cheia, o painel flutua por cima do tabuleiro e pode ser recolhido. */
  protected readonly panelOpen = signal(true);
  private readonly prefsStore = inject(PrefsStore);

  protected readonly orientation = computed<Color>(() => {
    const state = this.client.state();
    const role = this.client.role();
    let base: Color = role === 'black' ? 'black' : 'white';
    if (role === 'both' && state && this.prefsStore.prefs().autoFlipLocal) base = state.sideToMove;
    if (!this.flipped()) return base;
    return base === 'white' ? 'black' : 'white';
  });

  private readonly webgl = inject(WEBGL_AVAILABLE);

  /** 3D por padrão; 2D se o jogador escolheu ou se o aparelho não tem WebGL. */
  protected readonly view = computed<'3d' | '2d'>(() => {
    if (!this.webgl) return '2d';
    return this.prefsStore.prefs().boardView ?? '3d';
  });

  protected readonly canUse3d = this.webgl;

  protected toggleView(): void {
    this.prefsStore.updatePrefs({ boardView: this.view() === '3d' ? '2d' : '3d' });
  }

  protected readonly status = computed(() => {
    const state = this.client.state();
    return state ? statusText(state) : '';
  });

  protected readonly legalMoves = computed(() => (this.client.canMove() ? this.client.state()!.legalMoves : []));

  protected readonly topColor = computed<Color>(() => (this.orientation() === 'white' ? 'black' : 'white'));
  protected readonly bottomColor = computed<Color>(() => this.orientation());

  protected readonly colorName = colorName;
  protected readonly copied = signal(false);
  protected joinNickname = this.prefsStore.nickname();

  /** O arquivo vai para o computador do jogador; o servidor só gera na hora. */
  protected readonly pgnUrl = computed(() => `/api/games/${encodeURIComponent(this.id())}/pgn`);

  protected readonly inviteLink = computed(() => `${location.origin}/game/${this.id()}`);

  /** Mostrar o convite: partida online esperando o adversário e eu sou o jogador que criou. */
  protected readonly showInvite = computed(() => {
    const state = this.client.state();
    return !!state && state.mode === 'online' && state.waitingForOpponent && this.client.isPlayer();
  });

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.client.load(id));
    });
  }

  protected join(): void {
    this.prefsStore.setNickname(this.joinNickname);
    void this.client.join(this.joinNickname);
  }

  protected async copyInvite(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.inviteLink());
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    } catch {
      this.copied.set(false);
    }
  }

  protected playerName(color: Color): string {
    const player = this.client.state()?.players[color];
    return player?.nickname ?? 'Aguardando…';
  }
}
