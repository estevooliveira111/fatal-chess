namespace FatalChess.Engine;

[Flags]
public enum MoveFlags
{
    None = 0,
    Capture = 1,
    DoublePawnPush = 2,
    EnPassant = 4,
    CastleKingside = 8,
    CastleQueenside = 16,
    Promotion = 32,
}

public readonly record struct Move(int From, int To, MoveFlags Flags = MoveFlags.None, PieceType? Promotion = null)
{
    public bool IsCapture => (Flags & MoveFlags.Capture) != 0;

    public bool IsCastle => (Flags & (MoveFlags.CastleKingside | MoveFlags.CastleQueenside)) != 0;

    /// <summary>Notação UCI: "e2e4", "e7e8q".</summary>
    public string ToUci() =>
        Square.Name(From) + Square.Name(To) +
        (Promotion is { } p ? char.ToLowerInvariant(Piece.TypeChar(p)).ToString() : "");

    public override string ToString() => ToUci();
}
