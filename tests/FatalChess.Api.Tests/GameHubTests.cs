using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading.Channels;
using FatalChess.Api.Games;
using FatalChess.Engine;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;

namespace FatalChess.Api.Tests;

public sealed class GameHubTests(WebApplicationFactory<Program> factory) : IClassFixture<WebApplicationFactory<Program>>, IAsyncDisposable
{
    private readonly HttpClient _http = factory.CreateClient();
    private readonly List<HubConnection> _connections = [];

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    /// <summary>Cliente SignalR de teste que guarda as mensagens recebidas.</summary>
    private sealed class Cliente(HubConnection connection)
    {
        public HubConnection Connection { get; } = connection;
        public Channel<GameStateDto> Updates { get; } = Channel.CreateUnbounded<GameStateDto>();
        public Channel<ErrorResponse> Rejections { get; } = Channel.CreateUnbounded<ErrorResponse>();
        public Channel<GameStateDto> GameOvers { get; } = Channel.CreateUnbounded<GameStateDto>();

        /// <summary>Espera um GameUpdated que satisfaça a condição (ignora os anteriores).</summary>
        public async Task<GameStateDto> EsperarAte(Func<GameStateDto, bool> condicao)
        {
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(Ct);
            cts.CancelAfter(TimeSpan.FromSeconds(10));
            while (true)
            {
                var state = await Updates.Reader.ReadAsync(cts.Token);
                if (condicao(state)) return state;
            }
        }
    }

