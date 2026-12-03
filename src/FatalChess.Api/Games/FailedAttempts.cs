using System.Collections.Concurrent;

namespace FatalChess.Api.Games;

/// <summary>
/// Conta tentativas erradas por IP (id, token ou convite que não batem). Passou do limite na janela,
/// os erros desse IP viram 429 até a janela acabar. Acertos não contam e nunca são bloqueados:
/// jogadores de verdade atrás do mesmo IP (operadora, Wi-Fi público) continuam jogando.
/// </summary>
public sealed class FailedAttempts(TimeProvider time, IConfiguration config)
{
    private readonly int _limit = config.GetValue("RateLimit:FailedAttemptsPerWindow", 30);
    private readonly TimeSpan _window = config.GetValue("RateLimit:FailedAttemptsWindow", TimeSpan.FromMinutes(10));
    private readonly ConcurrentDictionary<string, Counter> _counters = new();

    private sealed record Counter(DateTimeOffset WindowStart, int Failures);

    public bool IsBlocked(string key)
    {
        var now = time.GetUtcNow();
        return _counters.TryGetValue(key, out var c) && now - c.WindowStart < _window && c.Failures >= _limit;
    }

    public void RecordFailure(string key)
    {
        var now = time.GetUtcNow();
        _counters.AddOrUpdate(key,
            _ => new Counter(now, 1),
            (_, c) => now - c.WindowStart >= _window ? new Counter(now, 1) : c with { Failures = c.Failures + 1 });
        if (_counters.Count > 10_000) Prune(now);
    }

    private void Prune(DateTimeOffset now)
    {
        foreach (var (key, c) in _counters)
            if (now - c.WindowStart >= _window) _counters.TryRemove(key, out _);
    }

    public static string KeyOf(HttpContext? http) => http?.Connection.RemoteIpAddress?.ToString() ?? "desconhecido";
}

/// <summary>Filtro das rotas que recebem id/token/convite: conta cada 404 e, passado o limite, troca os erros por 429.</summary>
public sealed class GuessingGuard(FailedAttempts attempts) : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var result = await next(context);
        if (result is not IStatusCodeHttpResult { StatusCode: StatusCodes.Status404NotFound }) return result;

        var key = FailedAttempts.KeyOf(context.HttpContext);
        if (attempts.IsBlocked(key)) return GameEndpoints.Error(ActionError.TooManyAttempts);
        attempts.RecordFailure(key);
        return result;
    }
}
