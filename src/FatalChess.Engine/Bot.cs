using System.Diagnostics;

namespace FatalChess.Engine;

/// <summary>Força do computador.</summary>
public enum BotLevel
{
    /// <summary>Olha só 1 lance e erra de propósito com frequência.</summary>
    Easy,

    /// <summary>Olha 2 lances (+ trocas até o fim) e às vezes escolhe um lance "quase tão bom".</summary>
    Medium,

    /// <summary>Aprofunda até 4 lances (+ trocas), dentro de um limite de tempo, sempre o melhor lance.</summary>
    Hard,
}

/// <summary>
/// Adversário do computador: busca alfa-beta (negamax) com quiescência, avaliação por material
/// e tabelas de posição. Simples de propósito — é para ser divertido, não um Stockfish.
/// </summary>
public static class Bot
{
    private const int Mate = 100_000;
    private const int Infinity = 1_000_000;
    private const int MaxQuiescenceDepth = 6;

    private sealed record Settings(int Depth, bool Quiescence, int Margin, double BlunderChance, TimeSpan TimeLimit);

    private static Settings SettingsFor(BotLevel level) => level switch
    {
        BotLevel.Easy => new(Depth: 1, Quiescence: false, Margin: 150, BlunderChance: 0.3, TimeLimit: TimeSpan.FromSeconds(1)),
        BotLevel.Medium => new(Depth: 2, Quiescence: true, Margin: 40, BlunderChance: 0, TimeLimit: TimeSpan.FromSeconds(2)),
        _ => new(Depth: 4, Quiescence: true, Margin: 0, BlunderChance: 0, TimeLimit: TimeSpan.FromSeconds(2.5)),
    };

    /// <summary>Escolhe o lance do computador. Null se a partida acabou (sem lances).</summary>
    public static Move? ChooseMove(Game game, BotLevel level, Random? random = null, TimeSpan? timeLimit = null)
    {
        random ??= Random.Shared;
        var legal = game.LegalMoves();
        if (legal.Count == 0) return null;
        if (legal.Count == 1) return legal[0];

        var settings = SettingsFor(level);
        if (settings.BlunderChance > 0 && random.NextDouble() < settings.BlunderChance)
            return legal[random.Next(legal.Count)];

        var search = new Search(game, settings.Quiescence, Stopwatch.StartNew(), timeLimit ?? settings.TimeLimit);

        // Ordem embaralhada: entre lances de mesmo valor, o computador varia de partida para partida.
        var moves = legal.OrderBy(_ => random.Next()).ToList();
        List<(Move Move, int Score)>? scored = null;

        // Aprofundamento iterativo: se o tempo acabar no meio de uma profundidade, fica a anterior.
        for (var depth = 1; depth <= settings.Depth; depth++)
        {
            var result = search.ScoreRoot(moves, depth, exact: settings.Margin > 0);
            if (result is null) break;
            scored = result;
            moves = scored.OrderByDescending(s => s.Score).Select(s => s.Move).ToList();
            if (scored.Max(s => s.Score) >= Mate - 100) break; // já achou mate
        }

        if (scored is null) return moves[0];

        var best = scored.Max(s => s.Score);
        var candidates = scored.Where(s => s.Score >= best - settings.Margin).ToList();
        return candidates[random.Next(candidates.Count)].Move;
    }

    /// <summary>Avaliação estática em centipeões, do ponto de vista de quem joga.</summary>
    public static int Evaluate(Position position)
    {
        var score = 0;
        var endgame = IsEndgame(position);
        for (var sq = 0; sq < 64; sq++)
        {
            if (position[sq] is not { } piece) continue;
            var value = PieceValue(piece.Type) + SquareBonus(piece, sq, endgame);
            score += piece.Color == Color.White ? value : -value;
        }

        return position.SideToMove == Color.White ? score : -score;
    }

    public static int PieceValue(PieceType type) => type switch
    {
        PieceType.Pawn => 100,
        PieceType.Knight => 320,
        PieceType.Bishop => 330,
        PieceType.Rook => 500,
        PieceType.Queen => 900,
        _ => 0,
    };

    private sealed class Search(Game game, bool quiescence, Stopwatch clock, TimeSpan limit)
    {
        private int _nodes;
        private bool _aborted;

        /// <summary>Contagem de cada posição já vista na partida (para não cair em repetição à toa).</summary>
        private readonly Dictionary<string, int> _history = game.Positions
            .GroupBy(RepetitionKey)
            .ToDictionary(g => g.Key, g => g.Count());

