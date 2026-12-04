using Microsoft.AspNetCore.Http.HttpResults;

namespace FatalChess.Api.Games;

public static class GameEndpoints
{
    /// <summary>Limite de criação de partidas por IP (ver Program.cs).</summary>
    public const string CreateGamePolicy = "create-game";

    public static IEndpointRouteBuilder MapGameEndpoints(this IEndpointRouteBuilder app)
    {
        var games = app.MapGroup("/api/games");

        games.MapPost("/", (CreateGameRequest request, GameService service) =>
        {
            if (request.Minutes is < 1 or > 180 || request.IncrementSeconds is < 0 or > 60
                || !Enum.IsDefined(request.Mode) || request.Level is { } level && !Enum.IsDefined(level))
                return Error(ActionError.InvalidRequest);

            var response = service.Create(request);
            return response is null
                ? Error(ActionError.ServerFull)
                : Results.Created($"/api/games/{response.GameId}", response);
        }).RequireRateLimiting(CreateGamePolicy);

        // Rotas que recebem id/token/convite: IP com erros demais leva 429 (contra quem tenta adivinhar).
        var guarded = games.MapGroup("/").AddEndpointFilter<GuessingGuard>();

        // Partida privada: estado e PGN só com o token do jogador (Authorization: Bearer <token>).
        guarded.MapGet("/{id}", (string id, HttpContext http, GameService service) =>
            service.GetState(id, BearerToken(http)) is { } state ? Results.Ok(state) : Error(ActionError.GameNotFound));

        guarded.MapGet("/{id}/pgn", (string id, HttpContext http, GameService service) =>
            service.GetPgn(id, BearerToken(http)) is { } pgn
                ? Results.File(System.Text.Encoding.UTF8.GetBytes(pgn), "application/x-chess-pgn", $"fatal-chess-{id}.pgn")
                : Error(ActionError.GameNotFound));

        // Ações: o token vem só do cabeçalho Authorization (nunca do corpo nem da URL).
        guarded.MapPost("/{id}/moves", async (string id, MoveRequest request, HttpContext http, GameService service) =>
            ToResult(await service.MoveAsync(id, BearerToken(http) ?? "", request.Uci)));

        guarded.MapPost("/{id}/resign", async (string id, HttpContext http, GameService service) =>
            ToResult(await service.ResignAsync(id, BearerToken(http) ?? "")));

        guarded.MapPost("/{id}/draw/offer", async (string id, HttpContext http, GameService service) =>
            ToResult(await service.OfferDrawAsync(id, BearerToken(http) ?? "")));

        guarded.MapPost("/{id}/draw/accept", async (string id, HttpContext http, GameService service) =>
            ToResult(await service.AcceptDrawAsync(id, BearerToken(http) ?? "")));

        guarded.MapPost("/{id}/draw/decline", async (string id, HttpContext http, GameService service) =>
            ToResult(await service.DeclineDrawAsync(id, BearerToken(http) ?? "")));

        // Convite secreto de uso único: o id da partida sozinho não deixa ninguém entrar.
        app.MapPost("/api/invites/{code}/join", async (string code, JoinRequest request, GameService service) =>
            await service.JoinByInviteAsync(code, request) is { } response
                ? Results.Ok(response)
                : Error(ActionError.InvalidInvite))
            .AddEndpointFilter<GuessingGuard>();

        return app;
    }

    /// <summary>Token do cabeçalho <c>Authorization: Bearer &lt;token&gt;</c>, ou null.</summary>
    public static string? BearerToken(HttpContext http)
    {
        var header = http.Request.Headers.Authorization.ToString();
        const string prefix = "Bearer ";
        return header.StartsWith(prefix, StringComparison.OrdinalIgnoreCase) && header.Length > prefix.Length
            ? header[prefix.Length..].Trim()
            : null;
    }

    private static IResult ToResult((GameStateDto? State, ActionError Error) outcome) =>
        outcome.Error == ActionError.None ? TypedResults.Ok(outcome.State) : Error(outcome.Error);

    public static JsonHttpResult<ErrorResponse> Error(ActionError error)
    {
        var status = error switch
        {
            ActionError.GameNotFound or ActionError.InvalidInvite => StatusCodes.Status404NotFound,
            ActionError.NotAPlayer => StatusCodes.Status403Forbidden,
            ActionError.IllegalMove or ActionError.InvalidRequest => StatusCodes.Status400BadRequest,
            ActionError.ServerFull => StatusCodes.Status503ServiceUnavailable,
            ActionError.TooManyAttempts => StatusCodes.Status429TooManyRequests,
            _ => StatusCodes.Status409Conflict,
        };
        return TypedResults.Json(new ErrorResponse(error, error.Message()), statusCode: status);
    }
}
