// Espelho dos DTOs da API (FatalChess.Api/Games/GameDtos.cs).

export type Color = 'white' | 'black';
export type PieceType = 'pawn' | 'knight' | 'bishop' | 'rook' | 'queen' | 'king';
export type GameMode = 'local' | 'online' | 'bot';
/** Força do computador. */
export type BotLevel = 'easy' | 'medium' | 'hard';
/** Partida privada: só existem jogadores (sem espectador). */
export type PlayerRole = 'white' | 'black' | 'both';
export type ColorChoice = 'white' | 'black' | 'random';
export type GameStatus =
  | 'inProgress'
  | 'checkmate'
  | 'stalemate'
  | 'fiftyMoveRule'
  | 'threefoldRepetition'
  | 'insufficientMaterial'
  | 'resignation'
  | 'drawAgreement'
  | 'timeout';
export type GameResult = 'ongoing' | 'whiteWins' | 'blackWins' | 'draw';
export type ActionError =
  | 'gameNotFound'
  | 'notAPlayer'
  | 'notYourTurn'
  | 'waitingForOpponent'
  | 'gameOver'
  | 'illegalMove'
  | 'noDrawOffer'
  | 'invalidRequest'
  | 'drawDeclined';

export interface Piece {
  type: PieceType;
  color: Color;
}

export interface LastMove {
  from: string;
  to: string;
  uci: string;
  san: string;
  piece: PieceType;
  captured: PieceType | null;
}

export interface Player {
  nickname: string;
  connected: boolean;
}

export interface Clock {
  whiteMs: number;
  blackMs: number;
  running: Color | null;
  incrementMs: number;
}

export interface GameState {
  id: string;
  mode: GameMode;
  fen: string;
  sideToMove: Color;
  status: GameStatus;
  result: GameResult;
  isCheck: boolean;
  checkSquare: string | null;
  lastMove: LastMove | null;
  sanMoves: string[];
  legalMoves: string[];
  players: { white: Player | null; black: Player | null };
  waitingForOpponent: boolean;
  drawOfferedBy: Color | null;
  clock: Clock | null;
  /** Aumenta a cada mudança no servidor; estados com versão menor são descartados. */
  version: number;
  /** Código secreto do convite enquanto espera o adversário (null depois que ele entra). */
  inviteCode?: string | null;
  /** Contra o computador: a força e a cor dele. */
  botLevel?: BotLevel | null;
  botColor?: Color | null;
}

export interface CreateGameRequest {
  mode: GameMode;
  nickname?: string;
  color?: ColorChoice;
  minutes?: number | null;
  incrementSeconds?: number | null;
  /** Só no modo 'bot'. */
  level?: BotLevel;
}

export interface JoinResponse {
  gameId: string;
  token: string;
  role: PlayerRole;
  state: GameState;
}

export interface ErrorResponse {
  error: ActionError;
  message: string;
}
