using System.Net;
using System.Text.Json;
using System.Text.Json.Serialization;
using FatalChess.Api.Games;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;

namespace FatalChess.Api.Tests;

/// <summary>
/// Critério de aceite do plano de segurança (S1–S7), de ponta a ponta:
/// sem o token da própria partida nada revela que ela existe; o convite serve uma vez;
/// nenhum segredo vai em URL ou cache; o site só roda código próprio.
/// </summary>
public sealed class SegurancaAceiteTests : IClassFixture<WebApplicationFactory<Program>>, IAsyncDisposable
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private readonly WebApplicationFactory<Program> _factory;
    private readonly HttpClient _client;
    private readonly List<HubConnection> _connections = [];

    public SegurancaAceiteTests(WebApplicationFactory<Program> factory)
    {
        _factory = factory.WithWebHostBuilder(b => b.UseSetting("RateLimit:CreateGamesPerWindow", "10000"));
        _client = _factory.CreateClient();
    }

    private async Task<HubConnection> Conectar(string? token)
    {
        var server = _factory.Server;
        var connection = new HubConnectionBuilder()
            .WithUrl(new Uri(server.BaseAddress, GameHub.Path), o =>
            {
                o.HttpMessageHandlerFactory = _ => server.CreateHandler();
                o.Transports = HttpTransportType.LongPolling;
                if (token is not null) o.AccessTokenProvider = () => Task.FromResult<string?>(token);
            })
            .AddJsonProtocol(o => o.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.CamelCase)))
            .Build();
        _connections.Add(connection);
        await connection.StartAsync(Ct);
        return connection;
    }

    [Fact]
    public async Task PartidaOnlineCompleta_SoOsDoisJogadoresEnxergam()
    {
        // Ana cria e recebe um convite secreto (o link não tem o id da partida).
        var ana = await _client.CreateGame(new CreateGameRequest(GameMode.Online, "Ana", ColorChoice.White));
        var convite = ana.State.InviteCode!;
        Assert.DoesNotContain(ana.GameId, convite);

        // Antes do convite ser usado, o id sozinho não mostra nada.
        Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAs($"/api/games/{ana.GameId}", null)).StatusCode);

        // Bruno entra pelo convite; o convite morre.
        var bruno = await _client.EntrarPorConvite(ana, "Bruno");
        var carla = await _client.PostJson($"/api/invites/{convite}/join", new JoinRequest("Carla"));
        Assert.Equal(HttpStatusCode.NotFound, carla.StatusCode);
        Assert.Null(bruno.State.InviteCode);

        // Os dois jogam ao vivo.
        var hubAna = await Conectar(ana.Token);
        var hubBruno = await Conectar(bruno.Token);
        await hubAna.InvokeAsync<GameStateDto>("JoinGame", ana.GameId, Ct);
        await hubBruno.InvokeAsync<GameStateDto>("JoinGame", ana.GameId, Ct);
        Assert.Null(await hubAna.InvokeAsync<ErrorResponse?>("MakeMove", ana.GameId, "e2e4", Ct));

        // Quem está de fora (sem token, token errado, token de outra partida) não vê nada, em nenhuma rota.
        var outra = await _client.CreateGame(new CreateGameRequest(GameMode.Local));
        foreach (var intruso in new[] { null, "", "token-chutado", outra.Token })
        {
            Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAs($"/api/games/{ana.GameId}", intruso)).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAs($"/api/games/{ana.GameId}/pgn", intruso)).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await _client.PostAs($"/api/games/{ana.GameId}/moves", intruso, new MoveRequest("e7e5"))).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await _client.PostAs($"/api/games/{ana.GameId}/resign", intruso)).StatusCode);

            var hubIntruso = await Conectar(intruso);
            await Assert.ThrowsAsync<HubException>(() => hubIntruso.InvokeAsync<GameStateDto>("JoinGame", ana.GameId, Ct));
        }

        // Resposta para "token errado" é idêntica à de "partida não existe".
        var naoExiste = await _client.GetAs("/api/games/naoexiste1", "x");
        var tokenErrado = await _client.GetAs($"/api/games/{ana.GameId}", "x");
        Assert.Equal(await naoExiste.Content.ReadAsStringAsync(Ct), await tokenErrado.Content.ReadAsStringAsync(Ct));

        // Os jogadores continuam vendo tudo, e o PGN sai só para eles.
        var estado = await (await _client.GetAs($"/api/games/{ana.GameId}", bruno.Token)).Read<GameStateDto>();
        Assert.Equal(["e4"], estado.SanMoves);
        var pgn = await _client.GetAs($"/api/games/{ana.GameId}/pgn", ana.Token);
        Assert.Equal(HttpStatusCode.OK, pgn.StatusCode);
        Assert.Contains("1. e4", await pgn.Content.ReadAsStringAsync(Ct));
    }

    [Fact]
    public async Task NenhumSegredoEmUrlOuCache()
    {
        var ana = await _client.CreateGame(new CreateGameRequest(GameMode.Online, "Ana", ColorChoice.White));
        var bruno = await _client.EntrarPorConvite(ana, "Bruno");

        // Token na URL não vale (o certo é só o cabeçalho).
        Assert.Equal(HttpStatusCode.NotFound,
            (await _client.GetAsync($"/api/games/{ana.GameId}?access_token={ana.Token}", Ct)).StatusCode);

        // A rota de entrar devolve o id da partida; o código fica para trás (o front troca a URL).
        Assert.DoesNotContain(ana.State.InviteCode!, bruno.GameId);
        Assert.DoesNotContain(ana.State.InviteCode!, JsonSerializer.Serialize(bruno.State, TestJson.Options));

        foreach (var resposta in new[]
                 {
                     await _client.GetAs($"/api/games/{ana.GameId}", ana.Token),
                     await _client.GetAs($"/api/games/{ana.GameId}/pgn", ana.Token),
                     await _client.GetAs($"/api/games/{ana.GameId}", null),
                 })
            Assert.True(resposta.Headers.CacheControl?.NoStore);
    }

    [Fact]
    public async Task SiteSoRodaCodigoProprio_ESoPorHttps()
    {
        var response = await _client.GetAsync("/convite/abc", Ct);

        var csp = response.Headers.GetValues("Content-Security-Policy").Single();
        Assert.Contains("script-src 'self'", csp);
        Assert.DoesNotContain("unsafe-eval", csp);
        Assert.Contains("frame-ancestors 'none'", csp);
        Assert.StartsWith("max-age=31536000", response.Headers.GetValues("Strict-Transport-Security").Single());
        Assert.Equal("no-referrer", response.Headers.GetValues("Referrer-Policy").Single()); // convite não vaza por Referer
    }

    public async ValueTask DisposeAsync()
    {
        foreach (var c in _connections) await c.DisposeAsync();
    }
}
