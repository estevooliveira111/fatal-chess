using FatalChess.Engine;
using Microsoft.Extensions.Options;

namespace FatalChess.Api.Games;

/// <summary>Ritmo do computador. Configurável em "Bot".</summary>
public sealed class BotOptions
{
    public const string Section = "Bot";

    /// <summary>Tempo mínimo até o lance do computador aparecer (dá tempo de ver o próprio lance).</summary>
    public TimeSpan MinMoveDelay { get; set; } = TimeSpan.FromMilliseconds(700);

    /// <summary>Se o jogador acabou de capturar, espera o duelo animado terminar antes de responder.</summary>
    public TimeSpan AfterCaptureDelay { get; set; } = TimeSpan.FromMilliseconds(2800);
}

/// <summary>
/// Faz o computador jogar quando chega a vez dele: pensa em segundo plano (fora do lock da partida),
/// joga o lance e avisa o jogador em tempo real.
/// </summary>
public sealed class BotRunner(
    IGameNotifier notifier,
    TimeProvider time,
    IOptions<BotOptions>? options = null,
    ILogger<BotRunner>? logger = null)
{
    private readonly BotOptions _options = options?.Value ?? new BotOptions();

    /// <summary>A busca usa CPU de verdade: no máximo uma por núcleo ao mesmo tempo.</summary>
    private static readonly SemaphoreSlim Cpu = new(Math.Max(1, Environment.ProcessorCount));

    /// <summary>Se for a vez do computador, dispara o lance dele em segundo plano.</summary>
    public void Schedule(GameSession session)
    {
        if (session.IsBotTurn) _ = Task.Run(() => PlayAsync(session));
    }

    /// <summary>Pensa e joga um lance (se for a vez do computador). Retorna true se jogou.</summary>
    public async Task<bool> PlayAsync(GameSession session)
    {
        var started = time.GetUtcNow();
        var wait = session.LastMoveWasCapture ? _options.AfterCaptureDelay : _options.MinMoveDelay;
        if (session.ClaimBotTurn(started) is not { } claim) return false;
        var (game, level) = claim;

        var applied = false;
        try
        {
            Move? move;
            await Cpu.WaitAsync();
            try
            {
                move = Bot.ChooseMove(game, level);
            }
            finally
            {
                Cpu.Release();
            }

            if (move is null) return false;

            var remaining = wait - (time.GetUtcNow() - started);
            if (remaining > TimeSpan.Zero) await Task.Delay(remaining, time);

            // ApplyBotMove já libera a vez: o jogador pode responder antes mesmo do aviso sair.
            applied = session.ApplyBotMove(move.Value, game.Moves.Count, time.GetUtcNow());
            if (!applied) return false;
            await notifier.GameUpdatedAsync(session);
            return true;
        }
        catch (Exception ex)
        {
            logger?.LogError(ex, "Falha no lance do computador na partida {GameId}.", session.Id);
            return false;
        }
        finally
        {
            if (!applied) session.ReleaseBotTurn();
        }
    }
}
