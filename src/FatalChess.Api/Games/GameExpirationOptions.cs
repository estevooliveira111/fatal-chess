namespace FatalChess.Api.Games;

/// <summary>Quanto tempo cada partida pode ficar na memória. Configurável em "GameExpiration".</summary>
public sealed class GameExpirationOptions
{
    public const string Section = "GameExpiration";

    /// <summary>Sala online criada e ninguém entrou.</summary>
    public TimeSpan WaitingForOpponent { get; set; } = TimeSpan.FromMinutes(10);

    /// <summary>Partida sem jogadas e sem ninguém conectado.</summary>
    public TimeSpan Inactive { get; set; } = TimeSpan.FromMinutes(30);

    /// <summary>Tempo para ver o resultado e baixar o PGN depois do fim.</summary>
    public TimeSpan AfterFinished { get; set; } = TimeSpan.FromMinutes(5);

    /// <summary>Limite sem nenhuma ação de jogo, mesmo com gente conectada (conexões não renovam).</summary>
    public TimeSpan MaxIdle { get; set; } = TimeSpan.FromHours(2);

    /// <summary>Tempo de vida máximo de qualquer partida, desde a criação.</summary>
    public TimeSpan MaxLifetime { get; set; } = TimeSpan.FromHours(12);

    /// <summary>Teto de partidas simultâneas na memória (protege o servidor).</summary>
    public int MaxActiveGames { get; set; } = 5_000;

    /// <summary>De quanto em quanto tempo a limpeza (e a checagem dos relógios) roda.</summary>
    public TimeSpan SweepInterval { get; set; } = TimeSpan.FromSeconds(1);
}
