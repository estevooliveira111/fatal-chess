import { Color, GameState, Piece, PieceType } from './models';

/** Índice 0..63 (a1 = 0, h8 = 63), igual ao motor C#. */
export function squareIndex(name: string): number {
  return (name.charCodeAt(1) - 49) * 8 + (name.charCodeAt(0) - 97);
}

export function squareName(index: number): string {
  return String.fromCharCode(97 + (index % 8)) + String.fromCharCode(49 + Math.floor(index / 8));
}

const FEN_TYPES: Record<string, PieceType> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

/** Lê só a parte das peças do FEN. */
export function parseFenBoard(fen: string): (Piece | null)[] {
  const board: (Piece | null)[] = new Array(64).fill(null);
  const ranks = fen.split(' ')[0].split('/');
  ranks.forEach((row, i) => {
    const rank = 7 - i;
    let file = 0;
    for (const c of row) {
      if (c >= '1' && c <= '8') {
        file += Number(c);
      } else {
        const type = FEN_TYPES[c.toLowerCase()];
        if (type && file < 8) board[rank * 8 + file] = { type, color: c === c.toUpperCase() ? 'white' : 'black' };
        file++;
      }
    }
  });
  return board;
}

// Glifos "cheios" para as duas cores (a cor vem do preenchimento). ︎ força texto, não emoji.
const GLYPHS: Record<PieceType, string> = {
  king: '♚︎',
  queen: '♛︎',
  rook: '♜︎',
  bishop: '♝︎',
  knight: '♞︎',
  pawn: '♟︎',
};

export function pieceGlyph(type: PieceType): string {
  return GLYPHS[type];
}

const PIECE_NAMES: Record<PieceType, string> = {
  king: 'rei',
  queen: 'dama',
  rook: 'torre',
  bishop: 'bispo',
  knight: 'cavalo',
  pawn: 'peão',
};

export function pieceName(piece: Piece): string {
  const name = PIECE_NAMES[piece.type];
  const female = piece.type === 'queen' || piece.type === 'rook';
  return `${name} ${piece.color === 'white' ? (female ? 'branca' : 'branco') : female ? 'preta' : 'preto'}`;
}

export function colorName(color: Color): string {
  return color === 'white' ? 'brancas' : 'pretas';
}

/** Texto de situação da partida, em português. */
export function statusText(state: GameState): string {
  const winner = state.result === 'whiteWins' ? 'Brancas vencem' : 'Pretas vencem';
  switch (state.status) {
    case 'checkmate':
      return `Xeque-mate — ${winner}`;
    case 'resignation':
      return `Abandono — ${winner}`;
    case 'timeout':
      return state.result === 'draw' ? 'Tempo esgotado — empate' : `Tempo esgotado — ${winner}`;
    case 'stalemate':
      return 'Afogamento — empate';
    case 'fiftyMoveRule':
      return 'Regra dos 50 lances — empate';
    case 'threefoldRepetition':
      return 'Repetição tripla — empate';
    case 'insufficientMaterial':
      return 'Material insuficiente — empate';
    case 'drawAgreement':
      return 'Empate combinado';
    default:
      if (state.waitingForOpponent) return 'Aguardando o adversário entrar…';
      if (state.mode === 'bot' && state.sideToMove === state.botColor)
        return `${state.isCheck ? 'Xeque! ' : ''}Computador pensando…`;
      return `${state.isCheck ? 'Xeque! ' : ''}Vez das ${colorName(state.sideToMove)}`;
  }
}

export function isGameOver(state: GameState): boolean {
  return state.status !== 'inProgress';
}
