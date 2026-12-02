import { TestBed } from '@angular/core/testing';
import { GameHub, HUB_CONNECTION_FACTORY } from './game-hub';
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

  beforeEach(() => {
    fake = new FakeConnection();
    TestBed.configureTestingModule({
      providers: [GameHub, { provide: HUB_CONNECTION_FACTORY, useValue: () => fake }],
    });
    hub = TestBed.inject(GameHub);
  });

  it('conecta, entra no grupo e entrega o estado', async () => {
    const updates: number[] = [];
    await hub.connect('g1', 'tok', (s) => updates.push(s.version));

    expect(fake.start).toHaveBeenCalled();
    expect(fake.invoke).toHaveBeenCalledWith('JoinGame', 'g1', 'tok');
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

  it('setToken entra de novo com o token novo', async () => {
    await hub.connect('g1', null, () => {});
    await hub.setToken('novo');
    expect(fake.invoke).toHaveBeenLastCalledWith('JoinGame', 'g1', 'novo');
  });

  it('makeMove chama o hub com o token', async () => {
    await hub.connect('g1', 'tok', () => {});
    fake.invoke.mockResolvedValue(null);
    expect(await hub.makeMove('e2e4')).toBeNull();
    expect(fake.invoke).toHaveBeenLastCalledWith('MakeMove', 'g1', 'tok', 'e2e4');
  });

  it('disconnect para a conexão', async () => {
    await hub.connect('g1', null, () => {});
    await hub.disconnect();
    expect(fake.stop).toHaveBeenCalled();
    expect(hub.status()).toBe('disconnected');
  });
});
