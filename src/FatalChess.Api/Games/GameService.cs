namespace FatalChess.Api.Games;

/// <summary>Casos de uso das partidas, usados pela API REST e pelo hub SignalR.</summary>
public sealed class GameService(
    GameStore store,
    TimeProvider time,
    IGameNotifier notifier,
    Microsoft.Extensions.Options.IOptions<GameExpirationOptions>? options = null)
{
    private readonly int _maxActiveGames = options?.Value.MaxActiveGames ?? new GameExpirationOptions().MaxActiveGames;

    public const int MaxNicknameLength = 20;

    private DateTimeOffset Now => time.GetUtcNow();

    /// <summary>Cria a partida, ou retorna null se o servidor atingiu o teto de partidas.</summary>
    public JoinResponse? Create(CreateGameRequest request)
    {
        var session = store.TryCreate(request.Mode, _maxActiveGames);
        if (session is null) return null;

        if (request.Minutes is { } minutes)
            session.ConfigureClock(TimeSpan.FromMinutes(minutes), TimeSpan.FromSeconds(request.IncrementSeconds ?? 0));

        var (token, role) = session.SeatCreator(CleanNickname(request.Nickname), request.Color);
        return new JoinResponse(session.Id, token, role, session.ToState(Now));
    }

    public async Task<JoinResponse?> JoinAsync(string id, JoinRequest request)
    {
        if (!store.TryGet(id, out var session)) return null;

        var before = session.RoleOf(request.Token);
        var (token, role) = session.Join(request.Token, CleanNickname(request.Nickname), Now);
        if (before == PlayerRole.Spectator && role != PlayerRole.Spectator) await notifier.GameUpdatedAsync(session);

        return new JoinResponse(session.Id, token, role, session.ToState(Now));
    }

    public GameStateDto? GetState(string id) => store.TryGet(id, out var session) ? session.ToState(Now) : null;

    public string? GetPgn(string id) => store.TryGet(id, out var session) ? session.ToPgn() : null;

    public Task<(GameStateDto? State, ActionError Error)> MoveAsync(string id, string token, string uci) =>
        ActAsync(id, session => session.TryMove(token, uci, Now));

    public Task<(GameStateDto? State, ActionError Error)> ResignAsync(string id, string token) =>
        ActAsync(id, session => session.Resign(token, Now));

    public Task<(GameStateDto? State, ActionError Error)> OfferDrawAsync(string id, string token) =>
        ActAsync(id, session => session.OfferDraw(token, Now));

    public Task<(GameStateDto? State, ActionError Error)> AcceptDrawAsync(string id, string token) =>
        ActAsync(id, session => session.AcceptDraw(token, Now));

    public Task<(GameStateDto? State, ActionError Error)> DeclineDrawAsync(string id, string token) =>
        ActAsync(id, session => session.DeclineDraw(token, Now));

    public static string CleanNickname(string? nickname)
    {
        var clean = new string((nickname ?? "").Where(c => !char.IsControl(c)).ToArray()).Trim();
        if (clean.Length == 0) return "Convidado";
        return clean.Length > MaxNicknameLength ? clean[..MaxNicknameLength] : clean;
    }

    private async Task<(GameStateDto? State, ActionError Error)> ActAsync(string id, Func<GameSession, ActionError> action)
    {
        if (!store.TryGet(id, out var session)) return (null, ActionError.GameNotFound);

        var error = action(session);
        if (error != ActionError.None) return (null, error);

        await notifier.GameUpdatedAsync(session);
        return (session.ToState(Now), ActionError.None);
    }
}
