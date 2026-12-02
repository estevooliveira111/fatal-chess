namespace FatalChess.Engine;

public static class MoveGenerator
{
    private static readonly (int F, int R)[] KnightSteps =
        [(1, 2), (2, 1), (2, -1), (1, -2), (-1, -2), (-2, -1), (-2, 1), (-1, 2)];

    private static readonly (int F, int R)[] KingSteps =
        [(1, 0), (1, 1), (0, 1), (-1, 1), (-1, 0), (-1, -1), (0, -1), (1, -1)];

    private static readonly (int F, int R)[] DiagonalDirections = [(1, 1), (-1, 1), (-1, -1), (1, -1)];

    private static readonly (int F, int R)[] StraightDirections = [(1, 0), (-1, 0), (0, 1), (0, -1)];

    /// <summary>Lances legais: os pseudo-legais que não deixam o próprio rei em xeque.</summary>
    public static List<Move> GenerateLegal(Position position)
    {
        var us = position.SideToMove;
        var legal = new List<Move>(48);
        foreach (var move in GeneratePseudoLegal(position))
        {
            var next = position.Apply(move);
            if (!IsSquareAttacked(next, next.KingSquare(us), us.Opponent())) legal.Add(move);
        }

        return legal;
    }

    /// <summary>O rei de quem joga está em xeque?</summary>
    public static bool IsInCheck(Position position) =>
        IsSquareAttacked(position, position.KingSquare(position.SideToMove), position.SideToMove.Opponent());

    /// <summary>Lances que obedecem ao movimento das peças, sem checar se deixam o rei em xeque.</summary>
    public static List<Move> GeneratePseudoLegal(Position position)
    {
        var moves = new List<Move>(48);
        var us = position.SideToMove;

        for (var from = 0; from < 64; from++)
        {
            if (position[from] is not { } piece || piece.Color != us) continue;

            switch (piece.Type)
            {
                case PieceType.Pawn:
                    AddPawnMoves(position, from, us, moves);
                    break;
                case PieceType.Knight:
                    AddSteps(position, from, us, KnightSteps, moves);
                    break;
                case PieceType.Bishop:
                    AddSlides(position, from, us, DiagonalDirections, moves);
                    break;
                case PieceType.Rook:
                    AddSlides(position, from, us, StraightDirections, moves);
                    break;
                case PieceType.Queen:
                    AddSlides(position, from, us, DiagonalDirections, moves);
                    AddSlides(position, from, us, StraightDirections, moves);
                    break;
                case PieceType.King:
                    AddSteps(position, from, us, KingSteps, moves);
                    AddCastling(position, us, moves);
                    break;
            }
        }

        return moves;
    }

    private static void AddSteps(Position position, int from, Color us, (int F, int R)[] steps, List<Move> moves)
    {
        int file = Square.File(from), rank = Square.Rank(from);
        foreach (var (df, dr) in steps)
        {
            int f = file + df, r = rank + dr;
            if (!Square.IsOnBoard(f, r)) continue;

            var to = Square.Of(f, r);
            var target = position[to];
            if (target is null) moves.Add(new Move(from, to));
            else if (target.Value.Color != us) moves.Add(new Move(from, to, MoveFlags.Capture));
        }
    }

    private static void AddSlides(Position position, int from, Color us, (int F, int R)[] directions, List<Move> moves)
    {
        int file = Square.File(from), rank = Square.Rank(from);
        foreach (var (df, dr) in directions)
        {
            int f = file + df, r = rank + dr;
            while (Square.IsOnBoard(f, r))
            {
                var to = Square.Of(f, r);
                var target = position[to];
                if (target is null)
                {
                    moves.Add(new Move(from, to));
                }
                else
                {
                    if (target.Value.Color != us) moves.Add(new Move(from, to, MoveFlags.Capture));
                    break;
                }

                f += df;
                r += dr;
            }
        }
    }

    private static void AddPawnMoves(Position position, int from, Color us, List<Move> moves)
    {
        var dir = us == Color.White ? 1 : -1;
        var startRank = us == Color.White ? 1 : 6;
        var lastRank = us == Color.White ? 7 : 0;
        int file = Square.File(from), rank = Square.Rank(from);

        var oneRank = rank + dir;
        if (!Square.IsOnBoard(file, oneRank)) return;

        var one = Square.Of(file, oneRank);
        if (position[one] is null)
        {
            AddPawnMove(from, one, MoveFlags.None, oneRank == lastRank, moves);

            var two = Square.Of(file, rank + 2 * dir);
            if (rank == startRank && position[two] is null)
                moves.Add(new Move(from, two, MoveFlags.DoublePawnPush));
        }

        foreach (var df in (ReadOnlySpan<int>)[-1, 1])
        {
            var f = file + df;
            if (!Square.IsOnBoard(f, oneRank)) continue;

            var to = Square.Of(f, oneRank);
            if (position[to] is { } target && target.Color != us)
                AddPawnMove(from, to, MoveFlags.Capture, oneRank == lastRank, moves);
            else if (to == position.EnPassantSquare && position[to] is null
                     && position[Square.Of(f, rank)] == new Piece(PieceType.Pawn, us.Opponent()))
                moves.Add(new Move(from, to, MoveFlags.Capture | MoveFlags.EnPassant));
        }
    }

