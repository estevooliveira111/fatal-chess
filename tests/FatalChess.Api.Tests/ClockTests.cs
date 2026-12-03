using FatalChess.Api.Games;
using FatalChess.Engine;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Microsoft.Extensions.Time.Testing;

namespace FatalChess.Api.Tests;

public class ClockTests
{
    private readonly FakeTimeProvider _time = new(new DateTimeOffset(2026, 12, 2, 12, 0, 0, TimeSpan.Zero));
    private readonly GameStore _store;
    private readonly GameService _service;
    private readonly List<GameStateDto> _avisos = [];

    private sealed class NotifierEspiao(List<GameStateDto> avisos, TimeProvider time) : IGameNotifier
    {
        public Task GameUpdatedAsync(GameSession session)
        {
            avisos.Add(session.ToState(time.GetUtcNow()));
            return Task.CompletedTask;
        }

        public Task GameRemovedAsync(string gameId) => Task.CompletedTask;
    }

    public ClockTests()
    {
        _store = new GameStore(_time);
        _service = new GameService(_store, _time, new NotifierEspiao(_avisos, _time));
    }

    private JoinResponse Local(int minutos, int incremento = 0) =>
        _service.Create(new CreateGameRequest(GameMode.Local, Minutes: minutos, IncrementSeconds: incremento))!;

    private async Task<GameStateDto> Jogar(JoinResponse p, string uci, TimeSpan pensar)
    {
        _time.Advance(pensar);
        var (state, error) = await _service.MoveAsync(p.GameId, p.Token!, uci);
        Assert.Equal(ActionError.None, error);
        return state!;
    }

    // ---------- ChessClock ----------

    [Fact]
    public void Relogio_DescontaSoDeQuemEstaJogando()
    {
        var t0 = _time.GetUtcNow();
        var clock = new ChessClock(TimeSpan.FromMinutes(5), TimeSpan.Zero);
        clock.Start(Color.White, t0);

        Assert.Equal(TimeSpan.FromMinutes(4), clock.Remaining(Color.White, t0.AddMinutes(1)));
        Assert.Equal(TimeSpan.FromMinutes(5), clock.Remaining(Color.Black, t0.AddMinutes(1)));
    }

    [Fact]
    public void Relogio_ApertarDaIncrementoETrocaOLado()
    {
        var t0 = _time.GetUtcNow();
        var clock = new ChessClock(TimeSpan.FromMinutes(3), TimeSpan.FromSeconds(2));
        clock.Start(Color.White, t0);

        clock.Press(t0.AddSeconds(10));

        Assert.Equal(Color.Black, clock.Running);
        Assert.Equal(TimeSpan.FromSeconds(180 - 10 + 2), clock.Remaining(Color.White, t0.AddSeconds(30)));
        Assert.Equal(TimeSpan.FromSeconds(180 - 20), clock.Remaining(Color.Black, t0.AddSeconds(30)));
    }

    [Fact]
    public void Relogio_NuncaFicaNegativo_EBandeiraCai()
    {
        var t0 = _time.GetUtcNow();
        var clock = new ChessClock(TimeSpan.FromSeconds(10), TimeSpan.Zero);
        clock.Start(Color.Black, t0);

        Assert.Null(clock.Flagged(t0.AddSeconds(9)));
        Assert.Equal(Color.Black, clock.Flagged(t0.AddSeconds(11)));
        Assert.Equal(TimeSpan.Zero, clock.Remaining(Color.Black, t0.AddSeconds(11)));
    }

    // ---------- Partida com relógio ----------

    [Fact]
    public void SemRelogio_ClockENulo()
    {
        var p = _service.Create(new CreateGameRequest(GameMode.Local))!;
        Assert.Null(p.State.Clock);
    }

    [Fact]
    public async Task Relogio_ComecaDepoisDoPrimeiroLanceDeCadaLado()
    {
        var p = Local(5);
        Assert.Equal(new ClockDto(300_000, 300_000, null, 0), p.State.Clock);

        var s1 = await Jogar(p, "e2e4", TimeSpan.FromMinutes(1)); // 1º lance das brancas: não conta
        Assert.Null(s1.Clock!.Running);
        Assert.Equal(300_000, s1.Clock.WhiteMs);

        var s2 = await Jogar(p, "e7e5", TimeSpan.FromMinutes(1)); // 1º das pretas: não conta; liga o das brancas
        Assert.Equal(Color.White, s2.Clock!.Running);
        Assert.Equal(300_000, s2.Clock.BlackMs);

        var s3 = await Jogar(p, "g1f3", TimeSpan.FromSeconds(30));
        Assert.Equal(270_000, s3.Clock!.WhiteMs);
        Assert.Equal(Color.Black, s3.Clock.Running);
    }

    [Fact]
    public async Task Relogio_IncrementoAposCadaLance()
    {
        var p = Local(3, 2);
        await Jogar(p, "e2e4", TimeSpan.Zero);
        await Jogar(p, "e7e5", TimeSpan.Zero);

        var s = await Jogar(p, "g1f3", TimeSpan.FromSeconds(10));

        Assert.Equal(180_000 - 10_000 + 2_000, s.Clock!.WhiteMs);
    }

    [Fact]
    public async Task TempoEsgotado_LanceAtrasadoERecusado_EAdversarioVence()
    {
        var p = Local(1);
        await Jogar(p, "e2e4", TimeSpan.Zero);
        await Jogar(p, "e7e5", TimeSpan.Zero);

        _time.Advance(TimeSpan.FromSeconds(61));
        var (_, error) = await _service.MoveAsync(p.GameId, p.Token!, "g1f3");

        Assert.Equal(ActionError.GameOver, error);
        var state = _service.GetState(p.GameId, p.Token)!;
        Assert.Equal(GameStatus.Timeout, state.Status);
        Assert.Equal(GameResult.BlackWins, state.Result);
        Assert.Equal(0, state.Clock!.WhiteMs);
        Assert.Null(state.Clock.Running);
    }

    [Fact]
    public async Task TempoEsgotado_LimpezaAvisaTodoMundoNaHora()
    {
        var p = Local(1);
        await Jogar(p, "e2e4", TimeSpan.Zero);
        await Jogar(p, "e7e5", TimeSpan.Zero);
        _avisos.Clear();
        var cleanup = new GameCleanupService(_store, new NotifierEspiao(_avisos, _time), _time,
            Options.Create(new GameExpirationOptions()), NullLogger<GameCleanupService>.Instance);

        _time.Advance(TimeSpan.FromSeconds(30));
        await cleanup.SweepAsync();
        Assert.Empty(_avisos);

        _time.Advance(TimeSpan.FromSeconds(31));
        await cleanup.SweepAsync();

        var aviso = Assert.Single(_avisos);
        Assert.Equal(GameStatus.Timeout, aviso.Status);
    }

    [Fact]
    public async Task Abandono_ParaORelogio()
    {
        var p = Local(5);
        await Jogar(p, "e2e4", TimeSpan.Zero);
        await Jogar(p, "e7e5", TimeSpan.Zero);
        _time.Advance(TimeSpan.FromSeconds(10));

        var (state, _) = await _service.ResignAsync(p.GameId, p.Token!);
        _time.Advance(TimeSpan.FromMinutes(10));

        Assert.Null(state!.Clock!.Running);
        Assert.Equal(290_000, _service.GetState(p.GameId, p.Token)!.Clock!.WhiteMs);
    }
}
