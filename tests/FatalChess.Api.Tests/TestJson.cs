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

    public static async Task<JoinResponse> CreateGame(this HttpClient client, CreateGameRequest request)
    {
        var response = await client.PostJson("/api/games", request);
        response.EnsureSuccessStatusCode();
        return await response.Read<JoinResponse>();
    }
}
