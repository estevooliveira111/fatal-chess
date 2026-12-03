import { TestBed } from '@angular/core/testing';
import { GameHub, HUB_CONNECTION_FACTORY, HubTransportMode, reconnectPolicy } from './game-hub';
import { fakeState } from './testing';

/** Conexão SignalR falsa: guarda handlers e responde invokes. */
class FakeConnection {
  handlers: Record<string, (arg: unknown) => void> = {};
  reconnecting?: () => void;
  reconnected?: () => void;
  closed?: () => void;
  invoke = vi.fn().mockResolvedValue(fakeState({ version: 5 }));
  start = vi.fn().mockResolvedValue(undefined);
  stop = vi.fn().mockResolvedValue(undefined);
  on(name: string, handler: (arg: unknown) => void) {
    this.handlers[name] = handler;
  }
  onreconnecting(cb: () => void) {
    this.reconnecting = cb;
  }
  onreconnected(cb: () => void) {
    this.reconnected = cb;
  }
  onclose(cb: () => void) {
    this.closed = cb;
  }
}

describe('GameHub', () => {
  let fake: FakeConnection;
  let hub: GameHub;
  let modes: HubTransportMode[];
  let tokens: (() => string)[];
  let next: FakeConnection[];

  beforeEach(() => {
    fake = new FakeConnection();
    modes = [];
    tokens = [];
    next = [];
    TestBed.configureTestingModule({
      providers: [
        GameHub,
        {
          provide: HUB_CONNECTION_FACTORY,
          useValue: (mode: HubTransportMode, token: () => string) => {
            modes.push(mode);
            tokens.push(token);
            return next.shift() ?? fake;
          },
        },
      ],
    });
    hub = TestBed.inject(GameHub);
  });

  it('conecta, entra no grupo e entrega o estado', async () => {
    const updates: number[] = [];
    await hub.connect('g1', 'tok', (s) => updates.push(s.version));

    expect(fake.start).toHaveBeenCalled();
    expect(fake.invoke).toHaveBeenCalledWith('JoinGame', 'g1');
    expect(hub.status()).toBe('connected');
    expect(updates).toEqual([5]);
  });

  it('repassa GameUpdated do servidor', async () => {
    const updates: number[] = [];
    await hub.connect('g1', null, (s) => updates.push(s.version));

    fake.handlers['GameUpdated'](fakeState({ version: 9 }));

    expect(updates).toEqual([5, 9]);
  });

  it('avisa quando a partida expira', async () => {
    const expired = vi.fn();
    await hub.connect('g1', null, () => {}, expired);
    fake.handlers['GameExpired']('g1');
    expect(expired).toHaveBeenCalled();
  });

  it('ao reconectar entra de novo no grupo', async () => {
    await hub.connect('g1', 'tok', () => {});
    fake.reconnecting!();
    expect(hub.status()).toBe('reconnecting');

    fake.reconnected!();
    await Promise.resolve();

    expect(hub.status()).toBe('connected');
    expect(fake.invoke).toHaveBeenCalledTimes(2);
  });

  it('falha ao conectar fica desconectado', async () => {
    fake.start.mockRejectedValue(new Error('sem rede'));
    await hub.connect('g1', null, () => {});
    expect(hub.status()).toBe('disconnected');
  });

  it('o token vai na conexão (accessTokenFactory), não nos parâmetros', async () => {
    await hub.connect('g1', 'tok', () => {});
    expect(tokens[0]()).toBe('tok');
    for (const call of fake.invoke.mock.calls) expect(call).not.toContain('tok');
  });

  it('makeMove chama o hub sem o token nos parâmetros', async () => {
    await hub.connect('g1', 'tok', () => {});
    fake.invoke.mockResolvedValue(null);
    expect(await hub.makeMove('e2e4')).toBeNull();
    expect(fake.invoke).toHaveBeenLastCalledWith('MakeMove', 'g1', 'e2e4');
  });

  it('disconnect para a conexão', async () => {
    await hub.connect('g1', null, () => {});
    await hub.disconnect();
    expect(fake.stop).toHaveBeenCalled();
    expect(hub.status()).toBe('disconnected');
  });

  it('tenta primeiro o WebSocket direto', async () => {
    await hub.connect('g1', null, () => {});
    expect(modes).toEqual(['websocket']);
  });

  it('se o WebSocket direto falhar, negocia outro transporte', async () => {
    const blocked = new FakeConnection();
    blocked.start.mockRejectedValue(new Error('websocket bloqueado'));
    next = [blocked];

    await hub.connect('g1', 'tok', () => {});

    expect(modes).toEqual(['websocket', 'auto']);
    expect(hub.status()).toBe('connected');
    expect(fake.invoke).toHaveBeenCalledWith('JoinGame', 'g1');
  });

  it('reconectar na mão abre uma conexão nova quando estava caída', async () => {
    await hub.connect('g1', 'tok', () => {});
    fake.closed!();
    expect(hub.status()).toBe('disconnected');

    const fresh = new FakeConnection();
    next = [fresh];
    await hub.reconnect();

    expect(hub.status()).toBe('connected');
    expect(fresh.invoke).toHaveBeenCalledWith('JoinGame', 'g1');
  });

  it('quando a internet volta, reconecta sozinho', async () => {
    await hub.connect('g1', null, () => {});
    fake.closed!();
    const fresh = new FakeConnection();
    next = [fresh];

    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => expect(hub.status()).toBe('connected'));
    expect(fresh.start).toHaveBeenCalled();
  });

  it('depois de desconectar de propósito, não reconecta sozinho', async () => {
    await hub.connect('g1', null, () => {});
    await hub.disconnect();
    window.dispatchEvent(new Event('online'));
    await Promise.resolve();
    expect(hub.status()).toBe('disconnected');
    expect(fake.start).toHaveBeenCalledTimes(1);
  });

  it('nunca desiste de reconectar e espera no máximo 30 s', () => {
    const delay = (n: number) =>
      reconnectPolicy.nextRetryDelayInMilliseconds({ previousRetryCount: n, elapsedMilliseconds: 0, retryReason: new Error() });
    expect(delay(0)).toBe(0);
    expect(delay(3)).toBe(5000);
    expect(delay(50)).toBe(30000);
  });
});
