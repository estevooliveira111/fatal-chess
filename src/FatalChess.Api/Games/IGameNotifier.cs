namespace FatalChess.Api.Games;

/// <summary>Avisa quem está assistindo a partida que o estado mudou.</summary>
public interface IGameNotifier
{
    Task GameUpdatedAsync(GameSession session);
}

public sealed class NullGameNotifier : IGameNotifier
{
    public Task GameUpdatedAsync(GameSession session) => Task.CompletedTask;
}
