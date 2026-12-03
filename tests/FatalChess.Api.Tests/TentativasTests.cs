using System.Net;
using System.Text.Json;
using System.Text.Json.Serialization;
using FatalChess.Api.Games;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace FatalChess.Api.Tests;

/// <summary>S5: limite de tentativas erradas por IP (id, token e convite) e respostas iguais.</summary>
public sealed class TentativasTests : IClassFixture<WebApplicationFactory<Program>>
{
    private const int Limite = 5;
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private readonly WebApplicationFactory<Program> _factory;
    private readonly HttpClient _client;

    public TentativasTests(WebApplicationFactory<Program> factory)
    {
        // Servidor próprio por teste (o contador é por servidor) com limite baixo.
        _factory = factory.WithWebHostBuilder(b => b.UseSetting("RateLimit:FailedAttemptsPerWindow", Limite.ToString()));
        _client = _factory.CreateClient();
    }

    [Fact]
    public async Task IdsErrados_PassandoDoLimite_429()
    {
        for (var i = 0; i < Limite; i++)
            Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAs($"/api/games/chute{i}", "x")).StatusCode);

        var bloqueado = await _client.GetAs("/api/games/mais-um", "x");

        Assert.Equal(HttpStatusCode.TooManyRequests, bloqueado.StatusCode);
        Assert.Equal(ActionError.TooManyAttempts, (await bloqueado.Read<ErrorResponse>()).Error);
    }

    [Fact]
    public async Task IpBloqueado_JogadorComTokenCertoContinuaJogando()
    {
        // Mesmo IP (ex.: operadora do celular): alguém tentando adivinhar não derruba quem joga de verdade.
        var partida = await _client.CreateGame(new CreateGameRequest(GameMode.Local));
        for (var i = 0; i < Limite; i++) await _client.GetAs($"/api/games/{partida.GameId}", "token-errado");
        Assert.Equal(HttpStatusCode.TooManyRequests, (await _client.GetAs($"/api/games/{partida.GameId}", "token-errado")).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await _client.GetAs($"/api/games/{partida.GameId}", partida.Token)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await _client.PostAs($"/api/games/{partida.GameId}/moves", partida.Token, new MoveRequest("e2e4"))).StatusCode);
    }

    [Fact]
    public async Task Acertos_NaoContamParaOLimite()
    {
        var partida = await _client.CreateGame(new CreateGameRequest(GameMode.Local));

        for (var i = 0; i < Limite * 3; i++)
            Assert.Equal(HttpStatusCode.OK, (await _client.GetAs($"/api/games/{partida.GameId}", partida.Token)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await _client.PostAs($"/api/games/{partida.GameId}/moves", partida.Token, new MoveRequest("e2e4"))).StatusCode);
    }

    [Fact]
    public async Task ConvitesErrados_PassandoDoLimite_429()
    {
        for (var i = 0; i < Limite; i++)
            Assert.Equal(HttpStatusCode.NotFound,
                (await _client.PostJson($"/api/invites/chute{i}/join", new JoinRequest("X"))).StatusCode);

        var bloqueado = await _client.PostJson("/api/invites/mais-um/join", new JoinRequest("X"));

        Assert.Equal(HttpStatusCode.TooManyRequests, bloqueado.StatusCode);
    }

    [Fact]
    public async Task ErrosEmRotasDiferentes_SomamNoMesmoContador()
    {
        var partida = await _client.CreateGame(new CreateGameRequest(GameMode.Local));
        await _client.GetAs("/api/games/chute", null);
        await _client.GetAs($"/api/games/{partida.GameId}/pgn", "errado");
        await _client.PostAs($"/api/games/{partida.GameId}/moves", "errado", new MoveRequest("e2e4"));
        await _client.PostAs($"/api/games/{partida.GameId}/resign", "errado");
        await _client.PostJson("/api/invites/chute/join", new JoinRequest("X"));

        Assert.Equal(HttpStatusCode.TooManyRequests, (await _client.GetAs("/api/games/qualquer", "x")).StatusCode);
    }

    [Fact]
    public async Task Hub_TokensErrados_PassandoDoLimite_Bloqueia()
    {
        var partida = await _client.CreateGame(new CreateGameRequest(GameMode.Local));
        var server = _factory.Server;
        await using var connection = new HubConnectionBuilder()
            .WithUrl(new Uri(server.BaseAddress, GameHub.Path), o =>
            {
                o.HttpMessageHandlerFactory = _ => server.CreateHandler();
                o.Transports = HttpTransportType.LongPolling;
                o.AccessTokenProvider = () => Task.FromResult<string?>("token-errado");
            })
            .AddJsonProtocol(o => o.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.CamelCase)))
            .Build();
        await connection.StartAsync(Ct);

        for (var i = 0; i < Limite; i++)
        {
            var erro = await Assert.ThrowsAsync<HubException>(() => connection.InvokeAsync<GameStateDto>("JoinGame", partida.GameId, Ct));
            Assert.Contains("não encontrada", erro.Message);
        }

        var bloqueado = await Assert.ThrowsAsync<HubException>(() => connection.InvokeAsync<GameStateDto>("JoinGame", partida.GameId, Ct));
        Assert.Contains("Muitas tentativas", bloqueado.Message);
        // O bloqueio vale para os erros na API também (mesmo IP)...
        Assert.Equal(HttpStatusCode.TooManyRequests, (await _client.GetAs($"/api/games/{partida.GameId}", "errado")).StatusCode);
        // ...mas não para quem tem o token certo.
        Assert.Equal(HttpStatusCode.OK, (await _client.GetAs($"/api/games/{partida.GameId}", partida.Token)).StatusCode);
    }

    [Fact]
    public async Task NaoExiste_ETokenErrado_RespondemIgual()
    {
        var partida = await _client.CreateGame(new CreateGameRequest(GameMode.Local));

        var naoExiste = await _client.PostAs("/api/games/naoexiste/moves", partida.Token, new MoveRequest("e2e4"));
        var tokenErrado = await _client.PostAs($"/api/games/{partida.GameId}/moves", "errado", new MoveRequest("e2e4"));

        Assert.Equal(naoExiste.StatusCode, tokenErrado.StatusCode);
        Assert.Equal(await naoExiste.Content.ReadAsStringAsync(Ct), await tokenErrado.Content.ReadAsStringAsync(Ct));
    }

    [Fact]
    public void JanelaPassou_ContadorRecomeca()
    {
        var time = new Microsoft.Extensions.Time.Testing.FakeTimeProvider();
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["RateLimit:FailedAttemptsPerWindow"] = "2" })
            .Build();
        var attempts = new FailedAttempts(time, config);

        attempts.RecordFailure("ip");
        attempts.RecordFailure("ip");
        Assert.True(attempts.IsBlocked("ip"));
        Assert.False(attempts.IsBlocked("outro-ip"));

        time.Advance(TimeSpan.FromMinutes(10));
        Assert.False(attempts.IsBlocked("ip"));
    }
}