        /// <summary>Pontua cada lance da raiz. Null se o tempo acabou antes de terminar.</summary>
        public List<(Move Move, int Score)>? ScoreRoot(List<Move> moves, int depth, bool exact)
        {
            var root = game.Current;
            var results = new List<(Move, int)>(moves.Count);
            var alpha = -Infinity;
            foreach (var move in moves)
            {
                var next = root.Apply(move);
                int score;
                // Repetiria a posição pela 3ª vez: é empate.
                if (_history.GetValueOrDefault(RepetitionKey(next)) >= 2) score = 0;
                else score = -Negamax(next, depth - 1, 1, -Infinity, exact ? Infinity : -alpha);

                if (_aborted) return depth == 1 && results.Count > 0 ? results : null;
                // Busca com janela: um lance que não superou o melhor só tem um teto, não o valor exato.
                // Fica um ponto abaixo para não empatar com o melhor de verdade.
                if (!exact && score <= alpha) score = Math.Min(score, alpha - 1);
                results.Add((move, score));
                alpha = Math.Max(alpha, score);
            }

            return results;
        }

        private int Negamax(Position position, int depth, int ply, int alpha, int beta)
        {
            if (TimeUp()) return 0;

            var moves = MoveGenerator.GenerateLegal(position);
            if (moves.Count == 0) return MoveGenerator.IsInCheck(position) ? -Mate + ply : 0;
            if (position.HalfmoveClock >= 100 || Game.IsInsufficientMaterial(position)) return 0;
            if (depth <= 0) return quiescence ? Quiesce(position, alpha, beta, 0) : Evaluate(position);

            Order(position, moves);
            var best = -Infinity;
            foreach (var move in moves)
            {
                var score = -Negamax(position.Apply(move), depth - 1, ply + 1, -beta, -alpha);
                if (_aborted) return 0;
                if (score > best) best = score;
                if (score > alpha) alpha = score;
                if (alpha >= beta) break;
            }

            return best;
        }

        /// <summary>Continua só as capturas até a posição "acalmar" (evita o efeito horizonte).</summary>
        private int Quiesce(Position position, int alpha, int beta, int qDepth)
        {
            if (TimeUp()) return 0;

            var standPat = Evaluate(position);
            if (standPat >= beta || qDepth >= MaxQuiescenceDepth) return standPat;
            if (standPat > alpha) alpha = standPat;

            var captures = MoveGenerator.GenerateLegal(position).Where(m => m.IsCapture || m.Promotion is not null).ToList();
            Order(position, captures);
            foreach (var move in captures)
            {
                var score = -Quiesce(position.Apply(move), -beta, -alpha, qDepth + 1);
                if (_aborted) return 0;
                if (score >= beta) return score;
                if (score > alpha) alpha = score;
            }

            return alpha;
        }

        private bool TimeUp()
        {
            if (_aborted) return true;
            if (++_nodes % 512 == 0 && clock.Elapsed > limit) _aborted = true;
            return _aborted;
        }

        /// <summary>Capturas primeiro: vítima mais valiosa com o atacante mais barato (MVV-LVA).</summary>
        private static void Order(Position position, List<Move> moves) =>
            moves.Sort((a, b) => OrderScore(position, b).CompareTo(OrderScore(position, a)));

        private static int OrderScore(Position position, Move move)
        {
            var score = 0;
            if (move.IsCapture)
            {
                var victim = position[move.To]?.Type ?? PieceType.Pawn;
                score += 10 * PieceValue(victim) - PieceValue(position[move.From]!.Value.Type) / 10 + 10_000;
            }

            if (move.Promotion is { } promotion) score += PieceValue(promotion) + 5_000;
            return score;
        }
    }

    /// <summary>Mesmas peças, vez e roque (o en passant raramente importa aqui).</summary>
    private static string RepetitionKey(Position position)
    {
        var fields = position.ToFen().Split(' ');
        return $"{fields[0]} {fields[1]} {fields[2]}";
    }

    /// <summary>Final: sem damas, ou cada lado com no máximo uma peça menor além da dama.</summary>
    private static bool IsEndgame(Position position)
    {
        var material = 0;
        var queens = 0;
        for (var sq = 0; sq < 64; sq++)
        {
            if (position[sq] is not { } piece || piece.Type is PieceType.King or PieceType.Pawn) continue;
            if (piece.Type == PieceType.Queen) queens++;
            material += PieceValue(piece.Type);
        }

        return queens == 0 || material <= 2 * 900 + 2 * 330;
    }

