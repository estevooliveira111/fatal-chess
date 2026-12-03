import { HttpClient, HttpHeaders } from '@angular/common/http';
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

  /** Estado da partida. Partida privada: só com o token de quem joga nela. */
  getGame(id: string, token: string): Promise<GameState> {
    return firstValueFrom(
      this.http.get<GameState>(`/api/games/${encodeURIComponent(id)}`, { headers: bearer(token) }),
    );
  }

  /** PGN da partida (também só para quem joga). */
  downloadPgn(id: string, token: string): Promise<Blob> {
    return firstValueFrom(
      this.http.get(`/api/games/${encodeURIComponent(id)}/pgn`, { headers: bearer(token), responseType: 'blob' }),
    );
  }

  /** Adversário entra pelo convite secreto (vale uma vez só). */
  joinInvite(code: string, nickname: string | null): Promise<JoinResponse> {
    return firstValueFrom(
      this.http.post<JoinResponse>(`/api/invites/${encodeURIComponent(code)}/join`, { nickname }),
    );
  }

  move(id: string, token: string, uci: string): Promise<GameState> {
    return this.action(id, token, 'moves', { uci });
  }

  resign(id: string, token: string): Promise<GameState> {
    return this.action(id, token, 'resign');
  }

  offerDraw(id: string, token: string): Promise<GameState> {
    return this.action(id, token, 'draw/offer');
  }

  acceptDraw(id: string, token: string): Promise<GameState> {
    return this.action(id, token, 'draw/accept');
  }

  declineDraw(id: string, token: string): Promise<GameState> {
    return this.action(id, token, 'draw/decline');
  }

  /** O token vai só no cabeçalho Authorization (nunca no corpo nem na URL). */
  private action(id: string, token: string, path: string, body: object = {}): Promise<GameState> {
    return firstValueFrom(
      this.http.post<GameState>(`/api/games/${encodeURIComponent(id)}/${path}`, body, { headers: bearer(token) }),
    );
  }
}

function bearer(token: string): HttpHeaders {
  return new HttpHeaders({ Authorization: `Bearer ${token}` });
}
