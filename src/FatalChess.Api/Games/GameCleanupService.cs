using Microsoft.Extensions.Options;

namespace FatalChess.Api.Games;

/// <summary>
/// Apaga sozinho as partidas expiradas e encerra as que estouraram o tempo.
/// Nada é gravado: some da memória e pronto.
/// </summary>
public sealed class GameCleanupService(
    GameStore store,
    IGameNotifier notifier,
    TimeProvider time,
    IOptions<GameExpirationOptions> options,
    ILogger<GameCleanupService> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(options.Value.SweepInterval, time);
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                await SweepAsync();
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Falha na limpeza das partidas.");
            }
        }
    }

    /// <summary>Uma rodada de limpeza. Retorna quantas partidas foram apagadas.</summary>
    public async Task<int> SweepAsync()
    {
        var now = time.GetUtcNow();
        var removed = 0;
        foreach (var session in store.All)
        {
            // Relógio: quem estourou o tempo perde, e todos ficam sabendo na hora.
            if (session.CheckTimeout(now)) await notifier.GameUpdatedAsync(session);

            if (!IsExpired(session, now, options.Value) || !store.Remove(session.Id)) continue;
            removed++;
            await notifier.GameRemovedAsync(session.Id);
        }

        if (removed > 0) logger.LogInformation("{Count} partida(s) expirada(s) apagada(s). Ativas: {Active}.", removed, store.Count);
        return removed;
    }

    public static bool IsExpired(GameSession session, DateTimeOffset now, GameExpirationOptions options)
    {
        if (now - session.CreatedAt >= options.MaxLifetime) return true;
        if (session.FinishedAt is { } finished) return now - finished >= options.AfterFinished;
        if (session.WaitingForOpponent) return now - session.CreatedAt >= options.WaitingForOpponent;
        if (session.Connections == 0 && now - session.LastActivityAt >= options.Inactive) return true;

        // Só ações de jogo renovam este prazo: ficar conectando/desconectando não segura a partida.
        return now - session.LastActionAt >= options.MaxIdle;
    }
}
