import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { CreateGameRequest, GameState, JoinResponse } from './models';

/** Chamadas REST para /api/games. */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);

  createGame(request: CreateGameRequest): Promise<JoinResponse> {
    return firstValueFrom(this.http.post<JoinResponse>('/api/games', request));
  }

  getGame(id: string): Promise<GameState> {
    return firstValueFrom(this.http.get<GameState>(`/api/games/${encodeURIComponent(id)}`));
  }

  joinGame(id: string, nickname: string | null, token: string | null): Promise<JoinResponse> {
    return firstValueFrom(this.http.post<JoinResponse>(`/api/games/${encodeURIComponent(id)}/join`, { nickname, token }));
  }

  move(id: string, token: string, uci: string): Promise<GameState> {
    return this.action(id, 'moves', { token, uci });
  }

  resign(id: string, token: string): Promise<GameState> {
    return this.action(id, 'resign', { token });
  }

  offerDraw(id: string, token: string): Promise<GameState> {
    return this.action(id, 'draw/offer', { token });
  }

  acceptDraw(id: string, token: string): Promise<GameState> {
    return this.action(id, 'draw/accept', { token });
  }

  declineDraw(id: string, token: string): Promise<GameState> {
    return this.action(id, 'draw/decline', { token });
  }

  pgnUrl(id: string): string {
    return `/api/games/${encodeURIComponent(id)}/pgn`;
  }

  private action(id: string, path: string, body: object): Promise<GameState> {
    return firstValueFrom(this.http.post<GameState>(`/api/games/${encodeURIComponent(id)}/${path}`, body));
  }
}
