import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ApiService } from './api.service';
import { GameHub } from './game-hub';
import { GameClient } from './game-client';
import { fakeState } from './testing';
import { SessionStore } from './session-store';

describe('GameClient', () => {
  let api: Record<string, ReturnType<typeof vi.fn>>;
  let client: GameClient;
  let seats: SessionStore;
  let hub: { connect: ReturnType<typeof vi.fn>; setToken: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn>; makeMove: ReturnType<typeof vi.fn>; isConnected: boolean; status: () => string };

  beforeEach(() => {
    sessionStorage.clear();
    api = {
      getGame: vi.fn().mockResolvedValue(fakeState()),
      joinGame: vi.fn().mockImplementation((_id: string, _nick: string | null, token: string | null) => {
        const role = token ? (JSON.parse(sessionStorage.getItem('fatal-chess:game:g1') ?? '{}').role ?? 'spectator') : 'black';
        return Promise.resolve({ gameId: 'g1', token: token ?? 'novo', role, state: fakeState() });
      }),
      move: vi.fn().mockResolvedValue(fakeState({ sideToMove: 'black', sanMoves: ['e4'] })),
      resign: vi.fn(),
      offerDraw: vi.fn(),
      acceptDraw: vi.fn(),
      declineDraw: vi.fn(),
    };
    hub = {
      connect: vi.fn().mockResolvedValue(undefined),
      setToken: vi.fn().mockResolvedValue(undefined),
      disconnect: vi.fn().mockResolvedValue(undefined),
      makeMove: vi.fn().mockResolvedValue(null),
      isConnected: false,
      status: () => 'disconnected',
    };
    TestBed.configureTestingModule({
      providers: [GameClient, { provide: ApiService, useValue: api }, { provide: GameHub, useValue: hub }],
    });
    client = TestBed.inject(GameClient);
    seats = TestBed.inject(SessionStore);
  });

  it('sem token salvo é espectador e não pode jogar', async () => {
    await client.load('g1');
    expect(client.role()).toBe('spectator');
    expect(client.canMove()).toBe(false);
  });

  it('com token local pode jogar as duas cores', async () => {
    seats.saveSeat('g1', { token: 't', role: 'both' });
    await client.load('g1');
    expect(client.canMove()).toBe(true);

    await client.move('e2e4');
    expect(api['move']).toHaveBeenCalledWith('g1', 't', 'e2e4');
    expect(client.state()?.sanMoves).toEqual(['e4']);
  });

  it('jogador só pode jogar na sua vez', async () => {
    seats.saveSeat('g1', { token: 't', role: 'black' });
    await client.load('g1');
    expect(client.canMove()).toBe(false);
  });

  it('não pode jogar com a partida encerrada', async () => {
    api['joinGame'].mockResolvedValue({
      gameId: 'g1',
      token: 't',
      role: 'both',
      state: fakeState({ status: 'checkmate', result: 'blackWins' }),
    });
    seats.saveSeat('g1', { token: 't', role: 'both' });
    await client.load('g1');
    expect(client.canMove()).toBe(false);
  });

  it('erro da API vira mensagem e recarrega o estado', async () => {
    seats.saveSeat('g1', { token: 't', role: 'both' });
    await client.load('g1');
    api['move'].mockRejectedValue(
      new HttpErrorResponse({ status: 400, error: { error: 'illegalMove', message: 'Lance ilegal.' } }),
    );

    await client.move('e2e5');

    expect(client.error()).toBe('Lance ilegal.');
    expect(api['getGame']).toHaveBeenCalledTimes(1);
  });

  it('com token salvo confirma o lugar no servidor', async () => {
    seats.saveSeat('g1', { token: 't', role: 'white' });
    await client.load('g1');
    expect(api['joinGame']).toHaveBeenCalledWith('g1', null, 't');
    expect(client.role()).toBe('white');
  });

  it('visitante entra na cadeira livre e guarda o token', async () => {
    api['getGame'].mockResolvedValue(fakeState({ mode: 'online', waitingForOpponent: true }));
    await client.load('g1');
    expect(client.canJoin()).toBe(true);

    await client.join('Bruno');

    expect(api['joinGame']).toHaveBeenCalledWith('g1', 'Bruno', null);
    expect(client.role()).toBe('black');
    expect(seats.getSeat('g1')).toEqual({ token: 'novo', role: 'black' });
  });

  it('partida inexistente marca notFound e esquece o token', async () => {
    seats.saveSeat('g1', { token: 't', role: 'both' });
    api['joinGame'].mockRejectedValue(new HttpErrorResponse({ status: 404 }));

    await client.load('g1');

    expect(client.notFound()).toBe(true);
    expect(seats.getSeat('g1')).toBeNull();
  });

  it('conecta no hub depois de carregar', async () => {
    seats.saveSeat('g1', { token: 't', role: 'white' });
    await client.load('g1');
    expect(hub.connect).toHaveBeenCalledWith('g1', 't', expect.any(Function), expect.any(Function));
  });

  it('partida expirada pelo servidor vira notFound', async () => {
    seats.saveSeat('g1', { token: 't', role: 'white' });
    await client.load('g1');
    const onExpired = hub.connect.mock.calls[0][3] as () => void;

    onExpired();

    expect(client.notFound()).toBe(true);
    expect(seats.getSeat('g1')).toBeNull();
  });

  it('atualizações do hub com versão antiga são ignoradas', async () => {
    await client.load('g1');
    client.applyState(fakeState({ version: 10, sanMoves: ['e4'] }));
    client.applyState(fakeState({ version: 9, sanMoves: [] }));
    expect(client.state()?.sanMoves).toEqual(['e4']);
  });

  it('com hub conectado o lance vai pelo hub', async () => {
    seats.saveSeat('g1', { token: 't', role: 'both' });
    await client.load('g1');
    hub.isConnected = true;

    await client.move('e2e4');

    expect(hub.makeMove).toHaveBeenCalledWith('e2e4');
    expect(api['move']).not.toHaveBeenCalled();
  });

  it('lance rejeitado pelo hub mostra a mensagem', async () => {
    seats.saveSeat('g1', { token: 't', role: 'both' });
    await client.load('g1');
    hub.isConnected = true;
    hub.makeMove.mockResolvedValue({ error: 'notYourTurn', message: 'Não é a sua vez.' });

    await client.move('e2e4');

    expect(client.error()).toBe('Não é a sua vez.');
  });

  it('ao entrar pela cadeira livre avisa o hub do token novo', async () => {
    api['getGame'].mockResolvedValue(fakeState({ mode: 'online', waitingForOpponent: true }));
    await client.load('g1');
    await client.join('Bruno');
    expect(hub.setToken).toHaveBeenCalledWith('novo');
  });
});
