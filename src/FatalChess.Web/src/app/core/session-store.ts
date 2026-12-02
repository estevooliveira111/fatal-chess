import { Injectable } from '@angular/core';
import { PlayerRole } from './models';

export interface GameSeat {
  token: string;
  role: PlayerRole;
}

const PREFIX = 'fatal-chess:game:';

/**
 * Token da partida atual no sessionStorage: some ao fechar a aba.
 * Serve só para voltar à própria partida ao recarregar a página.
 */
@Injectable({ providedIn: 'root' })
export class SessionStore {
  getSeat(gameId: string): GameSeat | null {
    try {
      const raw = sessionStorage.getItem(PREFIX + gameId);
      return raw ? (JSON.parse(raw) as GameSeat) : null;
    } catch {
      return null;
    }
  }

  saveSeat(gameId: string, seat: GameSeat): void {
    sessionStorage.setItem(PREFIX + gameId, JSON.stringify(seat));
  }

  removeSeat(gameId: string): void {
    sessionStorage.removeItem(PREFIX + gameId);
  }

  clearAll(): void {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith(PREFIX)) sessionStorage.removeItem(key);
    }
  }
}
