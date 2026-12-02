using System.Collections.Concurrent;

namespace FatalChess.Api.Games;

/// <summary>Partidas vivas, só em memória. Nada é gravado em disco.</summary>
public sealed class GameStore(TimeProvider time)
{
    private readonly ConcurrentDictionary<string, GameSession> _games = new();
    private readonly Lock _createLock = new();

    public int Count => _games.Count;

    public GameSession Create(GameMode mode) =>
        TryCreate(mode, int.MaxValue) ?? throw new InvalidOperationException("Limite de partidas atingido.");

    /// <summary>Cria a partida só se houver menos de <paramref name="maxGames"/> (checagem atômica).</summary>
    public GameSession? TryCreate(GameMode mode, int maxGames)
    {
        lock (_createLock)
        {
            if (_games.Count >= maxGames) return null;
            while (true)
            {
                var session = new GameSession(Ids.NewGameId(), mode, time.GetUtcNow());
                if (_games.TryAdd(session.Id, session)) return session;
            }
        }
    }

    public bool TryGet(string id, [System.Diagnostics.CodeAnalysis.NotNullWhen(true)] out GameSession? session) =>
        _games.TryGetValue(id, out session);

    public bool Remove(string id) => _games.TryRemove(id, out _);

    public IEnumerable<GameSession> All => _games.Values;
}
