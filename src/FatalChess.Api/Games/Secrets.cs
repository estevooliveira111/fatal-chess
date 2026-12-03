using System.Security.Cryptography;
using System.Text;

namespace FatalChess.Api.Games;

/// <summary>Comparação de tokens e códigos de convite em tempo constante (não vaza quantos caracteres batem).</summary>
public static class Secrets
{
    public static bool Equal(string? expected, string? given)
    {
        if (expected is null || given is null) return false;
        return CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(expected), Encoding.UTF8.GetBytes(given));
    }
}
