using System.Text;

namespace FatalChess.Engine;

/// <summary>Posição imutável do xadrez (equivalente a um FEN).</summary>
public sealed partial class Position
{
    public const string StartFen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

    private readonly Piece?[] _board;

    private Position(Piece?[] board, Color sideToMove, CastlingRights castling, int? enPassantSquare,
        int halfmoveClock, int fullmoveNumber)
    {
        _board = board;
        SideToMove = sideToMove;
        Castling = castling;
        EnPassantSquare = enPassantSquare;
        HalfmoveClock = halfmoveClock;
        FullmoveNumber = fullmoveNumber;
    }

    public static Position Initial { get; } = FromFen(StartFen);

    public Color SideToMove { get; }

    public CastlingRights Castling { get; }

    /// <summary>Casa "pulada" pelo último avanço duplo de peão (alvo de en passant), se houver.</summary>
    public int? EnPassantSquare { get; }

    /// <summary>Meios-lances desde a última captura ou movimento de peão (regra dos 50 lances).</summary>
    public int HalfmoveClock { get; }

    public int FullmoveNumber { get; }

    public Piece? this[int square] => _board[square];

    public Piece? this[string square] => _board[Square.Parse(square)];

    public int KingSquare(Color color)
    {
        for (var sq = 0; sq < 64; sq++)
        {
            if (_board[sq] is { Type: PieceType.King } p && p.Color == color) return sq;
        }

        throw new InvalidOperationException($"Rei {(color == Color.White ? "branco" : "preto")} não encontrado.");
    }

    public static Position FromFen(string fen)
    {
        ArgumentNullException.ThrowIfNull(fen);
        var parts = fen.Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length is < 4 or > 6) throw new FormatException("FEN deve ter de 4 a 6 campos.");

        var board = ParseBoard(parts[0]);

        var side = parts[1] switch
        {
            "w" => Color.White,
            "b" => Color.Black,
            _ => throw new FormatException($"Vez inválida no FEN: '{parts[1]}'."),
        };

        var castling = ParseCastling(parts[2]);

        int? ep = null;
        if (parts[3] != "-")
        {
            if (!Square.TryParse(parts[3], out var epSquare) || Square.Rank(epSquare) is not (2 or 5))
                throw new FormatException($"Casa de en passant inválida: '{parts[3]}'.");
            ep = epSquare;
        }

        var half = 0;
        if (parts.Length > 4 && (!int.TryParse(parts[4], out half) || half < 0))
            throw new FormatException($"Contador de meios-lances inválido: '{parts[4]}'.");

        var full = 1;
        if (parts.Length > 5 && (!int.TryParse(parts[5], out full) || full < 1))
            throw new FormatException($"Número do lance inválido: '{parts[5]}'.");

        foreach (var color in new[] { Color.White, Color.Black })
        {
            var kings = board.Count(p => p is { Type: PieceType.King } k && k.Color == color);
            if (kings != 1) throw new FormatException($"FEN deve ter exatamente um rei {(color == Color.White ? "branco" : "preto")}.");
        }

        return new Position(board, side, castling, ep, half, full);
    }

    public string ToFen()
    {
        var sb = new StringBuilder();
        for (var rank = 7; rank >= 0; rank--)
        {
            var empty = 0;
            for (var file = 0; file < 8; file++)
            {
                var piece = _board[Square.Of(file, rank)];
                if (piece is null)
                {
                    empty++;
                    continue;
                }

                if (empty > 0) sb.Append(empty);
                empty = 0;
                sb.Append(piece.Value.ToFenChar());
            }

            if (empty > 0) sb.Append(empty);
            if (rank > 0) sb.Append('/');
        }

        sb.Append(SideToMove == Color.White ? " w " : " b ");
        sb.Append(CastlingToString(Castling));
        sb.Append(' ').Append(EnPassantSquare is { } ep ? Square.Name(ep) : "-");
        sb.Append(' ').Append(HalfmoveClock).Append(' ').Append(FullmoveNumber);
        return sb.ToString();
    }

    public override string ToString() => ToFen();

    private static Piece?[] ParseBoard(string placement)
    {
        var ranks = placement.Split('/');
        if (ranks.Length != 8) throw new FormatException("FEN deve ter 8 fileiras.");

        var board = new Piece?[64];
        for (var i = 0; i < 8; i++)
        {
            var rank = 7 - i;
            var file = 0;
            foreach (var c in ranks[i])
            {
                if (c is >= '1' and <= '8')
                {
                    file += c - '0';
                }
                else
                {
                    if (file > 7) throw new FormatException($"Fileira {rank + 1} com casas demais.");
                    board[Square.Of(file, rank)] = Piece.FromFenChar(c);
                    file++;
                }

                if (file > 8) throw new FormatException($"Fileira {rank + 1} com casas demais.");
            }

            if (file != 8) throw new FormatException($"Fileira {rank + 1} deve ter 8 casas.");
        }

        return board;
    }

    private static CastlingRights ParseCastling(string text)
    {
        if (text == "-") return CastlingRights.None;

        var rights = CastlingRights.None;
        foreach (var c in text)
        {
            var flag = c switch
            {
                'K' => CastlingRights.WhiteKingside,
                'Q' => CastlingRights.WhiteQueenside,
                'k' => CastlingRights.BlackKingside,
                'q' => CastlingRights.BlackQueenside,
                _ => throw new FormatException($"Direito de roque inválido: '{c}'."),
            };
            if ((rights & flag) != 0) throw new FormatException($"Direito de roque repetido: '{c}'.");
            rights |= flag;
        }

        return rights;
    }

    private static string CastlingToString(CastlingRights rights)
    {
        if (rights == CastlingRights.None) return "-";
        var sb = new StringBuilder(4);
        if (rights.HasFlag(CastlingRights.WhiteKingside)) sb.Append('K');
        if (rights.HasFlag(CastlingRights.WhiteQueenside)) sb.Append('Q');
        if (rights.HasFlag(CastlingRights.BlackKingside)) sb.Append('k');
        if (rights.HasFlag(CastlingRights.BlackQueenside)) sb.Append('q');
        return sb.ToString();
    }
}
