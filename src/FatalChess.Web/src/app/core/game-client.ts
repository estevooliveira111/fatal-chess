import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ApiService } from './api.service';
import { errorMessage } from './errors';
import { GameHub } from './game-hub';
import { Color, GameState, PlayerRole } from './models';
import { SessionStore } from './session-store';

/** Estado de uma partida na tela (um por página de partida). */
@Injectable()
export class GameClient {
  private readonly api = inject(ApiService);
  private readonly seats = inject(SessionStore);
  private readonly hub = inject(GameHub);

  /** Situação da conexão em tempo real. */
  readonly connection = this.hub.status;

  /** Botão "Reconectar": não espera a próxima tentativa automática. */
  reconnect(): Promise<void> {
    return this.hub.reconnect();
  }

  constructor() {
    inject(DestroyRef).onDestroy(() => void this.hub.disconnect());
  }

  readonly state = signal<GameState | null>(null);
  readonly role = signal<PlayerRole>('spectator');
  readonly error = signal<string | null>(null);
  readonly notFound = signal(false);
  /** Chegou sem token (pelo link de convite): precisa entrar com um apelido para ver a partida. */
  readonly needsJoin = signal(false);
  readonly busy = signal(false);
  /** performance.now() de quando o último estado chegou (para o relógio andar na tela). */
  readonly receivedAt = signal(0);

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

  /** Visitante pode tentar ocupar a cadeira livre (a partida só aparece depois de entrar). */
  readonly canJoin = computed(() => this.needsJoin() && !this.notFound());

  async load(id: string): Promise<void> {
    this.gameId = id;
    this.notFound.set(false);
    this.needsJoin.set(false);
    this.state.set(null);
    this.error.set(null);
    const seat = this.seats.getSeat(id);
    this.token = seat?.token ?? null;
    this.role.set(seat?.role ?? 'spectator');

    // Partida privada: sem token não dá para ver nada; só tentar entrar com um apelido.
    if (!this.token) {
      this.needsJoin.set(true);
      return;
    }

    // Confere o token salvo no servidor (pode ter expirado).
    try {
      const joined = await this.api.joinGame(id, null, this.token);
      this.applyJoin(joined.token, joined.role);
      this.applyState(joined.state);
    } catch (e) {
      this.handleError(e);
    }
    await this.connectHub();
  }

  private async connectHub(): Promise<void> {
    if (!this.state()) return;
    await this.hub.connect(
      this.gameId,
      this.token,
      (state) => this.applyState(state),
      () => this.markExpired(),
    );
  }

  /** Aplica um estado vindo do servidor, ignorando os mais velhos que o atual. */
  applyState(state: GameState): void {
    const current = this.state();
    if (current && current.id === state.id && state.version < current.version) return;
    this.state.set(state);
    this.receivedAt.set(performance.now());
  }

  async join(nickname: string): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const joined = await this.api.joinGame(this.gameId, nickname, null);
      this.applyJoin(joined.token, joined.role);
      this.applyState(joined.state);
      this.needsJoin.set(false);
      await this.connectHub();
    } catch (e) {
      // 404: a partida não existe, expirou ou já tem dois jogadores (para quem está de fora, tanto faz).
      this.handleError(e);
    } finally {
      this.busy.set(false);
    }
  }

  async refresh(): Promise<void> {
    if (!this.token) return;
    try {
      this.applyState(await this.api.getGame(this.gameId, this.token));
    } catch (e) {
      this.handleError(e);
    }
  }

  async move(uci: string): Promise<void> {
    if (!this.hub.isConnected) return this.act((token) => this.api.move(this.gameId, token, uci));

    // Pelo hub: o novo estado chega por GameUpdated.
    if (!this.token) return;
    this.error.set(null);
    try {
      const error = await this.hub.makeMove(uci);
      if (error) this.error.set(error.message);
    } catch {
      await this.act((token) => this.api.move(this.gameId, token, uci));
    }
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

  protected applyJoin(token: string | null, role: PlayerRole): void {
    this.token = token;
    this.role.set(role);
    if (token && role !== 'spectator') this.seats.saveSeat(this.gameId, { token, role });
    else this.seats.removeSeat(this.gameId);
  }

  protected async act(call: (token: string) => Promise<GameState>): Promise<void> {
    if (!this.token || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      this.applyState(await call(this.token));
    } catch (e) {
      this.handleError(e);
      if (!this.notFound()) await this.refresh();
    } finally {
      this.busy.set(false);
    }
  }

  /** Baixa o PGN (com o token no cabeçalho) e salva no computador. */
  async downloadPgn(): Promise<void> {
    if (!this.token) return;
    try {
      const blob = await this.api.downloadPgn(this.gameId, this.token);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `fatal-chess-${this.gameId}.pgn`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      this.handleError(e);
    }
  }

  /** A partida sumiu da memória do servidor. */
  markExpired(): void {
    this.notFound.set(true);
    this.state.set(null);
    this.seats.removeSeat(this.gameId);
    void this.hub.disconnect();
  }

  protected handleError(e: unknown): void {
    if (e instanceof HttpErrorResponse && e.status === 404) {
      this.markExpired();
      return;
    }
    this.error.set(errorMessage(e));
  }
}