    private static void AddPawnMove(int from, int to, MoveFlags flags, bool promotes, List<Move> moves)
    {
        if (!promotes)
        {
            moves.Add(new Move(from, to, flags));
            return;
        }

        foreach (var type in (ReadOnlySpan<PieceType>)[PieceType.Queen, PieceType.Rook, PieceType.Bishop, PieceType.Knight])
            moves.Add(new Move(from, to, flags | MoveFlags.Promotion, type));
    }

    private static void AddCastling(Position position, Color us, List<Move> moves)
    {
        var rank = us == Color.White ? 0 : 7;
        var kingFrom = Square.Of(4, rank);
        var them = us.Opponent();
        var king = new Piece(PieceType.King, us);
        var rook = new Piece(PieceType.Rook, us);

        if (position[kingFrom] != king || IsSquareAttacked(position, kingFrom, them)) return;

        var kingside = us == Color.White ? CastlingRights.WhiteKingside : CastlingRights.BlackKingside;
        if ((position.Castling & kingside) != 0
            && position[Square.Of(7, rank)] == rook
            && position[Square.Of(5, rank)] is null && position[Square.Of(6, rank)] is null
            && !IsSquareAttacked(position, Square.Of(5, rank), them)
            && !IsSquareAttacked(position, Square.Of(6, rank), them))
        {
            moves.Add(new Move(kingFrom, Square.Of(6, rank), MoveFlags.CastleKingside));
        }

        var queenside = us == Color.White ? CastlingRights.WhiteQueenside : CastlingRights.BlackQueenside;
        if ((position.Castling & queenside) != 0
            && position[Square.Of(0, rank)] == rook
            && position[Square.Of(1, rank)] is null && position[Square.Of(2, rank)] is null
            && position[Square.Of(3, rank)] is null
            && !IsSquareAttacked(position, Square.Of(3, rank), them)
            && !IsSquareAttacked(position, Square.Of(2, rank), them))
        {
            moves.Add(new Move(kingFrom, Square.Of(2, rank), MoveFlags.CastleQueenside));
        }
    }

    /// <summary>A casa é atacada por alguma peça da cor <paramref name="by"/>?</summary>
    public static bool IsSquareAttacked(Position position, int square, Color by)
    {
        int file = Square.File(square), rank = Square.Rank(square);

        // Peões: um peão branco ataca "para cima", então olhamos uma fileira abaixo da casa.
        var pawnRank = by == Color.White ? rank - 1 : rank + 1;
        foreach (var df in (ReadOnlySpan<int>)[-1, 1])
        {
            if (Square.IsOnBoard(file + df, pawnRank)
                && position[Square.Of(file + df, pawnRank)] == new Piece(PieceType.Pawn, by))
                return true;
        }

        if (AttackedByStep(position, file, rank, KnightSteps, new Piece(PieceType.Knight, by))) return true;
        if (AttackedByStep(position, file, rank, KingSteps, new Piece(PieceType.King, by))) return true;
        if (AttackedBySlide(position, file, rank, DiagonalDirections, by, PieceType.Bishop)) return true;
        return AttackedBySlide(position, file, rank, StraightDirections, by, PieceType.Rook);
    }

    private static bool AttackedByStep(Position position, int file, int rank, (int F, int R)[] steps, Piece attacker)
    {
        foreach (var (df, dr) in steps)
        {
            if (Square.IsOnBoard(file + df, rank + dr) && position[Square.Of(file + df, rank + dr)] == attacker)
                return true;
        }

        return false;
    }

    private static bool AttackedBySlide(Position position, int file, int rank, (int F, int R)[] directions,
        Color by, PieceType slider)
    {
        foreach (var (df, dr) in directions)
        {
            int f = file + df, r = rank + dr;
            while (Square.IsOnBoard(f, r))
            {
                if (position[Square.Of(f, r)] is { } piece)
                {
                    if (piece.Color == by && (piece.Type == slider || piece.Type == PieceType.Queen)) return true;
                    break;
                }

                f += df;
                r += dr;
            }
        }

        return false;
    }
}
