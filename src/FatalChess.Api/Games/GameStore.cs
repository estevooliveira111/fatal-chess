using System.Collections.Concurrent;

namespace FatalChess.Api.Games;

/// <summary>Partidas vivas, só em memória. Nada é gravado em disco.</summary>
public sealed class GameStore(TimeProvider time)
{
    private readonly ConcurrentDictionary<string, GameSession> _games = new();

    public int Count => _games.Count;

    public GameSession Create(GameMode mode)
    {
        while (true)
        {
            var session = new GameSession(Ids.NewGameId(), mode, time.GetUtcNow());
            if (_games.TryAdd(session.Id, session)) return session;
        }
    }

    public bool TryGet(string id, [System.Diagnostics.CodeAnalysis.NotNullWhen(true)] out GameSession? session) =>
        _games.TryGetValue(id, out session);

    public bool Remove(string id) => _games.TryRemove(id, out _);

    public IEnumerable<GameSession> All => _games.Values;
}
