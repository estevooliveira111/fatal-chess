namespace FatalChess.Engine;

public enum GameStatus
{
    InProgress,
    Checkmate,
    Stalemate,
    FiftyMoveRule,
    ThreefoldRepetition,
    InsufficientMaterial,
    Resignation,
    DrawAgreement,
    Timeout,
}

public enum GameResult
{
    Ongoing,
    WhiteWins,
    BlackWins,
    Draw,
}

/// <summary>Uma partida: posição atual, histórico e resultado.</summary>
public sealed class Game
{
    private readonly List<Position> _positions = [];
    private readonly List<Move> _moves = [];
    private readonly Dictionary<string, int> _repetitions = [];
    private List<Move> _legalMoves = [];

    public Game() : this(Position.Initial)
    {
    }

    public Game(Position start)
    {
        _positions.Add(start);
        CountRepetition(start);
        UpdateStatus();
    }

    public static Game FromFen(string fen) => new(Position.FromFen(fen));

    public Position StartPosition => _positions[0];

    public Position Current => _positions[^1];

    public IReadOnlyList<Move> Moves => _moves;

    /// <summary>Posições após cada lance (índice 0 = posição inicial).</summary>
    public IReadOnlyList<Position> Positions => _positions;

    public GameStatus Status { get; private set; }

    public GameResult Result { get; private set; }

    public bool IsOver => Status != GameStatus.InProgress;

    public bool IsCheck => MoveGenerator.IsInCheck(Current);

    public IReadOnlyList<Move> LegalMoves() => IsOver ? [] : _legalMoves;

    /// <summary>Tenta jogar o lance. Retorna false se for ilegal ou se a partida já acabou.</summary>
    public bool TryMove(int from, int to, PieceType? promotion, out Move move)
    {
        foreach (var candidate in LegalMoves())
        {
            if (candidate.From == from && candidate.To == to && candidate.Promotion == promotion)
            {
                move = candidate;
                Play(candidate);
                return true;
            }
        }

        move = default;
        return false;
    }

    /// <summary>Lance em notação UCI: "e2e4", "e7e8q".</summary>
    public bool TryMove(string uci, out Move move)
    {
        move = default;
        if (uci is not { Length: 4 or 5 }
            || !Square.TryParse(uci[..2], out var from)
            || !Square.TryParse(uci[2..4], out var to))
            return false;

        PieceType? promotion = null;
        if (uci.Length == 5)
        {
            promotion = char.ToLowerInvariant(uci[4]) switch
            {
                'q' => PieceType.Queen,
                'r' => PieceType.Rook,
                'b' => PieceType.Bishop,
                'n' => PieceType.Knight,
                _ => null,
            };
            if (promotion is null) return false;
        }

        return TryMove(from, to, promotion, out move);
    }

    public void Resign(Color loser)
    {
        EnsureInProgress();
        Finish(GameStatus.Resignation, WinFor(loser.Opponent()));
    }

    public void AgreeDraw()
    {
        EnsureInProgress();
        Finish(GameStatus.DrawAgreement, GameResult.Draw);
    }

    /// <summary>Tempo esgotado: perde quem estourou, exceto se o adversário não tiver material para dar mate.</summary>
    public void Timeout(Color loser)
    {
        EnsureInProgress();
        var winner = loser.Opponent();
        Finish(GameStatus.Timeout, CanEverMate(Current, winner) ? WinFor(winner) : GameResult.Draw);
    }

    /// <summary>Nenhum dos lados consegue dar xeque-mate (K×K, K+B×K, K+N×K, bispos da mesma cor).</summary>
    public static bool IsInsufficientMaterial(Position position)
    {
        var bishopSquareColors = new HashSet<int>();
        var minors = 0;

        for (var sq = 0; sq < 64; sq++)
        {
            switch (position[sq]?.Type)
            {
                case PieceType.Pawn or PieceType.Rook or PieceType.Queen:
                    return false;
                case PieceType.Knight:
                    minors++;
                    bishopSquareColors.Add(-1); // marca que há cavalo
                    break;
                case PieceType.Bishop:
                    minors++;
                    bishopSquareColors.Add((Square.File(sq) + Square.Rank(sq)) % 2);
                    break;
            }
        }

        // Até uma peça menor no tabuleiro, ou só bispos todos na mesma cor de casa.
        return minors <= 1 || (bishopSquareColors.Count == 1 && !bishopSquareColors.Contains(-1));
    }

    private void Play(Move move)
    {
        var next = Current.Apply(move);
        _moves.Add(move);
        _positions.Add(next);
        CountRepetition(next);
        UpdateStatus();
    }

    private void UpdateStatus()
    {
        var position = Current;
        _legalMoves = MoveGenerator.GenerateLegal(position);

        if (_legalMoves.Count == 0)
        {
            if (MoveGenerator.IsInCheck(position))
                Finish(GameStatus.Checkmate, WinFor(position.SideToMove.Opponent()));
            else
                Finish(GameStatus.Stalemate, GameResult.Draw);
        }
        else if (position.HalfmoveClock >= 100)
        {
            Finish(GameStatus.FiftyMoveRule, GameResult.Draw);
        }
        else if (_repetitions[RepetitionKey(position)] >= 3)
        {
            Finish(GameStatus.ThreefoldRepetition, GameResult.Draw);
        }
        else if (IsInsufficientMaterial(position))
        {
            Finish(GameStatus.InsufficientMaterial, GameResult.Draw);
        }
        else
        {
            Status = GameStatus.InProgress;
            Result = GameResult.Ongoing;
        }
    }

    private void Finish(GameStatus status, GameResult result)
    {
        Status = status;
        Result = result;
    }

    private void EnsureInProgress()
    {
        if (IsOver) throw new InvalidOperationException("A partida já terminou.");
    }

    private void CountRepetition(Position position)
    {
        var key = RepetitionKey(position);
        _repetitions[key] = _repetitions.GetValueOrDefault(key) + 1;
    }

    /// <summary>
    /// Posições são "iguais" com as mesmas peças, vez, direitos de roque e possibilidade real de en passant.
    /// </summary>
    private static string RepetitionKey(Position position)
    {
        var fields = position.ToFen().Split(' ');
        var epPossible = position.EnPassantSquare is not null
                         && MoveGenerator.GenerateLegal(position).Any(m => (m.Flags & MoveFlags.EnPassant) != 0);
        return $"{fields[0]} {fields[1]} {fields[2]} {(epPossible ? fields[3] : "-")}";
    }

    private static GameResult WinFor(Color color) => color == Color.White ? GameResult.WhiteWins : GameResult.BlackWins;

    /// <summary>A cor tem material para, em tese, dar xeque-mate? (Rei sozinho, ou rei + 1 peça menor contra rei sozinho, não.)</summary>
    private static bool CanEverMate(Position position, Color color)
    {
        var ownMinors = 0;
        var opponentHasOnlyKing = true;

        for (var sq = 0; sq < 64; sq++)
        {
            if (position[sq] is not { } piece || piece.Type == PieceType.King) continue;

            if (piece.Color != color)
            {
                opponentHasOnlyKing = false;
                continue;
            }

            if (piece.Type is PieceType.Pawn or PieceType.Rook or PieceType.Queen) return true;
            ownMinors++;
        }

        if (ownMinors == 0) return false;
        return ownMinors > 1 || !opponentHasOnlyKing;
    }
}
