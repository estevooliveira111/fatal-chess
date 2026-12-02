namespace FatalChess.Engine;

public sealed partial class Position
{
    /// <summary>Aplica o lance e devolve a nova posição. Não valida legalidade.</summary>
    public Position Apply(Move move)
    {
        var piece = _board[move.From] ?? throw new InvalidOperationException($"Não há peça em {Square.Name(move.From)}.");
        if (piece.Color != SideToMove)
            throw new InvalidOperationException($"A peça em {Square.Name(move.From)} não é de quem joga.");

        var board = (Piece?[])_board.Clone();
        var captured = board[move.To];

        board[move.From] = null;
        board[move.To] = piece;

        var castling = Castling & ~RightsLostAt(move.From) & ~RightsLostAt(move.To);
        int? enPassant = (move.Flags & MoveFlags.DoublePawnPush) != 0 ? (move.From + move.To) / 2 : null;
        var halfmove = piece.Type == PieceType.Pawn || captured is not null ? 0 : HalfmoveClock + 1;
        var fullmove = SideToMove == Color.Black ? FullmoveNumber + 1 : FullmoveNumber;

        return new Position(board, SideToMove.Opponent(), castling, enPassant, halfmove, fullmove);
    }

    /// <summary>Direitos de roque perdidos quando uma peça sai de (ou é capturada em) uma casa.</summary>
    private static CastlingRights RightsLostAt(int square) => square switch
    {
        0 => CastlingRights.WhiteQueenside, // a1
        4 => CastlingRights.WhiteKingside | CastlingRights.WhiteQueenside, // e1
        7 => CastlingRights.WhiteKingside, // h1
        56 => CastlingRights.BlackQueenside, // a8
        60 => CastlingRights.BlackKingside | CastlingRights.BlackQueenside, // e8
        63 => CastlingRights.BlackKingside, // h8
        _ => CastlingRights.None,
    };
}