    private static int SquareBonus(Piece piece, int square, bool endgame)
    {
        // Tabelas escritas do ponto de vista das brancas, com a 8ª fileira em cima.
        var file = Square.File(square);
        var rank = Square.Rank(square);
        var index = piece.Color == Color.White ? (7 - rank) * 8 + file : rank * 8 + file;
        var table = piece.Type switch
        {
            PieceType.Pawn => PawnTable,
            PieceType.Knight => KnightTable,
            PieceType.Bishop => BishopTable,
            PieceType.Rook => RookTable,
            PieceType.Queen => QueenTable,
            _ => endgame ? KingEndTable : KingMiddleTable,
        };
        return table[index];
    }

    // Tabelas de posição clássicas ("Simplified Evaluation Function").
    private static readonly int[] PawnTable =
    [
        0, 0, 0, 0, 0, 0, 0, 0,
        50, 50, 50, 50, 50, 50, 50, 50,
        10, 10, 20, 30, 30, 20, 10, 10,
        5, 5, 10, 25, 25, 10, 5, 5,
        0, 0, 0, 20, 20, 0, 0, 0,
        5, -5, -10, 0, 0, -10, -5, 5,
        5, 10, 10, -20, -20, 10, 10, 5,
        0, 0, 0, 0, 0, 0, 0, 0,
    ];

    private static readonly int[] KnightTable =
    [
        -50, -40, -30, -30, -30, -30, -40, -50,
        -40, -20, 0, 0, 0, 0, -20, -40,
        -30, 0, 10, 15, 15, 10, 0, -30,
        -30, 5, 15, 20, 20, 15, 5, -30,
        -30, 0, 15, 20, 20, 15, 0, -30,
        -30, 5, 10, 15, 15, 10, 5, -30,
        -40, -20, 0, 5, 5, 0, -20, -40,
        -50, -40, -30, -30, -30, -30, -40, -50,
    ];

    private static readonly int[] BishopTable =
    [
        -20, -10, -10, -10, -10, -10, -10, -20,
        -10, 0, 0, 0, 0, 0, 0, -10,
        -10, 0, 5, 10, 10, 5, 0, -10,
        -10, 5, 5, 10, 10, 5, 5, -10,
        -10, 0, 10, 10, 10, 10, 0, -10,
        -10, 10, 10, 10, 10, 10, 10, -10,
        -10, 5, 0, 0, 0, 0, 5, -10,
        -20, -10, -10, -10, -10, -10, -10, -20,
    ];

    private static readonly int[] RookTable =
    [
        0, 0, 0, 0, 0, 0, 0, 0,
        5, 10, 10, 10, 10, 10, 10, 5,
        -5, 0, 0, 0, 0, 0, 0, -5,
        -5, 0, 0, 0, 0, 0, 0, -5,
        -5, 0, 0, 0, 0, 0, 0, -5,
        -5, 0, 0, 0, 0, 0, 0, -5,
        -5, 0, 0, 0, 0, 0, 0, -5,
        0, 0, 0, 5, 5, 0, 0, 0,
    ];

    private static readonly int[] QueenTable =
    [
        -20, -10, -10, -5, -5, -10, -10, -20,
        -10, 0, 0, 0, 0, 0, 0, -10,
        -10, 0, 5, 5, 5, 5, 0, -10,
        -5, 0, 5, 5, 5, 5, 0, -5,
        0, 0, 5, 5, 5, 5, 0, -5,
        -10, 5, 5, 5, 5, 5, 0, -10,
        -10, 0, 5, 0, 0, 0, 0, -10,
        -20, -10, -10, -5, -5, -10, -10, -20,
    ];

    private static readonly int[] KingMiddleTable =
    [
        -30, -40, -40, -50, -50, -40, -40, -30,
        -30, -40, -40, -50, -50, -40, -40, -30,
        -30, -40, -40, -50, -50, -40, -40, -30,
        -30, -40, -40, -50, -50, -40, -40, -30,
        -20, -30, -30, -40, -40, -30, -30, -20,
        -10, -20, -20, -20, -20, -20, -20, -10,
        20, 20, 0, 0, 0, 0, 20, 20,
        20, 30, 10, 0, 0, 10, 30, 20,
    ];

    private static readonly int[] KingEndTable =
    [
        -50, -40, -30, -20, -20, -30, -40, -50,
        -30, -20, -10, 0, 0, -10, -20, -30,
        -30, -10, 20, 30, 30, 20, -10, -30,
        -30, -10, 30, 40, 40, 30, -10, -30,
        -30, -10, 30, 40, 40, 30, -10, -30,
        -30, -10, 20, 30, 30, 20, -10, -30,
        -30, -30, 0, 0, 0, 0, -30, -30,
        -50, -30, -30, -30, -30, -30, -30, -50,
    ];
}
