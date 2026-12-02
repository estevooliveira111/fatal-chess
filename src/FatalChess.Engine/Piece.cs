namespace FatalChess.Engine;

public enum Color
{
    White,
    Black,
}

public static class ColorExtensions
{
    public static Color Opponent(this Color color) => color == Color.White ? Color.Black : Color.White;
}

public enum PieceType
{
    Pawn,
    Knight,
    Bishop,
    Rook,
    Queen,
    King,
}

public readonly record struct Piece(PieceType Type, Color Color)
{
    public char ToFenChar()
    {
        var c = TypeChar(Type);
        return Color == Color.White ? c : char.ToLowerInvariant(c);
    }

    public static Piece FromFenChar(char c)
    {
        var type = char.ToLowerInvariant(c) switch
        {
            'p' => PieceType.Pawn,
            'n' => PieceType.Knight,
            'b' => PieceType.Bishop,
            'r' => PieceType.Rook,
            'q' => PieceType.Queen,
            'k' => PieceType.King,
            _ => throw new FormatException($"Peça inválida no FEN: '{c}'."),
        };
        return new Piece(type, char.IsUpper(c) ? Color.White : Color.Black);
    }

    /// <summary>Letra maiúscula da peça (P, N, B, R, Q, K).</summary>
    public static char TypeChar(PieceType type) => type switch
    {
        PieceType.Pawn => 'P',
        PieceType.Knight => 'N',
        PieceType.Bishop => 'B',
        PieceType.Rook => 'R',
        PieceType.Queen => 'Q',
        PieceType.King => 'K',
        _ => throw new ArgumentOutOfRangeException(nameof(type)),
    };
}
