using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using FatalChess.Api.Games;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace FatalChess.Api.Tests;

/// <summary>S4: token só no cabeçalho (ou no handshake do WebSocket), comparação segura e nada nos logs.</summary>
public sealed class TokenHeaderTests : IClassFixture<WebApplicationFactory<Program>>, IAsyncDisposable
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private readonly LogCollector _logs = new();
    private readonly WebApplicationFactory<Program> _factory;
    private readonly HttpClient _client;
    private readonly List<HubConnection> _connections = [];

    public TokenHeaderTests(WebApplicationFactory<Program> factory)
    {
        // Configuração de log de verdade (appsettings), só com um coletor a mais para conferir o que sai.
        _factory = factory.WithWebHostBuilder(b => b.ConfigureLogging(l => l.AddProvider(_logs)));
        _client = _factory.CreateClient();
    }

    private async Task<(JoinResponse Brancas, JoinResponse Pretas)> PartidaOnline()
    {
        var brancas = await _client.CreateGame(new CreateGameRequest(GameMode.Online, "Ana", ColorChoice.White));
        var pretas = await _client.EntrarPorConvite(brancas, "Bruno");
        return (brancas, pretas);
    }

    [Fact]
    public async Task TokenNoCorpo_EIgnorado()
    {
        var (brancas, _) = await PartidaOnline();

        // Formato antigo: token no corpo, sem cabeçalho.
        var response = await _client.PostAsJsonAsync($"/api/games/{brancas.GameId}/moves",
            new { token = brancas.Token, uci = "e2e4" }, TestJson.Options, Ct);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal(ActionError.GameNotFound, (await response.Read<ErrorResponse>()).Error);
    }

    [Fact]
    public async Task TokenNoCabecalho_Funciona()
    {
        var (brancas, pretas) = await PartidaOnline();

        Assert.Equal(HttpStatusCode.OK, (await _client.PostAs($"/api/games/{brancas.GameId}/moves", brancas.Token, new MoveRequest("e2e4"))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await _client.PostAs($"/api/games/{brancas.GameId}/draw/offer", pretas.Token)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await _client.PostAs($"/api/games/{brancas.GameId}/resign", pretas.Token)).StatusCode);
    }

    [Fact]
    public async Task TokenNaQueryString_NaoValeNaApi()
    {
        var (brancas, _) = await PartidaOnline();

        var response = await _client.GetAsync($"/api/games/{brancas.GameId}?access_token={brancas.Token}", Ct);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Theory]
    [InlineData("abc", "abc", true)]
    [InlineData("abc", "abd", false)]
    [InlineData("abc", "abcd", false)]
    [InlineData("abcd", "abc", false)]
    [InlineData("abc", "", false)]
    [InlineData(null, "abc", false)]
    [InlineData("abc", null, false)]
    [InlineData(null, null, false)]
    public void ComparacaoEmTempoConstante_TamanhosDiferentesNaoQuebram(string? esperado, string? recebido, bool igual) =>
        Assert.Equal(igual, Secrets.Equal(esperado, recebido));

    [Fact]
    public async Task Hub_TokenNoHandshakeDoWebSocket_Funciona_ENadaVaiParaOLog()
    {
        var (brancas, _) = await PartidaOnline();
        var server = _factory.Server;

        // Como o navegador: sem cabeçalho no WebSocket, o token vai em access_token só no handshake.
        var connection = new HubConnectionBuilder()
            .WithUrl(new Uri(server.BaseAddress, GameHub.Path), options =>
            {
                options.Transports = HttpTransportType.WebSockets;
                options.SkipNegotiation = true;
                options.WebSocketFactory = async (context, ct) =>
                {
                    var uri = new UriBuilder(context.Uri) { Query = $"access_token={Uri.EscapeDataString(brancas.Token)}" }.Uri;
                    return await server.CreateWebSocketClient().ConnectAsync(uri, ct);
                };
            })
            .AddJsonProtocol(o => o.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.CamelCase)))
            .Build();
        _connections.Add(connection);
        await connection.StartAsync(Ct);

        var state = await connection.InvokeAsync<GameStateDto>("JoinGame", brancas.GameId, Ct);
        var erro = await connection.InvokeAsync<ErrorResponse?>("MakeMove", brancas.GameId, "e2e4", Ct);

        Assert.True(state.Players.White?.Connected);
        Assert.Null(erro);
        await _client.GetAs($"/api/games/{brancas.GameId}", brancas.Token);
        await connection.StopAsync(Ct);

        Assert.NotEmpty(_logs.Messages); // o coletor está ligado
        Assert.DoesNotContain(_logs.Messages, m => m.Contains(brancas.Token, StringComparison.Ordinal));
        Assert.DoesNotContain(_logs.Messages, m => m.Contains("access_token", StringComparison.Ordinal));
    }

    [Fact]
    public async Task Hub_SemTokenNaConexao_ParametroAntigoNaoAjuda()
    {
        var (brancas, _) = await PartidaOnline();
        var server = _factory.Server;
        var connection = new HubConnectionBuilder()
            .WithUrl(new Uri(server.BaseAddress, GameHub.Path), options =>
            {
                options.HttpMessageHandlerFactory = _ => server.CreateHandler();
                options.Transports = HttpTransportType.LongPolling;
            })
            .Build();
        _connections.Add(connection);
        await connection.StartAsync(Ct);

        // O token como parâmetro do método (formato antigo) não é aceito: a assinatura não tem mais esse campo.
        await Assert.ThrowsAsync<Microsoft.AspNetCore.SignalR.HubException>(() =>
            connection.InvokeAsync<GameStateDto>("JoinGame", brancas.GameId, Ct));
    }

    public async ValueTask DisposeAsync()
    {
        foreach (var c in _connections) await c.DisposeAsync();
    }

    private sealed class LogCollector : ILoggerProvider
    {
        public ConcurrentQueue<string> Messages { get; } = new();

        public ILogger CreateLogger(string categoryName) => new Logger(this, categoryName);

        public void Dispose() { }

        private sealed class Logger(LogCollector owner, string category) : ILogger
        {
            public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

            public bool IsEnabled(LogLevel logLevel) => true;

            public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception,
                Func<TState, Exception?, string> formatter) =>
                owner.Messages.Enqueue($"{category}: {formatter(state, exception)} {exception}");
        }
    }
}
