using System.Security.Cryptography;

namespace FatalChess.Api.Games;

internal static class Ids
{
    private const string Alphabet = "abcdefghijkmnpqrstuvwxyz23456789"; // sem caracteres ambíguos

    /// <summary>Id curto e legível para o link de convite.</summary>
    public static string NewGameId() => RandomNumberGenerator.GetString(Alphabet, 10);

    /// <summary>Token secreto do jogador e código de convite (256 bits).</summary>
    public static string NewToken() =>
        Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)).TrimEnd('=').Replace('+', '-').Replace('/', '_');
}
