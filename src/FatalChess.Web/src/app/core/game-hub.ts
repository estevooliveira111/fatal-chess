import { inject, Injectable, InjectionToken, signal } from '@angular/core';
import { HubConnection, HubConnectionBuilder, LogLevel } from '@microsoft/signalr';
import { ErrorResponse, GameState } from './models';

export type HubStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

/** Permite trocar a conexão real por uma falsa nos testes. */
export const HUB_CONNECTION_FACTORY = new InjectionToken<() => HubConnection>('HUB_CONNECTION_FACTORY', {
  providedIn: 'root',
  factory: () => () =>
    new HubConnectionBuilder()
      .withUrl('/hubs/game')
      .withAutomaticReconnect([0, 1000, 2000, 5000, 10000, 10000, 30000])
      .configureLogging(LogLevel.Warning)
      .build(),
});

/** Conexão em tempo real com uma partida (SignalR /hubs/game). */
@Injectable()
export class GameHub {
  private readonly createConnection = inject(HUB_CONNECTION_FACTORY);

  readonly status = signal<HubStatus>('disconnected');

  private connection: HubConnection | null = null;
  private gameId = '';
  private token: string | null = null;
  private onUpdate: (state: GameState) => void = () => {};
  private onExpired: () => void = () => {};

  async connect(
    gameId: string,
    token: string | null,
    onUpdate: (state: GameState) => void,
    onExpired: () => void = () => {},
  ): Promise<void> {
    await this.disconnect();
    this.gameId = gameId;
    this.token = token;
    this.onUpdate = onUpdate;
    this.onExpired = onExpired;

    const connection = this.createConnection();
    this.connection = connection;
    connection.on('GameUpdated', (state: GameState) => this.onUpdate(state));
    connection.on('GameExpired', () => this.onExpired());
    connection.onreconnecting(() => this.status.set('reconnecting'));
    connection.onreconnected(() => {
      this.status.set('connected');
      // Conexão nova: entra de novo no grupo da partida e pega o estado atual.
      void this.joinGroup();
    });
    connection.onclose(() => this.status.set('disconnected'));

    this.status.set('connecting');
    try {
      await connection.start();
      this.status.set('connected');
      await this.joinGroup();
    } catch {
      this.status.set('disconnected');
    }
  }

  /** Troca o token (ex.: visitante que acabou de ocupar a cadeira). */
  async setToken(token: string | null): Promise<void> {
    this.token = token;
    if (this.status() === 'connected') await this.joinGroup();
  }

  /** Lances pelo hub (mais rápido que REST). Retorna o erro, ou null se deu certo. */
  makeMove(uci: string): Promise<ErrorResponse | null> {
    return this.connection!.invoke<ErrorResponse | null>('MakeMove', this.gameId, this.token, uci);
  }

  get isConnected(): boolean {
    return this.status() === 'connected' && !!this.connection;
  }

  async disconnect(): Promise<void> {
    const connection = this.connection;
    this.connection = null;
    if (connection) {
      try {
        await connection.stop();
      } catch {
        // já estava fechada
      }
    }
    this.status.set('disconnected');
  }

  private async joinGroup(): Promise<void> {
    if (!this.connection) return;
    try {
      const state = await this.connection.invoke<GameState>('JoinGame', this.gameId, this.token);
      this.onUpdate(state);
    } catch {
      // partida expirou ou conexão caiu; a reconexão automática tenta de novo
    }
  }
}
