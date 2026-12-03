import { inject, Injectable, InjectionToken, signal } from '@angular/core';
import { HttpTransportType, HubConnection, HubConnectionBuilder, IRetryPolicy, LogLevel } from '@microsoft/signalr';
import { ErrorResponse, GameState } from './models';

export type HubStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

/**
 * Como abrir a conexão: 'websocket' vai direto no WebSocket do próprio domínio (sem negociação,
 * menor latência); 'auto' deixa o SignalR negociar e cair para long polling se o WebSocket falhar.
 */
export type HubTransportMode = 'websocket' | 'auto';

/** Tenta reconectar para sempre, espaçando até 30 s (o celular pode ficar minutos sem rede). */
export const reconnectPolicy: IRetryPolicy = {
  nextRetryDelayInMilliseconds: ({ previousRetryCount }) =>
    [0, 1000, 2000, 5000, 10000][previousRetryCount] ?? 30000,
};

/** Permite trocar a conexão real por uma falsa nos testes. */
export const HUB_CONNECTION_FACTORY = new InjectionToken<
  (mode: HubTransportMode, token: () => string) => HubConnection
>('HUB_CONNECTION_FACTORY', {
    providedIn: 'root',
    factory: () => (mode: HubTransportMode, token: () => string) => {
      // O token vai na conexão (cabeçalho Authorization; no WebSocket, access_token só no handshake),
      // nunca como parâmetro dos métodos.
      const accessTokenFactory = token;
      const connection = new HubConnectionBuilder()
        // URL relativa: sempre o mesmo domínio da página (https → wss://chess.estevoo-dev.com/hubs/game).
        .withUrl(
          '/hubs/game',
          mode === 'websocket'
            ? { transport: HttpTransportType.WebSockets, skipNegotiation: true, accessTokenFactory }
            : { transport: HttpTransportType.WebSockets | HttpTransportType.LongPolling, accessTokenFactory },
        )
        .withAutomaticReconnect(reconnectPolicy)
        .withServerTimeout(30000)
        .withKeepAliveInterval(10000)
        .configureLogging(LogLevel.Warning)
        .build();
      return connection;
    },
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
  private listening = false;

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

    this.listenToBrowser();
    await this.open();
  }

  /** Reconecta na hora (botão "Reconectar", volta da rede ou da aba). */
  async reconnect(): Promise<void> {
    if (!this.gameId || this.status() === 'connected' || this.status() === 'connecting') return;
    await this.open();
  }

  /** Abre a conexão: primeiro WebSocket direto; se o proxy ou a rede bloquear, deixa negociar. */
  private async open(): Promise<void> {
    await this.stopCurrent();
    this.status.set('connecting');
    for (const mode of ['websocket', 'auto'] as const) {
      const connection = this.createConnection(mode, () => this.token ?? '');
      this.connection = connection;
      this.wire(connection);
      try {
        await connection.start();
        if (this.connection !== connection) return; // desconectaram no meio do caminho
        this.status.set('connected');
        await this.joinGroup();
        return;
      } catch {
        if (this.connection !== connection) return;
      }
    }
    this.connection = null;
    this.status.set('disconnected');
  }

  private wire(connection: HubConnection): void {
    connection.on('GameUpdated', (state: GameState) => this.onUpdate(state));
    connection.on('GameExpired', () => this.onExpired());
    connection.onreconnecting(() => {
      if (this.connection === connection) this.status.set('reconnecting');
    });
    connection.onreconnected(() => {
      if (this.connection !== connection) return;
      this.status.set('connected');
      // Conexão nova: entra de novo no grupo da partida e pega o estado atual.
      void this.joinGroup();
    });
    connection.onclose(() => {
      if (this.connection === connection) this.status.set('disconnected');
    });
  }

  /** Voltou a internet ou a aba ficou visível de novo: se estava caída, reconecta sem esperar. */
  private listenToBrowser(): void {
    if (this.listening || typeof window === 'undefined') return;
    this.listening = true;
    window.addEventListener('online', this.wake);
    document.addEventListener('visibilitychange', this.wake);
  }

  private readonly wake = (): void => {
    if (document.visibilityState === 'hidden') return;
    if (this.status() === 'disconnected') void this.reconnect();
  };

  /** Lances pelo hub (mais rápido que REST). Retorna o erro, ou null se deu certo. */
  makeMove(uci: string): Promise<ErrorResponse | null> {
    return this.connection!.invoke<ErrorResponse | null>('MakeMove', this.gameId, uci);
  }

  get isConnected(): boolean {
    return this.status() === 'connected' && !!this.connection;
  }

  async disconnect(): Promise<void> {
    if (this.listening) {
      window.removeEventListener('online', this.wake);
      document.removeEventListener('visibilitychange', this.wake);
      this.listening = false;
    }
    this.gameId = '';
    await this.stopCurrent();
    this.status.set('disconnected');
  }

  private async stopCurrent(): Promise<void> {
    const connection = this.connection;
    this.connection = null;
    if (connection) {
      try {
        await connection.stop();
      } catch {
        // já estava fechada
      }
    }
  }

  private async joinGroup(): Promise<void> {
    if (!this.connection) return;
    try {
      const state = await this.connection.invoke<GameState>('JoinGame', this.gameId);
      this.onUpdate(state);
    } catch {
      // partida expirou ou conexão caiu; a reconexão automática tenta de novo
    }
  }
}
