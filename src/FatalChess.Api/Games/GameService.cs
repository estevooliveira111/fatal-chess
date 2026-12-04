namespace FatalChess.Api.Games;

/// <summary>Casos de uso das partidas, usados pela API REST e pelo hub SignalR.</summary>
public sealed class GameService(
    GameStore store,
    TimeProvider time,
    IGameNotifier notifier,
    Microsoft.Extensions.Options.IOptions<GameExpirationOptions>? options = null,
    BotRunner? bot = null)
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

        var (token, role) = session.SeatCreator(CleanNickname(request.Nickname), request.Color,
            request.Level ?? Engine.BotLevel.Medium);
        // Computador de brancas: já começa pensando no 1º lance.
        bot?.Schedule(session);
        return new JoinResponse(session.Id, token, role, session.ToState(Now));
    }

    /// <summary>Adversário entra pelo convite secreto. O código vale uma vez só.</summary>
    public async Task<JoinResponse?> JoinByInviteAsync(string code, JoinRequest request)
    {
        if (string.IsNullOrEmpty(code)) return null;
        var session = store.All.FirstOrDefault(s => s.HasInvite(code));
        if (session?.JoinByInvite(code, CleanNickname(request.Nickname), Now) is not { } seat) return null;

        await notifier.GameUpdatedAsync(session);
        return new JoinResponse(session.Id, seat.Token, seat.Role, session.ToState(Now));
    }

    /// <summary>Estado da partida, só para quem joga nela. Para os outros, a partida "não existe".</summary>
    public GameStateDto? GetState(string id, string? token) =>
        TryGetForPlayer(id, token, out var session) ? session.ToState(Now) : null;

    public string? GetPgn(string id, string? token) =>
        TryGetForPlayer(id, token, out var session) ? session.ToPgn() : null;

    /// <summary>Acha a partida só se o token for de um jogador dela.</summary>
    public bool TryGetForPlayer(string id, string? token,
        [System.Diagnostics.CodeAnalysis.NotNullWhen(true)] out GameSession? session) =>
        store.TryGet(id, out session) && session.RoleOf(token) != PlayerRole.None;

    public async Task<(GameStateDto? State, ActionError Error)> MoveAsync(string id, string token, string uci)
    {
        var outcome = await ActAsync(id, session => session.TryMove(token, uci, Now));
        // Contra o computador: a resposta dele vem depois, pelo tempo real (GameUpdated).
        if (outcome.Error == ActionError.None && bot is not null && store.TryGet(id, out var session)) bot.Schedule(session);
        return outcome;
    }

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
