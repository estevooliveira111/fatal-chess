using System.Text;

namespace FatalChess.Engine;

/// <summary>Notação algébrica padrão (SAN) e exportação PGN.</summary>
public static class Notation
{
    public static string ToSan(Position position, Move move)
    {
        string san;
        if ((move.Flags & MoveFlags.CastleKingside) != 0)
        {
            san = "O-O";
        }
        else if ((move.Flags & MoveFlags.CastleQueenside) != 0)
        {
            san = "O-O-O";
        }
        else
        {
            var piece = position[move.From] ?? throw new ArgumentException($"Não há peça em {Square.Name(move.From)}.");
            var sb = new StringBuilder(8);

            if (piece.Type == PieceType.Pawn)
            {
                if (move.IsCapture) sb.Append((char)('a' + Square.File(move.From)));
            }
            else
            {
                sb.Append(Piece.TypeChar(piece.Type));
                AppendDisambiguation(position, move, piece, sb);
            }

            if (move.IsCapture) sb.Append('x');
            sb.Append(Square.Name(move.To));
            if (move.Promotion is { } promo) sb.Append('=').Append(Piece.TypeChar(promo));
            san = sb.ToString();
        }

        var next = position.Apply(move);
        if (MoveGenerator.IsInCheck(next))
            san += MoveGenerator.GenerateLegal(next).Count == 0 ? "#" : "+";
        return san;
    }

    /// <summary>Converte SAN ("Nf3", "exd5", "O-O", "e8=Q+") no lance legal correspondente.</summary>
    public static bool TryParseSan(Position position, string san, out Move move)
    {
        var wanted = Normalize(san);
        foreach (var candidate in MoveGenerator.GenerateLegal(position))
        {
            if (Normalize(ToSan(position, candidate)) == wanted)
            {
                move = candidate;
                return true;
            }
        }

        move = default;
        return false;
    }

    public static IReadOnlyList<string> SanMoves(Game game)
    {
        var list = new List<string>(game.Moves.Count);
        for (var i = 0; i < game.Moves.Count; i++)
            list.Add(ToSan(game.Positions[i], game.Moves[i]));
        return list;
    }

    public static string ToPgn(Game game, IReadOnlyDictionary<string, string>? tags = null)
    {
        var result = game.Result switch
        {
            GameResult.WhiteWins => "1-0",
            GameResult.BlackWins => "0-1",
            GameResult.Draw => "1/2-1/2",
            _ => "*",
        };

        var headers = new List<KeyValuePair<string, string>>
        {
            new("Event", "Fatal Chess"),
            new("Site", "https://chess.estevoo-dev.com"),
            new("Date", "????.??.??"),
            new("Round", "-"),
            new("White", "?"),
            new("Black", "?"),
            new("Result", result),
        };

        var startFen = game.StartPosition.ToFen();
        if (startFen != Position.StartFen)
        {
            headers.Add(new("SetUp", "1"));
            headers.Add(new("FEN", startFen));
        }

        if (tags is not null)
        {
            foreach (var (key, value) in tags)
            {
                if (key == "Result") continue; // o resultado vem sempre da partida
                var index = headers.FindIndex(h => h.Key == key);
                if (index >= 0) headers[index] = new(key, value);
                else headers.Add(new(key, value));
            }
        }

        var sb = new StringBuilder();
        foreach (var (key, value) in headers)
            sb.Append('[').Append(key).Append(" \"").Append(EscapeTag(value)).Append("\"]\n");
        sb.Append('\n');

        var tokens = new List<string>();
        var san = SanMoves(game);
        for (var i = 0; i < san.Count; i++)
        {
            var position = game.Positions[i];
            if (position.SideToMove == Color.White) tokens.Add($"{position.FullmoveNumber}.");
            else if (i == 0) tokens.Add($"{position.FullmoveNumber}...");
            tokens.Add(san[i]);
        }

        tokens.Add(result);
        AppendWrapped(sb, tokens, 80);
        return sb.ToString();
    }

    private static void AppendDisambiguation(Position position, Move move, Piece piece, StringBuilder sb)
    {
        var rivals = MoveGenerator.GenerateLegal(position)
            .Where(m => m.To == move.To && m.From != move.From && position[m.From] == piece)
            .ToList();
        if (rivals.Count == 0) return;

        var sameFile = rivals.Any(m => Square.File(m.From) == Square.File(move.From));
        var sameRank = rivals.Any(m => Square.Rank(m.From) == Square.Rank(move.From));

        if (!sameFile) sb.Append((char)('a' + Square.File(move.From)));
        else if (!sameRank) sb.Append((char)('1' + Square.Rank(move.From)));
        else sb.Append(Square.Name(move.From));
    }

    private static string Normalize(string san) =>
        san.Trim()
            .Replace("0-0-0", "O-O-O")
            .Replace("0-0", "O-O")
            .Replace("=", "")
            .TrimEnd('+', '#', '!', '?');

    private static string EscapeTag(string value) => value.Replace("\\", "\\\\").Replace("\"", "\\\"");

    private static void AppendWrapped(StringBuilder sb, List<string> tokens, int width)
    {
        var line = 0;
        foreach (var token in tokens)
        {
            if (line > 0 && line + 1 + token.Length > width)
            {
                sb.Append('\n');
                line = 0;
            }
            else if (line > 0)
            {
                sb.Append(' ');
                line++;
            }

            sb.Append(token);
            line += token.Length;
        }

        sb.Append('\n');
    }
}
