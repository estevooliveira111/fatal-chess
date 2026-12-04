using System.Net;
using FatalChess.Api.Games;
using FatalChess.Engine;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Options;
using Microsoft.Extensions.Time.Testing;

namespace FatalChess.Api.Tests;

/// <summary>Regras da partida contra o computador, chamando o serviço direto (sem esperar tempo real).</summary>
public class BotGameTests
{
    private readonly FakeTimeProvider _time = new(new DateTimeOffset(2026, 12, 4, 12, 0, 0, TimeSpan.Zero));
    private readonly GameStore _store;
    private readonly GameService _service;
    private readonly BotRunner _bot;
    private readonly List<GameStateDto> _avisos = [];

    private sealed class NotifierEspiao(List<GameStateDto> avisos, TimeProvider time) : IGameNotifier
    {
        public Task GameUpdatedAsync(GameSession session)
        {
            lock (avisos) avisos.Add(session.ToState(time.GetUtcNow()));
            return Task.CompletedTask;
        }

        public Task GameRemovedAsync(string gameId) => Task.CompletedTask;
    }

    public BotGameTests()
    {
        _store = new GameStore(_time);
        var notifier = new NotifierEspiao(_avisos, _time);
        // Sem espera artificial: o teste chama PlayAsync e o lance entra na hora.
        _bot = new BotRunner(notifier, _time, Options.Create(new BotOptions
        {
            MinMoveDelay = TimeSpan.Zero,
            AfterCaptureDelay = TimeSpan.Zero,
        }));
        // O serviço não agenda nada sozinho aqui: os testes controlam quando o computador joga.
        _service = new GameService(_store, _time, notifier);
    }

    private (JoinResponse Criada, GameSession Sessao) Criar(ColorChoice cor, BotLevel nivel = BotLevel.Easy)
    {
        var criada = _service.Create(new CreateGameRequest(GameMode.Bot, "Ana", cor, Level: nivel))!;
        Assert.True(_store.TryGet(criada.GameId, out var sessao));
        return (criada, sessao);
    }

    [Fact]
    public void CriarContraComputador_JogadorDeBrancas_ComputadorDePretas()
    {
        var (criada, _) = Criar(ColorChoice.White, BotLevel.Hard);

        Assert.Equal(PlayerRole.White, criada.Role);
        Assert.Equal(GameMode.Bot, criada.State.Mode);
        Assert.False(criada.State.WaitingForOpponent);
        Assert.Null(criada.State.InviteCode);
        Assert.Equal("Ana", criada.State.Players.White?.Nickname);
        Assert.Equal("Computador (difícil)", criada.State.Players.Black?.Nickname);
        Assert.Equal(BotLevel.Hard, criada.State.BotLevel);
        Assert.Equal(Color.Black, criada.State.BotColor);
    }

    [Fact]
    public void NivelPadrao_Medio()
    {
        var criada = _service.Create(new CreateGameRequest(GameMode.Bot, Color: ColorChoice.White))!;

        Assert.Equal(BotLevel.Medium, criada.State.BotLevel);
        Assert.Equal("Computador (médio)", criada.State.Players.Black?.Nickname);
    }

    [Fact]
    public async Task JogadorLanca_ComputadorResponde()
    {
        var (criada, sessao) = Criar(ColorChoice.White);

        var (_, erro) = await _service.MoveAsync(criada.GameId, criada.Token, "e2e4");
        Assert.Equal(ActionError.None, erro);
        Assert.True(sessao.IsBotTurn);

        Assert.True(await _bot.PlayAsync(sessao));

        var estado = _service.GetState(criada.GameId, criada.Token)!;
        Assert.Equal(2, estado.SanMoves.Count);
        Assert.Equal(Color.White, estado.SideToMove);
        Assert.False(sessao.IsBotTurn);
        Assert.Contains(_avisos, a => a.SanMoves.Count == 2);
    }

    [Fact]
    public async Task ComputadorDeBrancas_FazOPrimeiroLance()
    {
        var (criada, sessao) = Criar(ColorChoice.Black);

        Assert.Equal(PlayerRole.Black, criada.Role);
        Assert.True(sessao.IsBotTurn);
        Assert.True(await _bot.PlayAsync(sessao));
        Assert.Single(_service.GetState(criada.GameId, criada.Token)!.SanMoves);
    }

    [Fact]
    public async Task JogadorNaoJogaNaVezDoComputador()
    {
        var (criada, _) = Criar(ColorChoice.Black);

        var (_, erro) = await _service.MoveAsync(criada.GameId, criada.Token, "e2e4");

        Assert.Equal(ActionError.NotYourTurn, erro);
    }

    [Fact]
    public async Task ComputadorNaoJogaNaVezDoJogador()
    {
        var (_, sessao) = Criar(ColorChoice.White);

        Assert.False(await _bot.PlayAsync(sessao));
    }

    [Fact]
    public async Task LanceDoComputador_DescartadoSeAPartidaMudou()
    {
        var (criada, sessao) = Criar(ColorChoice.White);
        await _service.MoveAsync(criada.GameId, criada.Token, "e2e4");

        var claim = sessao.ClaimBotTurn(_time.GetUtcNow());
        Assert.NotNull(claim);
        // Já pensando: uma segunda busca não começa.
        Assert.Null(sessao.ClaimBotTurn(_time.GetUtcNow()));

        // Jogador abandona enquanto o computador pensa: o lance dele não entra mais.
        await _service.ResignAsync(criada.GameId, criada.Token);
        var lance = claim.Value.Snapshot.LegalMoves()[0];
        Assert.False(sessao.ApplyBotMove(lance, claim.Value.Snapshot.Moves.Count, _time.GetUtcNow()));
    }

