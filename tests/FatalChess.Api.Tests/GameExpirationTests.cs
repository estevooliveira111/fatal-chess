using FatalChess.Api.Games;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Microsoft.Extensions.Time.Testing;

namespace FatalChess.Api.Tests;

public class GameExpirationTests
{
    private readonly FakeTimeProvider _time = new(new DateTimeOffset(2026, 12, 2, 12, 0, 0, TimeSpan.Zero));
    private readonly GameStore _store;
    private readonly GameService _service;
    private readonly GameCleanupService _cleanup;
    private readonly List<string> _removidas = [];

    private sealed class NotifierEspiao(List<string> removidas) : IGameNotifier
    {
        public Task GameUpdatedAsync(GameSession session) => Task.CompletedTask;

        public Task GameRemovedAsync(string gameId)
        {
            removidas.Add(gameId);
            return Task.CompletedTask;
        }
    }

    public GameExpirationTests()
    {
        _store = new GameStore(_time);
        var notifier = new NotifierEspiao(_removidas);
        _service = new GameService(_store, _time, notifier);
        _cleanup = new GameCleanupService(_store, notifier, _time, Options.Create(new GameExpirationOptions()),
            NullLogger<GameCleanupService>.Instance);
    }

    private async Task<bool> ExisteDepois(TimeSpan tempo, string id)
    {
        _time.Advance(tempo);
        await _cleanup.SweepAsync();
        return _store.TryGet(id, out _);
    }

    [Fact]
    public async Task SalaSemAdversario_SomeEm10Minutos()
    {
        var sala = _service.Create(new CreateGameRequest(GameMode.Online));

        Assert.True(await ExisteDepois(TimeSpan.FromMinutes(9), sala.GameId));
        Assert.False(await ExisteDepois(TimeSpan.FromMinutes(1), sala.GameId));
        Assert.Equal([sala.GameId], _removidas);
    }

    [Fact]
    public async Task PartidaTerminada_SomeEm5Minutos()
    {
        var partida = _service.Create(new CreateGameRequest(GameMode.Local));
        await _service.ResignAsync(partida.GameId, partida.Token!);

        Assert.True(await ExisteDepois(TimeSpan.FromMinutes(4), partida.GameId));
        Assert.False(await ExisteDepois(TimeSpan.FromMinutes(1), partida.GameId));
    }

    [Fact]
    public async Task PartidaParadaSemConexao_SomeEm30Minutos()
    {
        var partida = _service.Create(new CreateGameRequest(GameMode.Local));

        Assert.True(await ExisteDepois(TimeSpan.FromMinutes(20), partida.GameId));
        await _service.MoveAsync(partida.GameId, partida.Token!, "e2e4"); // jogada renova o prazo
        Assert.True(await ExisteDepois(TimeSpan.FromMinutes(29), partida.GameId));
        Assert.False(await ExisteDepois(TimeSpan.FromMinutes(1), partida.GameId));
    }

    [Fact]
    public async Task ComJogadorConectado_NaoExpiraPorInatividade_MasRespeitaLimiteMaximo()
    {
        var partida = _service.Create(new CreateGameRequest(GameMode.Local));
        _store.TryGet(partida.GameId, out var session);
        session!.Connect(partida.Token, _time.GetUtcNow());

        Assert.True(await ExisteDepois(TimeSpan.FromMinutes(90), partida.GameId));
        Assert.False(await ExisteDepois(TimeSpan.FromMinutes(30), partida.GameId));
    }

    [Fact]
    public async Task VariasPartidas_SoAsExpiradasSaem()
    {
        var velha = _service.Create(new CreateGameRequest(GameMode.Online));
        _time.Advance(TimeSpan.FromMinutes(8));
        var nova = _service.Create(new CreateGameRequest(GameMode.Online));
        _time.Advance(TimeSpan.FromMinutes(3));

        Assert.Equal(1, await _cleanup.SweepAsync());
        Assert.False(_store.TryGet(velha.GameId, out _));
        Assert.True(_store.TryGet(nova.GameId, out _));
    }

    [Fact]
    public void PrazosPadrao_SaoOsDoPlano()
    {
        var options = new GameExpirationOptions();
        Assert.Equal(TimeSpan.FromMinutes(10), options.WaitingForOpponent);
        Assert.Equal(TimeSpan.FromMinutes(30), options.Inactive);
        Assert.Equal(TimeSpan.FromMinutes(5), options.AfterFinished);
    }
}
