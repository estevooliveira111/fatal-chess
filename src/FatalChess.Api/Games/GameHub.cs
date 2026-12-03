using System.Collections.Concurrent;
using Microsoft.AspNetCore.SignalR;

namespace FatalChess.Api.Games;

/// <summary>
/// Tempo real da partida. Cliente → servidor: JoinGame, MakeMove, Resign, OfferDraw, AcceptDraw, DeclineDraw.
/// O token do jogador vem da conexão (accessTokenFactory: cabeçalho Authorization ou access_token
/// no handshake do WebSocket), nunca dos parâmetros dos métodos.
/// Servidor → cliente: GameUpdated(state), MoveRejected(error), GameOver(state), GameExpired(id).
/// </summary>
public sealed class GameHub(GameStore store, GameService service, IGameNotifier notifier, TimeProvider time, FailedAttempts attempts) : Hub
{
    public const string Path = "/hubs/game";

    /// <summary>Conexão → (partida, token) para saber quem saiu quando a conexão cai.</summary>
    private static readonly ConcurrentDictionary<string, (string GameId, string? Token)> Subscriptions = new();

    private const string TokenKey = "token";

    /// <summary>Token da conexão: lido uma vez, no handshake.</summary>
    private string Token => Context.Items.TryGetValue(TokenKey, out var t) && t is string s ? s : "";

    public override Task OnConnectedAsync()
    {
        var http = Context.GetHttpContext();
        var token = http is null ? null : GameEndpoints.BearerToken(http);
        // Browsers não mandam cabeçalho no WebSocket: o SignalR põe o token em access_token só no handshake.
        if (string.IsNullOrEmpty(token)) token = http?.Request.Query["access_token"].ToString();
        Context.Items[TokenKey] = token ?? "";
        return base.OnConnectedAsync();
    }

    public async Task<GameStateDto> JoinGame(string gameId)
    {
        var token = Token;
        // Só jogador entra no grupo da partida (e recebe os lances ao vivo).
        if (!service.TryGetForPlayer(gameId, token, out var session))
        {
            var ip = FailedAttempts.KeyOf(Context.GetHttpContext());
            if (attempts.IsBlocked(ip)) throw new HubException(ActionError.TooManyAttempts.Message());
            attempts.RecordFailure(ip);
            throw new HubException(ActionError.GameNotFound.Message());
        }

        if (Subscriptions.TryRemove(Context.ConnectionId, out var previous))
            await LeaveAsync(previous.GameId, previous.Token);

        session.Connect(token, time.GetUtcNow());
        Subscriptions[Context.ConnectionId] = (gameId, token);
        await Groups.AddToGroupAsync(Context.ConnectionId, gameId);
        await notifier.GameUpdatedAsync(session);
        return session.ToState(time.GetUtcNow());
    }

    public async Task<ErrorResponse?> MakeMove(string gameId, string uci)
    {
        var (_, error) = await service.MoveAsync(gameId, Token, uci);
        if (error == ActionError.None) return null;

        var response = new ErrorResponse(error, error.Message());
        await Clients.Caller.SendAsync("MoveRejected", response);
        return response;
    }

    public async Task<ErrorResponse?> Resign(string gameId) =>
        ToError((await service.ResignAsync(gameId, Token)).Error);

    public async Task<ErrorResponse?> OfferDraw(string gameId) =>
        ToError((await service.OfferDrawAsync(gameId, Token)).Error);

    public async Task<ErrorResponse?> AcceptDraw(string gameId) =>
        ToError((await service.AcceptDrawAsync(gameId, Token)).Error);

    public async Task<ErrorResponse?> DeclineDraw(string gameId) =>
        ToError((await service.DeclineDrawAsync(gameId, Token)).Error);

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        if (Subscriptions.TryRemove(Context.ConnectionId, out var sub)) await LeaveAsync(sub.GameId, sub.Token);
        await base.OnDisconnectedAsync(exception);
    }

    private async Task LeaveAsync(string gameId, string? token)
    {
        if (!store.TryGet(gameId, out var session)) return;
        session.Disconnect(token, time.GetUtcNow());
        await notifier.GameUpdatedAsync(session);
    }

    private static ErrorResponse? ToError(ActionError error) =>
        error == ActionError.None ? null : new ErrorResponse(error, error.Message());
}

public sealed class SignalRGameNotifier(IHubContext<GameHub> hub, TimeProvider time) : IGameNotifier
{
    public async Task GameUpdatedAsync(GameSession session)
    {
        var state = session.ToState(time.GetUtcNow());
        var group = hub.Clients.Group(session.Id);
        await group.SendAsync("GameUpdated", state);
        if (state.Status != Engine.GameStatus.InProgress) await group.SendAsync("GameOver", state);
    }

    public Task GameRemovedAsync(string gameId) => hub.Clients.Group(gameId).SendAsync("GameExpired", gameId);
}
