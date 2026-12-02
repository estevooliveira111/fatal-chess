namespace FatalChess.Engine;

/// <summary>
/// Conta as posições alcançáveis em N meios-lances. Comparado com valores conhecidos,
/// prova que a geração de lances está correta.
/// </summary>
public static class Perft
{
    public static long Count(Position position, int depth)
    {
        if (depth == 0) return 1;

        var moves = MoveGenerator.GenerateLegal(position);
        if (depth == 1) return moves.Count;

        long nodes = 0;
        foreach (var move in moves) nodes += Count(position.Apply(move), depth - 1);
        return nodes;
    }

    /// <summary>Contagem por lance (útil para achar a diferença quando um perft falha).</summary>
    public static Dictionary<string, long> Divide(Position position, int depth)
    {
        var result = new Dictionary<string, long>();
        foreach (var move in MoveGenerator.GenerateLegal(position))
            result[move.ToUci()] = Count(position.Apply(move), depth - 1);
        return result;
    }
}
