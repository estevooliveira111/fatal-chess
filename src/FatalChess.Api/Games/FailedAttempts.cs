using System.Collections.Concurrent;

namespace FatalChess.Api.Games;

/// <summary>
/// Conta tentativas erradas por IP (id, token ou convite que não batem). Passou do limite na janela,
/// o IP fica bloqueado até a janela acabar. Acertos não contam.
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

/// <summary>Filtro das rotas que recebem id/token/convite: bloqueia IP com erros demais e conta cada 404.</summary>
public sealed class GuessingGuard(FailedAttempts attempts) : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var key = FailedAttempts.KeyOf(context.HttpContext);
        if (attempts.IsBlocked(key)) return GameEndpoints.Error(ActionError.TooManyAttempts);

        var result = await next(context);
        if (result is IStatusCodeHttpResult { StatusCode: StatusCodes.Status404NotFound }) attempts.RecordFailure(key);
        return result;
    }
}
