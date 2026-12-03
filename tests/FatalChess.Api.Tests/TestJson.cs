using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using FatalChess.Api.Games;

namespace FatalChess.Api.Tests;

internal static class TestJson
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) },
    };

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    public static Task<HttpResponseMessage> PostJson<T>(this HttpClient client, string url, T body) =>
        client.PostAsJsonAsync(url, body, Options, Ct);

    public static async Task<T> Read<T>(this HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<T>(Options, Ct))!;

    /// <summary>POST com o token do jogador no cabeçalho Authorization (o corpo não leva token).</summary>
    public static Task<HttpResponseMessage> PostAs(this HttpClient client, string url, string? token, object? body = null)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, url)
        {
            Content = JsonContent.Create(body ?? new { }, options: Options),
        };
        if (token is not null) request.Headers.Authorization = new("Bearer", token);
        return client.SendAsync(request, Ct);
    }

    /// <summary>GET com o token do jogador no cabeçalho Authorization (partida privada).</summary>
    public static Task<HttpResponseMessage> GetAs(this HttpClient client, string url, string? token)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, url);
        if (token is not null) request.Headers.Authorization = new("Bearer", token);
        return client.SendAsync(request, Ct);
    }

    /// <summary>Adversário entra pelo convite secreto da partida.</summary>
    public static async Task<JoinResponse> EntrarPorConvite(this HttpClient client, JoinResponse criada, string apelido)
    {
        var response = await client.PostJson($"/api/invites/{criada.State.InviteCode}/join", new JoinRequest(apelido));
        response.EnsureSuccessStatusCode();
        return await response.Read<JoinResponse>();
    }

    public static async Task<JoinResponse> CreateGame(this HttpClient client, CreateGameRequest request)
    {
        var response = await client.PostJson("/api/games", request);
        response.EnsureSuccessStatusCode();
        return await response.Read<JoinResponse>();
    }
}
