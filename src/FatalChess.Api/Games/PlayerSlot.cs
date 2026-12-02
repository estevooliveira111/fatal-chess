namespace FatalChess.Api.Games;

public sealed class PlayerSlot(string token, string nickname)
{
    public string Token { get; } = token;

    public string Nickname { get; } = nickname;

    /// <summary>Conexões SignalR abertas deste jogador (várias abas contam).</summary>
    public int Connections { get; set; }
}
