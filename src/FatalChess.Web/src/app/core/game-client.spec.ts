import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ApiService } from './api.service';
import { GameClient } from './game-client';
import { GameState } from './models';
import { SessionStore } from './session-store';

export function fakeState(partial: Partial<GameState> = {}): GameState {
  return {
    id: 'g1',
    mode: 'local',
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    sideToMove: 'white',
    status: 'inProgress',
    result: 'ongoing',
    isCheck: false,
    checkSquare: null,
    lastMove: null,
    sanMoves: [],
    legalMoves: ['e2e4'],
    players: { white: { nickname: 'Brancas', connected: false }, black: { nickname: 'Pretas', connected: false } },
    waitingForOpponent: false,
    drawOfferedBy: null,
    clock: null,
    ...partial,
  };
}

describe('GameClient', () => {
  let api: Record<string, ReturnType<typeof vi.fn>>;
  let client: GameClient;
  let seats: SessionStore;

  beforeEach(() => {
    sessionStorage.clear();
    api = {
      getGame: vi.fn().mockResolvedValue(fakeState()),
      move: vi.fn().mockResolvedValue(fakeState({ sideToMove: 'black', sanMoves: ['e4'] })),
      resign: vi.fn(),
      offerDraw: vi.fn(),
      acceptDraw: vi.fn(),
      declineDraw: vi.fn(),
    };
    TestBed.configureTestingModule({ providers: [GameClient, { provide: ApiService, useValue: api }] });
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
    api['getGame'].mockResolvedValue(fakeState({ status: 'checkmate', result: 'blackWins' }));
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
    expect(api['getGame']).toHaveBeenCalledTimes(2);
  });

  it('partida inexistente marca notFound e esquece o token', async () => {
    seats.saveSeat('g1', { token: 't', role: 'both' });
    api['getGame'].mockRejectedValue(new HttpErrorResponse({ status: 404 }));

    await client.load('g1');

    expect(client.notFound()).toBe(true);
    expect(seats.getSeat('g1')).toBeNull();
  });
});
