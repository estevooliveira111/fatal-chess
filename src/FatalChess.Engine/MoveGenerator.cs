namespace FatalChess.Engine;

public static class MoveGenerator
{
    private static readonly (int F, int R)[] KnightSteps =
        [(1, 2), (2, 1), (2, -1), (1, -2), (-1, -2), (-2, -1), (-2, 1), (-1, 2)];

    private static readonly (int F, int R)[] KingSteps =
        [(1, 0), (1, 1), (0, 1), (-1, 1), (-1, 0), (-1, -1), (0, -1), (1, -1)];

    private static readonly (int F, int R)[] DiagonalDirections = [(1, 1), (-1, 1), (-1, -1), (1, -1)];

    private static readonly (int F, int R)[] StraightDirections = [(1, 0), (-1, 0), (0, 1), (0, -1)];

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
        int file = Square.File(from), rank = Square.Rank(from);

        var oneRank = rank + dir;
        if (!Square.IsOnBoard(file, oneRank)) return;

        var one = Square.Of(file, oneRank);
        if (position[one] is null)
        {
            moves.Add(new Move(from, one));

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
                moves.Add(new Move(from, to, MoveFlags.Capture));
        }
    }
}
