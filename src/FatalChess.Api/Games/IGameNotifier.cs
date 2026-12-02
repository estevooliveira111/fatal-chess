namespace FatalChess.Api.Games;

/// <summary>Avisa quem está assistindo a partida que o estado mudou.</summary>
public interface IGameNotifier
{
    Task GameUpdatedAsync(GameSession session);

    /// <summary>A partida expirou e foi apagada da memória.</summary>
    Task GameRemovedAsync(string gameId);
}

public sealed class NullGameNotifier : IGameNotifier
{
    public Task GameUpdatedAsync(GameSession session) => Task.CompletedTask;

    public Task GameRemovedAsync(string gameId) => Task.CompletedTask;
}
