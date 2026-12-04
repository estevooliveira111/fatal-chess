import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CombatAudio } from '../../audio/combat-audio';
import { GameMusic } from '../../audio/game-music';
import { resultJingle } from '../../audio/result-jingle';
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
import { CombatSettings } from '../../settings/combat-settings';

@Component({
  selector: 'fc-game-page',
  imports: [Board, Board3d, MoveList, RouterLink, ClockView, CombatSettings],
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
  protected readonly prefsStore = inject(PrefsStore);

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
  /** Convite secreto de uso único: o id da partida não aparece no link. */
  protected readonly inviteLink = computed(() => {
    const code = this.client.state()?.inviteCode;
    return code ? `${location.origin}/convite/${code}` : '';
  });

  /** Mostrar o convite: partida online esperando o adversário (só o criador recebe o código). */
  protected readonly showInvite = computed(() => {
    const state = this.client.state();
    return !!state && state.mode === 'online' && state.waitingForOpponent && !!state.inviteCode;
  });

  private readonly music = inject(GameMusic);

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.client.load(id));
    });

    // Trilha durante a partida; tema de vitória/derrota/empate quando ela acaba aqui na frente.
    let wasPlaying = false;
    effect(() => {
      const status = this.client.state()?.status;
      if (!status) return;
      untracked(() => {
        if (status === 'inProgress') {
          if (!wasPlaying) this.music.start();
          wasPlaying = true;
          return;
        }
        if (wasPlaying) {
          const kind = resultJingle(this.client.state()!.result, this.client.role());
          if (kind) this.music.playJingle(kind);
          else this.music.stop();
        }
        wasPlaying = false;
      });
    });
    inject(DestroyRef).onDestroy(() => this.music.stop());

    // Volumes escolhidos valem na hora (efeitos e música).
    const audio = inject(CombatAudio);
    effect(() => audio.setVolumes(this.prefsStore.sfxVolume(), this.prefsStore.musicVolume()));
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
