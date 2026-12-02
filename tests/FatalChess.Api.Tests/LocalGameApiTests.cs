using System.Net;
using FatalChess.Api.Games;
using FatalChess.Engine;
using Microsoft.AspNetCore.Mvc.Testing;

namespace FatalChess.Api.Tests;

public class LocalGameApiTests(WebApplicationFactory<Program> factory) : IClassFixture<WebApplicationFactory<Program>>
{
    private readonly HttpClient _client = factory.CreateClient();

    private Task<JoinResponse> CriarLocal() => _client.CreateGame(new CreateGameRequest(GameMode.Local));

    [Fact]
    public async Task CriarPartidaLocal_DevolveTokenEEstadoInicial()
    {
        var response = await _client.PostJson("/api/games", new CreateGameRequest(GameMode.Local));

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var created = await response.Read<JoinResponse>();
        Assert.Equal(PlayerRole.Both, created.Role);
        Assert.False(string.IsNullOrEmpty(created.Token));
        Assert.Equal(Position.StartFen, created.State.Fen);
        Assert.Equal(20, created.State.LegalMoves.Count);
        Assert.Equal(GameStatus.InProgress, created.State.Status);
        Assert.False(created.State.WaitingForOpponent);
        Assert.Equal($"/api/games/{created.GameId}", response.Headers.Location?.ToString());
    }

    [Fact]
    public async Task ConsultarPartida()
    {
        var created = await CriarLocal();

        var state = await (await _client.GetAsync($"/api/games/{created.GameId}", TestContext.Current.CancellationToken))
            .Read<GameStateDto>();

        Assert.Equal(created.GameId, state.Id);
    }

    [Fact]
    public async Task PartidaInexistente_404()
    {
        var response = await _client.GetAsync("/api/games/naoexiste", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal(ActionError.GameNotFound, (await response.Read<ErrorResponse>()).Error);
    }

    [Fact]
    public async Task PartidaLocal_MesmoTokenJogaAsDuasCores()
    {
        var created = await CriarLocal();

        var r1 = await _client.PostJson($"/api/games/{created.GameId}/moves", new MoveRequest(created.Token!, "e2e4"));
        var r2 = await _client.PostJson($"/api/games/{created.GameId}/moves", new MoveRequest(created.Token!, "e7e5"));

        Assert.Equal(HttpStatusCode.OK, r1.StatusCode);
        Assert.Equal(HttpStatusCode.OK, r2.StatusCode);
        var state = await r2.Read<GameStateDto>();
        Assert.Equal(["e4", "e5"], state.SanMoves);
        Assert.Equal(Color.White, state.SideToMove);
        Assert.Equal(new LastMoveDto("e7", "e5", "e7e5", "e5", PieceType.Pawn, null), state.LastMove);
    }

    [Fact]
    public async Task LanceIlegal_400()
    {
        var created = await CriarLocal();

        var response = await _client.PostJson($"/api/games/{created.GameId}/moves", new MoveRequest(created.Token!, "e2e5"));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(ActionError.IllegalMove, (await response.Read<ErrorResponse>()).Error);
    }

    [Fact]
    public async Task TokenErrado_403()
    {
        var created = await CriarLocal();

        var response = await _client.PostJson($"/api/games/{created.GameId}/moves", new MoveRequest("token-falso", "e2e4"));

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task Captura_InformaPecaCapturada()
    {
        var created = await CriarLocal();
        foreach (var uci in new[] { "e2e4", "d7d5", "e4d5" })
            await _client.PostJson($"/api/games/{created.GameId}/moves", new MoveRequest(created.Token!, uci));

        var state = (await _client.GetAsync($"/api/games/{created.GameId}", TestContext.Current.CancellationToken))
            .Read<GameStateDto>();

        Assert.Equal(PieceType.Pawn, (await state).LastMove?.Captured);
    }

    [Fact]
    public async Task Mate_TerminaAPartida_EBloqueiaLances()
    {
        var created = await CriarLocal();
        HttpResponseMessage last = null!;
        foreach (var uci in new[] { "f2f3", "e7e5", "g2g4", "d8h4" })
            last = await _client.PostJson($"/api/games/{created.GameId}/moves", new MoveRequest(created.Token!, uci));

        var state = await last.Read<GameStateDto>();
        Assert.Equal(GameStatus.Checkmate, state.Status);
        Assert.Equal(GameResult.BlackWins, state.Result);
        Assert.True(state.IsCheck);
        Assert.Equal("e1", state.CheckSquare);
        Assert.Empty(state.LegalMoves);

        var depois = await _client.PostJson($"/api/games/{created.GameId}/moves", new MoveRequest(created.Token!, "a2a3"));
        Assert.Equal(HttpStatusCode.Conflict, depois.StatusCode);
        Assert.Equal(ActionError.GameOver, (await depois.Read<ErrorResponse>()).Error);
    }

    [Fact]
    public async Task Abandono_LadoDaVezPerde()
    {
        var created = await CriarLocal();

        var response = await _client.PostJson($"/api/games/{created.GameId}/resign", new TokenRequest(created.Token!));

        var state = await response.Read<GameStateDto>();
        Assert.Equal(GameStatus.Resignation, state.Status);
        Assert.Equal(GameResult.BlackWins, state.Result);
    }

    [Fact]
    public async Task EmpateLocal_EImediato()
    {
        var created = await CriarLocal();

        var state = await (await _client.PostJson($"/api/games/{created.GameId}/draw/offer", new TokenRequest(created.Token!)))
            .Read<GameStateDto>();

        Assert.Equal(GameStatus.DrawAgreement, state.Status);
    }

    [Fact]
    public async Task Pgn_DownloadDaPartida()
    {
        var created = await CriarLocal();
        await _client.PostJson($"/api/games/{created.GameId}/moves", new MoveRequest(created.Token!, "e2e4"));

        var response = await _client.GetAsync($"/api/games/{created.GameId}/pgn", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("application/x-chess-pgn", response.Content.Headers.ContentType?.MediaType);
        Assert.Equal($"fatal-chess-{created.GameId}.pgn", response.Content.Headers.ContentDisposition?.FileNameStar);
        var pgn = await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken);
        Assert.Contains("1. e4 *", pgn);
        Assert.Contains("[White \"Brancas\"]", pgn);
    }

    [Fact]
    public async Task CriarComRelogio_DevolveTempos()
    {
        var created = await _client.CreateGame(new CreateGameRequest(GameMode.Local, Minutes: 10, IncrementSeconds: 5));

        Assert.Equal(new ClockDto(600_000, 600_000, null, 5_000), created.State.Clock);
    }

    [Theory]
    [InlineData(0, 0)]
    [InlineData(181, 0)]
    [InlineData(5, 61)]
    public async Task RelogioInvalido_400(int minutos, int incremento)
    {
        var response = await _client.PostJson("/api/games", new CreateGameRequest(GameMode.Online, Minutes: minutos, IncrementSeconds: incremento));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public void Apelido_ELimpoECortado()
    {
        Assert.Equal("Convidado", GameService.CleanNickname("   "));
        Assert.Equal("Convidado", GameService.CleanNickname(null));
        Assert.Equal("Ana", GameService.CleanNickname("  Ana\n "));
        Assert.Equal(20, GameService.CleanNickname(new string('x', 50)).Length);
    }
}
