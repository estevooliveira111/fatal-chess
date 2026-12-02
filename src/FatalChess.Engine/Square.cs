namespace FatalChess.Engine;

/// <summary>Casas são inteiros 0..63: a1 = 0, b1 = 1, ..., h8 = 63.</summary>
public static class Square
{
    public static int File(int square) => square & 7;

    public static int Rank(int square) => square >> 3;

    public static int Of(int file, int rank) => rank * 8 + file;

    public static bool IsOnBoard(int file, int rank) => file is >= 0 and < 8 && rank is >= 0 and < 8;

    public static string Name(int square)
    {
        if (square is < 0 or > 63) throw new ArgumentOutOfRangeException(nameof(square));
        return $"{(char)('a' + File(square))}{Rank(square) + 1}";
    }

    public static int Parse(string name)
    {
        if (name is not { Length: 2 } || name[0] is < 'a' or > 'h' || name[1] is < '1' or > '8')
            throw new FormatException($"Casa inválida: '{name}'.");
        return Of(name[0] - 'a', name[1] - '1');
    }

    public static bool TryParse(string? name, out int square)
    {
        square = -1;
        if (name is not { Length: 2 } || name[0] is < 'a' or > 'h' || name[1] is < '1' or > '8') return false;
        square = Of(name[0] - 'a', name[1] - '1');
        return true;
    }
}