    [Fact]
    public async Task ComputadorRecusaEmpateQuandoNaoEstaPerdendo()
    {
        var (criada, _) = Criar(ColorChoice.White);

        var (_, erro) = await _service.OfferDrawAsync(criada.GameId, criada.Token);

        Assert.Equal(ActionError.DrawDeclined, erro);
        Assert.Equal(GameStatus.InProgress, _service.GetState(criada.GameId, criada.Token)!.Status);
    }

    [Fact]
    public async Task ComputadorAceitaEmpateQuandoEstaPerdendo()
    {
        var (criada, sessao) = Criar(ColorChoice.White);
        // Lances das pretas forçados no teste: o computador perde a dama em b4.
        await _service.MoveAsync(criada.GameId, criada.Token, "e2e4");
        Assert.True(sessao.ApplyBotMove(new Move(Square.Parse("d7"), Square.Parse("d5")), 1, _time.GetUtcNow()));
        await _service.MoveAsync(criada.GameId, criada.Token, "e4d5");
        Assert.True(sessao.ApplyBotMove(new Move(Square.Parse("d8"), Square.Parse("d6")), 3, _time.GetUtcNow()));
        await _service.MoveAsync(criada.GameId, criada.Token, "g1f3");
        Assert.True(sessao.ApplyBotMove(new Move(Square.Parse("d6"), Square.Parse("b4")), 5, _time.GetUtcNow()));
        await _service.MoveAsync(criada.GameId, criada.Token, "c2c3");
        Assert.True(sessao.ApplyBotMove(new Move(Square.Parse("e7"), Square.Parse("e6")), 7, _time.GetUtcNow()));
        var (_, capturou) = await _service.MoveAsync(criada.GameId, criada.Token, "c3b4");
        Assert.Equal(ActionError.None, capturou);
        Assert.True(sessao.ApplyBotMove(new Move(Square.Parse("e6"), Square.Parse("e5")), 9, _time.GetUtcNow()));

        var (estado, erro) = await _service.OfferDrawAsync(criada.GameId, criada.Token);

        Assert.Equal(ActionError.None, erro);
        Assert.Equal(GameStatus.DrawAgreement, estado!.Status);
    }

    [Fact]
    public async Task PartidaInteira_ComputadorSempreJogaLanceLegal()
    {
        var (criada, sessao) = Criar(ColorChoice.White);
        var random = new Random(5);

        for (var i = 0; i < 40; i++)
        {
            var estado = _service.GetState(criada.GameId, criada.Token)!;
            if (estado.Status != GameStatus.InProgress) break;
            var uci = estado.LegalMoves[random.Next(estado.LegalMoves.Count)];
            Assert.Equal(ActionError.None, (await _service.MoveAsync(criada.GameId, criada.Token, uci)).Error);
            if (sessao.IsBotTurn) Assert.True(await _bot.PlayAsync(sessao));
        }

        Assert.NotEmpty(_avisos);
    }
}

/// <summary>Contra o computador pela API HTTP de verdade: ele responde sozinho em segundo plano.</summary>
public class BotGameApiTests(WebApplicationFactory<Program> factory) : IClassFixture<WebApplicationFactory<Program>>
{
    private readonly HttpClient _client = factory
        .WithWebHostBuilder(b => b
            .UseSetting("RateLimit:CreateGamesPerWindow", "10000")
            .UseSetting("Bot:MinMoveDelay", "00:00:00")
            .UseSetting("Bot:AfterCaptureDelay", "00:00:00"))
        .CreateClient();

    private async Task<GameStateDto> EsperarLances(JoinResponse criada, int lances)
    {
        for (var i = 0; i < 100; i++)
        {
            var estado = await (await _client.GetAs($"/api/games/{criada.GameId}", criada.Token)).Read<GameStateDto>();
            if (estado.SanMoves.Count >= lances) return estado;
            await Task.Delay(50, TestContext.Current.CancellationToken);
        }

        throw new TimeoutException($"O computador não chegou a {lances} lances.");
    }

    [Fact]
    public async Task CriarEJogar_ComputadorRespondeSozinho()
    {
        var criada = await _client.CreateGame(new CreateGameRequest(GameMode.Bot, "Ana", ColorChoice.White, Level: BotLevel.Easy));
        Assert.Equal(PlayerRole.White, criada.Role);

        var resposta = await _client.PostAs($"/api/games/{criada.GameId}/moves", criada.Token, new MoveRequest("e2e4"));
        Assert.Equal(HttpStatusCode.OK, resposta.StatusCode);

        var estado = await EsperarLances(criada, 2);
        Assert.Equal(Color.White, estado.SideToMove);
    }

    [Fact]
    public async Task ComputadorDeBrancas_AbreAPartidaSozinho()
    {
        var criada = await _client.CreateGame(new CreateGameRequest(GameMode.Bot, "Ana", ColorChoice.Black, Level: BotLevel.Medium));

        var estado = await EsperarLances(criada, 1);

        Assert.Equal(Color.Black, estado.SideToMove);
        Assert.Equal(Color.White, estado.BotColor);
    }

    [Fact]
    public async Task NivelInvalido_400()
    {
        var resposta = await _client.PostJson("/api/games", new { mode = "bot", level = "impossivel" });

        Assert.Equal(HttpStatusCode.BadRequest, resposta.StatusCode);
    }
}