    private async Task<Cliente> Conectar()
    {
        var connection = new HubConnectionBuilder()
            .WithUrl(new Uri(factory.Server.BaseAddress, GameHub.Path), options =>
            {
                options.HttpMessageHandlerFactory = _ => factory.Server.CreateHandler();
                options.Transports = HttpTransportType.LongPolling;
            })
            .AddJsonProtocol(o => o.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.CamelCase)))
            .Build();

        var cliente = new Cliente(connection);
        connection.On<GameStateDto>("GameUpdated", s => cliente.Updates.Writer.TryWrite(s));
        connection.On<ErrorResponse>("MoveRejected", e => cliente.Rejections.Writer.TryWrite(e));
        connection.On<GameStateDto>("GameOver", s => cliente.GameOvers.Writer.TryWrite(s));
        await connection.StartAsync(Ct);
        _connections.Add(connection);
        return cliente;
    }

    private async Task<(JoinResponse Brancas, JoinResponse Pretas)> PartidaOnline()
    {
        var brancas = await _http.CreateGame(new CreateGameRequest(GameMode.Online, "Ana", ColorChoice.White));
        var pretas = await (await _http.PostJson($"/api/games/{brancas.GameId}/join", new JoinRequest("Bruno")))
            .Read<JoinResponse>();
        return (brancas, pretas);
    }

    [Fact]
    public async Task JoinGame_DevolveEstado_EMarcaJogadorConectado()
    {
        var (brancas, _) = await PartidaOnline();
        var cliente = await Conectar();

        var state = await cliente.Connection.InvokeAsync<GameStateDto>("JoinGame", brancas.GameId, brancas.Token, Ct);

        Assert.Equal(brancas.GameId, state.Id);
        Assert.True(state.Players.White?.Connected);
        Assert.False(state.Players.Black?.Connected);
    }

    [Fact]
    public async Task JoinGame_PartidaInexistente_Erro()
    {
        var cliente = await Conectar();

        var ex = await Assert.ThrowsAsync<HubException>(() =>
            cliente.Connection.InvokeAsync<GameStateDto>("JoinGame", "naoexiste", null, Ct));

        Assert.Contains("não encontrada", ex.Message);
    }

    [Fact]
    public async Task LanceDeUmJogador_ChegaNoOutro()
    {
        var (brancas, pretas) = await PartidaOnline();
        var a = await Conectar();
        var b = await Conectar();
        await a.Connection.InvokeAsync<GameStateDto>("JoinGame", brancas.GameId, brancas.Token, Ct);
        await b.Connection.InvokeAsync<GameStateDto>("JoinGame", brancas.GameId, pretas.Token, Ct);

        var erro = await a.Connection.InvokeAsync<ErrorResponse?>("MakeMove", brancas.GameId, brancas.Token, "e2e4", Ct);
        Assert.Null(erro);

        var recebido = await b.EsperarAte(s => s.SanMoves.Count == 1);
        Assert.Equal("e4", recebido.SanMoves[0]);
        Assert.Equal(Color.Black, recebido.SideToMove);
        Assert.Equal("e2e4", recebido.LastMove?.Uci);
    }

    [Fact]
    public async Task LanceForaDaVez_RecebeMoveRejected()
    {
        var (brancas, pretas) = await PartidaOnline();
        var b = await Conectar();
        await b.Connection.InvokeAsync<GameStateDto>("JoinGame", brancas.GameId, pretas.Token, Ct);

        var erro = await b.Connection.InvokeAsync<ErrorResponse?>("MakeMove", brancas.GameId, pretas.Token, "e7e5", Ct);

        Assert.Equal(ActionError.NotYourTurn, erro?.Error);
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(Ct);
        cts.CancelAfter(TimeSpan.FromSeconds(10));
        var rejeitado = await b.Rejections.Reader.ReadAsync(cts.Token);
        Assert.Equal(ActionError.NotYourTurn, rejeitado.Error);
    }

    [Fact]
    public async Task LancePorRest_TambemAvisaPeloHub()
    {
        var (brancas, pretas) = await PartidaOnline();
        var b = await Conectar();
        await b.Connection.InvokeAsync<GameStateDto>("JoinGame", brancas.GameId, pretas.Token, Ct);

        await _http.PostJson($"/api/games/{brancas.GameId}/moves", new MoveRequest(brancas.Token!, "d2d4"));

        var recebido = await b.EsperarAte(s => s.SanMoves.Count == 1);
        Assert.Equal("d4", recebido.SanMoves[0]);
    }

    [Fact]
    public async Task AbandonarEEmpate_PeloHub()
    {
        var (brancas, pretas) = await PartidaOnline();
        var a = await Conectar();
        var b = await Conectar();
        await a.Connection.InvokeAsync<GameStateDto>("JoinGame", brancas.GameId, brancas.Token, Ct);
        await b.Connection.InvokeAsync<GameStateDto>("JoinGame", brancas.GameId, pretas.Token, Ct);

        Assert.Null(await a.Connection.InvokeAsync<ErrorResponse?>("OfferDraw", brancas.GameId, brancas.Token, Ct));
        var proposta = await b.EsperarAte(s => s.DrawOfferedBy == Color.White);
        Assert.NotNull(proposta);

        Assert.Null(await b.Connection.InvokeAsync<ErrorResponse?>("DeclineDraw", brancas.GameId, pretas.Token, Ct));
        await a.EsperarAte(s => s.DrawOfferedBy is null && s.Version > proposta.Version);

        Assert.Null(await b.Connection.InvokeAsync<ErrorResponse?>("Resign", brancas.GameId, pretas.Token, Ct));
        var fim = await a.EsperarAte(s => s.Status == GameStatus.Resignation);
        Assert.Equal(GameResult.WhiteWins, fim.Result);

        using var cts = CancellationTokenSource.CreateLinkedTokenSource(Ct);
        cts.CancelAfter(TimeSpan.FromSeconds(10));
        Assert.Equal(GameStatus.Resignation, (await a.GameOvers.Reader.ReadAsync(cts.Token)).Status);

        var depois = await a.Connection.InvokeAsync<ErrorResponse?>("AcceptDraw", brancas.GameId, brancas.Token, Ct);
        Assert.Equal(ActionError.GameOver, depois?.Error);
    }

    [Fact]
    public async Task Desconectar_AvisaQueOJogadorSaiu()
    {
        var (brancas, pretas) = await PartidaOnline();
        var a = await Conectar();
        var b = await Conectar();
        await a.Connection.InvokeAsync<GameStateDto>("JoinGame", brancas.GameId, brancas.Token, Ct);
        await b.Connection.InvokeAsync<GameStateDto>("JoinGame", brancas.GameId, pretas.Token, Ct);
        await a.EsperarAte(s => s.Players.Black?.Connected == true);

        await b.Connection.StopAsync(Ct);

        var state = await a.EsperarAte(s => s.Players.Black?.Connected == false);
        Assert.True(state.Players.White?.Connected);
    }

    [Fact]
    public async Task Espectador_RecebeAtualizacoes()
    {
        var (brancas, _) = await PartidaOnline();
        var espectador = await Conectar();
        var state = await espectador.Connection.InvokeAsync<GameStateDto>("JoinGame", brancas.GameId, null, Ct);
        Assert.False(state.Players.White?.Connected);

        await _http.PostJson($"/api/games/{brancas.GameId}/moves", new MoveRequest(brancas.Token!, "c2c4"));

        var recebido = await espectador.EsperarAte(s => s.SanMoves.Count == 1);
        Assert.Equal("c4", recebido.SanMoves[0]);
        Assert.Equal(1, recebido.Spectators);
    }

    [Fact]
    public async Task Espectador_NaoPodeJogarPeloHub_ESaidaDiminuiContagem()
    {
        var (brancas, _) = await PartidaOnline();
        var jogador = await Conectar();
        await jogador.Connection.InvokeAsync<GameStateDto>("JoinGame", brancas.GameId, brancas.Token, Ct);
        var espectador = await Conectar();
        await espectador.Connection.InvokeAsync<GameStateDto>("JoinGame", brancas.GameId, null, Ct);
        await jogador.EsperarAte(s => s.Spectators == 1);

        var erro = await espectador.Connection.InvokeAsync<ErrorResponse?>("MakeMove", brancas.GameId, "", "e2e4", Ct);
        Assert.Equal(ActionError.NotAPlayer, erro?.Error);

        await espectador.Connection.StopAsync(Ct);
        await jogador.EsperarAte(s => s.Spectators == 0);
    }

    [Fact]
    public async Task VersaoAumentaACadaMudanca()
    {
        var (brancas, _) = await PartidaOnline();
        var antes = (await (await _http.GetAsync($"/api/games/{brancas.GameId}", Ct)).Read<GameStateDto>()).Version;

        var depois = await (await _http.PostJson($"/api/games/{brancas.GameId}/moves", new MoveRequest(brancas.Token!, "e2e4")))
            .Read<GameStateDto>();

        Assert.True(depois.Version > antes);
    }

    public async ValueTask DisposeAsync()
    {
        foreach (var c in _connections) await c.DisposeAsync();
    }
}
