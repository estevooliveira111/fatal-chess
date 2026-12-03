using System.Net;
using FatalChess.Api.Games;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace FatalChess.Api.Tests;

/// <summary>S6: nada da partida fica em cache (estado, PGN, convite, erros e tempo real).</summary>
public sealed class SemCacheTests(WebApplicationFactory<Program> factory) : IClassFixture<WebApplicationFactory<Program>>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private readonly HttpClient _client = factory
        .WithWebHostBuilder(b => b.UseSetting("RateLimit:CreateGamesPerWindow", "10000"))
        .CreateClient();

    private static void SemCache(HttpResponseMessage response)
    {
        Assert.True(response.Headers.CacheControl?.NoStore, $"{response.RequestMessage?.RequestUri}: sem no-store");
        Assert.Contains("no-cache", response.Headers.Pragma.Select(p => p.Name));
    }

    [Fact]
    public async Task EstadoPgnEAcoes_NoStore()
    {
        var brancas = await _client.CreateGame(new CreateGameRequest(GameMode.Online, "Ana", ColorChoice.White));
        var convite = await _client.PostJson($"/api/invites/{brancas.State.InviteCode}/join", new JoinRequest("Bruno"));

        SemCache(convite);
        SemCache(await _client.GetAs($"/api/games/{brancas.GameId}", brancas.Token));
        SemCache(await _client.GetAs($"/api/games/{brancas.GameId}/pgn", brancas.Token));
        SemCache(await _client.PostAs($"/api/games/{brancas.GameId}/moves", brancas.Token, new MoveRequest("e2e4")));
        SemCache(await _client.PostJson("/api/games", new CreateGameRequest(GameMode.Local)));
    }

    [Fact]
    public async Task Erros_TambemNoStore()
    {
        var response = await _client.GetAs("/api/games/naoexiste", "x");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        SemCache(response);
    }

    [Fact]
    public async Task TempoReal_NoStore()
    {
        var response = await _client.PostAsync($"{GameHub.Path}/negotiate?negotiateVersion=1", null, Ct);

        SemCache(response);
    }
}
