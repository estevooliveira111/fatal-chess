import { computed, inject, Injectable, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ApiService } from './api.service';
import { errorMessage } from './errors';
import { Color, GameState, PlayerRole } from './models';
import { SessionStore } from './session-store';

/** Estado de uma partida na tela (um por página de partida). */
@Injectable()
export class GameClient {
  private readonly api = inject(ApiService);
  private readonly seats = inject(SessionStore);

  readonly state = signal<GameState | null>(null);
  readonly role = signal<PlayerRole>('spectator');
  readonly error = signal<string | null>(null);
  readonly notFound = signal(false);
  readonly busy = signal(false);

  protected gameId = '';
  protected token: string | null = null;

  /** Cor de quem está nesta tela (null = espectador ou partida local). */
  readonly myColor = computed<Color | null>(() => {
    const role = this.role();
    return role === 'white' || role === 'black' ? role : null;
  });

  readonly isPlayer = computed(() => this.role() !== 'spectator');

  readonly canMove = computed(() => {
    const state = this.state();
    if (!state || state.status !== 'inProgress' || state.waitingForOpponent) return false;
    const role = this.role();
    return role === 'both' || role === state.sideToMove;
  });

  async load(id: string): Promise<void> {
    this.gameId = id;
    this.notFound.set(false);
    this.error.set(null);
    const seat = this.seats.getSeat(id);
    this.token = seat?.token ?? null;
    this.role.set(seat?.role ?? 'spectator');
    await this.refresh();
  }

  async refresh(): Promise<void> {
    try {
      this.state.set(await this.api.getGame(this.gameId));
    } catch (e) {
      this.handleError(e);
    }
  }

  move(uci: string): Promise<void> {
    return this.act((token) => this.api.move(this.gameId, token, uci));
  }

  resign(): Promise<void> {
    return this.act((token) => this.api.resign(this.gameId, token));
  }

  offerDraw(): Promise<void> {
    return this.act((token) => this.api.offerDraw(this.gameId, token));
  }

  acceptDraw(): Promise<void> {
    return this.act((token) => this.api.acceptDraw(this.gameId, token));
  }

  declineDraw(): Promise<void> {
    return this.act((token) => this.api.declineDraw(this.gameId, token));
  }

  protected async act(call: (token: string) => Promise<GameState>): Promise<void> {
    if (!this.token || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      this.state.set(await call(this.token));
    } catch (e) {
      this.handleError(e);
      if (!this.notFound()) await this.refresh();
    } finally {
      this.busy.set(false);
    }
  }

  protected handleError(e: unknown): void {
    if (e instanceof HttpErrorResponse && e.status === 404) {
      this.notFound.set(true);
      this.state.set(null);
      this.seats.removeSeat(this.gameId);
      return;
    }
    this.error.set(errorMessage(e));
  }
}
