using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;

namespace FatalChess.Api.Tests;

public class RealtimeTransportTests(WebApplicationFactory<Program> factory) : IClassFixture<WebApplicationFactory<Program>>
{
    [Fact]
    public async Task Negociacao_OfereceWebSocketELongPolling_SemServerSentEvents()
    {
        var client = factory.CreateClient();

        var response = await client.PostAsync("/hubs/game/negotiate?negotiateVersion=1", null,
            TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
        var transports = json.RootElement.GetProperty("availableTransports").EnumerateArray()
            .Select(t => t.GetProperty("transport").GetString())
            .ToList();
        Assert.Equal(["WebSockets", "LongPolling"], transports);
    }
}
