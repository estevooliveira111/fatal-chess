import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Board } from '../../board/board';
import { colorName, statusText } from '../../core/chess';
import { GameClient } from '../../core/game-client';
import { Color } from '../../core/models';
import { MoveList } from '../../move-list/move-list';

@Component({
  selector: 'fc-game-page',
  imports: [Board, MoveList, RouterLink],
  providers: [GameClient],
  templateUrl: './game-page.html',
  styleUrl: './game-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GamePage {
  /** Vem da rota /game/:id. */
  readonly id = input.required<string>();

  protected readonly client = inject(GameClient);
  protected readonly flipped = signal(false);

  protected readonly orientation = computed<Color>(() => {
    const base: Color = this.client.role() === 'black' ? 'black' : 'white';
    if (!this.flipped()) return base;
    return base === 'white' ? 'black' : 'white';
  });

  protected readonly status = computed(() => {
    const state = this.client.state();
    return state ? statusText(state) : '';
  });

  protected readonly legalMoves = computed(() => (this.client.canMove() ? this.client.state()!.legalMoves : []));

  protected readonly topColor = computed<Color>(() => (this.orientation() === 'white' ? 'black' : 'white'));
  protected readonly bottomColor = computed<Color>(() => this.orientation());

  protected readonly colorName = colorName;

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.client.load(id));
    });
  }

  protected playerName(color: Color): string {
    const player = this.client.state()?.players[color];
    return player?.nickname ?? 'Aguardando…';
  }
}
