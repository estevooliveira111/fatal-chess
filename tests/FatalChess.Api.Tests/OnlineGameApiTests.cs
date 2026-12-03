using System.Net;
using FatalChess.Api.Games;
using FatalChess.Engine;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace FatalChess.Api.Tests;

public class OnlineGameApiTests(WebApplicationFactory<Program> factory) : IClassFixture<WebApplicationFactory<Program>>
{
    // Muitas partidas por teste: o limite de criação por IP fica alto aqui (ele tem testes próprios em RateLimitTests).
    private readonly HttpClient _client = factory
        .WithWebHostBuilder(b => b.UseSetting("RateLimit:CreateGamesPerWindow", "10000"))
        .CreateClient();

    private async Task<(JoinResponse Brancas, JoinResponse Pretas)> CriarEEntrar()
    {
        var brancas = await _client.CreateGame(new CreateGameRequest(GameMode.Online, "Ana", ColorChoice.White));
        var pretas = await (await _client.PostJson($"/api/games/{brancas.GameId}/join", new JoinRequest("Bruno")))
            .Read<JoinResponse>();
        return (brancas, pretas);
    }

    private Task<HttpResponseMessage> Jogar(string id, string token, string uci) =>
        _client.PostJson($"/api/games/{id}/moves", new MoveRequest(token, uci));

    [Fact]
    public async Task CriarOnline_EscolhendoCor_AguardaAdversario()
    {
        var created = await _client.CreateGame(new CreateGameRequest(GameMode.Online, "Ana", ColorChoice.Black));

        Assert.Equal(PlayerRole.Black, created.Role);
        Assert.True(created.State.WaitingForOpponent);
        Assert.Equal("Ana", created.State.Players.Black?.Nickname);
        Assert.Null(created.State.Players.White);
    }

    [Fact]
    public async Task CriarOnline_CorAleatoria_EBrancaOuPreta()
    {
        var created = await _client.CreateGame(new CreateGameRequest(GameMode.Online));

        Assert.Contains(created.Role, new[] { PlayerRole.White, PlayerRole.Black });
    }

    [Fact]
    public async Task SegundoJogador_EntraPeloLink_ComACorQueSobrou()
    {
        var (brancas, pretas) = await CriarEEntrar();

        Assert.Equal(PlayerRole.Black, pretas.Role);
        Assert.NotNull(pretas.Token);
        Assert.NotEqual(brancas.Token, pretas.Token);
        Assert.False(pretas.State.WaitingForOpponent);
        Assert.Equal("Bruno", pretas.State.Players.Black?.Nickname);
    }

    [Fact]
    public async Task TerceiroVisitante_PartidaCheia_NaoEntraENaoVe()
    {
        var (brancas, _) = await CriarEEntrar();

        var terceiro = await _client.PostJson($"/api/games/{brancas.GameId}/join", new JoinRequest("Carla"));

        Assert.Equal(HttpStatusCode.NotFound, terceiro.StatusCode);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("token-errado")]
    public async Task SemTokenDeJogador_EstadoEPgnRespondem404(string? token)
    {
        var (brancas, _) = await CriarEEntrar();

        var estado = await _client.GetAs($"/api/games/{brancas.GameId}", token);
        var pgn = await _client.GetAs($"/api/games/{brancas.GameId}/pgn", token);

        Assert.Equal(HttpStatusCode.NotFound, estado.StatusCode);
        Assert.Equal(ActionError.GameNotFound, (await estado.Read<ErrorResponse>()).Error);
        Assert.Equal(HttpStatusCode.NotFound, pgn.StatusCode);
    }

