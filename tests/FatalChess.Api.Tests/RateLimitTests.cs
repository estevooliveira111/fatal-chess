using System.Net;
using FatalChess.Api.Games;
using Microsoft.AspNetCore.Mvc.Testing;

namespace FatalChess.Api.Tests;

public class RateLimitTests(WebApplicationFactory<Program> factory) : IClassFixture<WebApplicationFactory<Program>>
{
    [Fact]
    public async Task CriarPartidasDemais_DoMesmoIp_429()
    {
        var client = factory.WithWebHostBuilder(b => b.UseSetting("RateLimit:CreateGamesPerWindow", "3")).CreateClient();

        for (var i = 0; i < 3; i++)
            Assert.Equal(HttpStatusCode.Created,
                (await client.PostJson("/api/games", new CreateGameRequest(GameMode.Local))).StatusCode);

        var bloqueada = await client.PostJson("/api/games", new CreateGameRequest(GameMode.Local));

        Assert.Equal(HttpStatusCode.TooManyRequests, bloqueada.StatusCode);
        Assert.Contains("Muitas partidas", await bloqueada.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task LimiteNaoAfetaJogadas()
    {
        var client = factory.WithWebHostBuilder(b => b.UseSetting("RateLimit:CreateGamesPerWindow", "1")).CreateClient();
        var partida = await client.CreateGame(new CreateGameRequest(GameMode.Local));

        foreach (var uci in new[] { "e2e4", "e7e5", "g1f3", "b8c6" })
            Assert.Equal(HttpStatusCode.OK,
                (await client.PostJson($"/api/games/{partida.GameId}/moves", new MoveRequest(partida.Token!, uci))).StatusCode);
    }

    [Fact]
    public void TetoDePartidas_ChecagemAtomica()
    {
        var store = new GameStore(TimeProvider.System);
        var criadas = 0;
        Parallel.For(0, 200, _ =>
        {
            if (store.TryCreate(GameMode.Local, 50) is not null) Interlocked.Increment(ref criadas);
        });

        Assert.Equal(50, criadas);
        Assert.Equal(50, store.Count);
    }
}