    [Fact]
    public async Task TokenDeOutraPartida_404()
    {
        var (brancas, _) = await CriarEEntrar();
        var (outra, _) = await CriarEEntrar();

        var response = await _client.GetAs($"/api/games/{brancas.GameId}", outra.Token);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task OsDoisJogadores_VeemAPartida()
    {
        var (brancas, pretas) = await CriarEEntrar();

        Assert.Equal(HttpStatusCode.OK, (await _client.GetAs($"/api/games/{brancas.GameId}", brancas.Token)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await _client.GetAs($"/api/games/{brancas.GameId}", pretas.Token)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await _client.GetAs($"/api/games/{brancas.GameId}/pgn", pretas.Token)).StatusCode);
    }

    [Fact]
    public async Task TokenNoCabecalho_SemPrefixoBearer_NaoVale()
    {
        var (brancas, _) = await CriarEEntrar();
        var request = new HttpRequestMessage(HttpMethod.Get, $"/api/games/{brancas.GameId}");
        request.Headers.TryAddWithoutValidation("Authorization", brancas.Token);

        var response = await _client.SendAsync(request, TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task EstadoDaPartida_NaoTemMaisContagemDeEspectadores()
    {
        var (brancas, _) = await CriarEEntrar();

        var json = await (await _client.GetAs($"/api/games/{brancas.GameId}", brancas.Token))
            .Content.ReadAsStringAsync(TestContext.Current.CancellationToken);

        Assert.DoesNotContain("spectator", json, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task EntrarComToken_VoltaParaOMesmoLugar()
    {
        var (brancas, _) = await CriarEEntrar();

        var denovo = await (await _client.PostJson($"/api/games/{brancas.GameId}/join", new JoinRequest(null, brancas.Token)))
            .Read<JoinResponse>();

        Assert.Equal(PlayerRole.White, denovo.Role);
        Assert.Equal(brancas.Token, denovo.Token);
    }

    [Fact]
    public async Task EntrarEmPartidaInexistente_404()
    {
        var response = await _client.PostJson("/api/games/naoexiste/join", new JoinRequest("X"));

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task SemAdversario_NaoPodeJogar()
    {
        var created = await _client.CreateGame(new CreateGameRequest(GameMode.Online, "Ana", ColorChoice.White));

        var response = await Jogar(created.GameId, created.Token!, "e2e4");

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal(ActionError.WaitingForOpponent, (await response.Read<ErrorResponse>()).Error);
    }

    [Fact]
    public async Task ServidorValida_AVezDoJogadorCerto()
    {
        var (brancas, pretas) = await CriarEEntrar();

        var pretasAntes = await Jogar(brancas.GameId, pretas.Token!, "e7e5");
        Assert.Equal(HttpStatusCode.Conflict, pretasAntes.StatusCode);
        Assert.Equal(ActionError.NotYourTurn, (await pretasAntes.Read<ErrorResponse>()).Error);

        Assert.Equal(HttpStatusCode.OK, (await Jogar(brancas.GameId, brancas.Token!, "e2e4")).StatusCode);

        var brancasDeNovo = await Jogar(brancas.GameId, brancas.Token!, "d2d4");
        Assert.Equal(ActionError.NotYourTurn, (await brancasDeNovo.Read<ErrorResponse>()).Error);

        Assert.Equal(HttpStatusCode.OK, (await Jogar(brancas.GameId, pretas.Token!, "e7e5")).StatusCode);
    }

    [Fact]
    public async Task Brancas_NaoPodemMoverPecaPreta()
    {
        var (brancas, _) = await CriarEEntrar();

        var response = await Jogar(brancas.GameId, brancas.Token!, "e7e5");

        Assert.Equal(ActionError.IllegalMove, (await response.Read<ErrorResponse>()).Error);
    }

    [Fact]
    public async Task Abandono_PerdeQuemAbandonou_MesmoForaDaVez()
    {
        var (brancas, pretas) = await CriarEEntrar();

        var state = await (await _client.PostJson($"/api/games/{brancas.GameId}/resign", new TokenRequest(pretas.Token!)))
            .Read<GameStateDto>();

        Assert.Equal(GameStatus.Resignation, state.Status);
        Assert.Equal(GameResult.WhiteWins, state.Result);
    }

    [Fact]
    public async Task Empate_PropostoEAceito()
    {
        var (brancas, pretas) = await CriarEEntrar();
        var id = brancas.GameId;

        var proposto = await (await _client.PostJson($"/api/games/{id}/draw/offer", new TokenRequest(brancas.Token!)))
            .Read<GameStateDto>();
        Assert.Equal(Color.White, proposto.DrawOfferedBy);
        Assert.Equal(GameStatus.InProgress, proposto.Status);

        // Quem propôs não pode aceitar a própria proposta.
        var errado = await _client.PostJson($"/api/games/{id}/draw/accept", new TokenRequest(brancas.Token!));
        Assert.Equal(ActionError.NoDrawOffer, (await errado.Read<ErrorResponse>()).Error);

        var aceito = await (await _client.PostJson($"/api/games/{id}/draw/accept", new TokenRequest(pretas.Token!)))
            .Read<GameStateDto>();
        Assert.Equal(GameStatus.DrawAgreement, aceito.Status);
        Assert.Equal(GameResult.Draw, aceito.Result);
    }

    [Fact]
    public async Task Empate_Recusado()
    {
        var (brancas, pretas) = await CriarEEntrar();
        var id = brancas.GameId;
        await _client.PostJson($"/api/games/{id}/draw/offer", new TokenRequest(pretas.Token!));

        var recusado = await (await _client.PostJson($"/api/games/{id}/draw/decline", new TokenRequest(brancas.Token!)))
            .Read<GameStateDto>();

        Assert.Null(recusado.DrawOfferedBy);
        Assert.Equal(GameStatus.InProgress, recusado.Status);
    }

    [Fact]
    public async Task Empate_PropostasDosDoisLados_ViramAcordo()
    {
        var (brancas, pretas) = await CriarEEntrar();
        var id = brancas.GameId;
        await _client.PostJson($"/api/games/{id}/draw/offer", new TokenRequest(brancas.Token!));

        var state = await (await _client.PostJson($"/api/games/{id}/draw/offer", new TokenRequest(pretas.Token!)))
            .Read<GameStateDto>();

        Assert.Equal(GameStatus.DrawAgreement, state.Status);
    }

    [Fact]
    public async Task Lance_CancelaPropostaDeEmpate()
    {
        var (brancas, pretas) = await CriarEEntrar();
        var id = brancas.GameId;
        await _client.PostJson($"/api/games/{id}/draw/offer", new TokenRequest(pretas.Token!));

        var state = await (await Jogar(id, brancas.Token!, "e2e4")).Read<GameStateDto>();

        Assert.Null(state.DrawOfferedBy);
    }

    [Fact]
    public async Task Espectador_NaoPodeJogar()
    {
        var (brancas, _) = await CriarEEntrar();

        var response = await Jogar(brancas.GameId, "qualquer", "e2e4");

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }
}
