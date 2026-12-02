using FatalChess.Engine;

namespace FatalChess.Api.Games;

/// <summary>Relógio de xadrez com incremento (Fischer). O servidor é quem conta o tempo.</summary>
public sealed class ChessClock(TimeSpan initial, TimeSpan increment)
{
    private TimeSpan _white = initial;
    private TimeSpan _black = initial;
    private DateTimeOffset _runningSince;

    public TimeSpan Increment { get; } = increment;

    /// <summary>De quem o tempo está correndo (null = parado).</summary>
    public Color? Running { get; private set; }

    public TimeSpan Remaining(Color color, DateTimeOffset now)
    {
        var stored = color == Color.White ? _white : _black;
        if (Running == color) stored -= now - _runningSince;
        return stored < TimeSpan.Zero ? TimeSpan.Zero : stored;
    }

    public void Start(Color color, DateTimeOffset now)
    {
        Running = color;
        _runningSince = now;
    }

    /// <summary>Quem estava jogando apertou o relógio: ganha o incremento e passa a vez.</summary>
    public void Press(DateTimeOffset now)
    {
        if (Running is not { } mover) return;
        Set(mover, Remaining(mover, now) + Increment);
        Start(mover.Opponent(), now);
    }

    public void Stop(DateTimeOffset now)
    {
        if (Running is not { } color) return;
        Set(color, Remaining(color, now));
        Running = null;
    }

    /// <summary>Cor cujo tempo acabou, se houver.</summary>
    public Color? Flagged(DateTimeOffset now) =>
        Running is { } color && Remaining(color, now) <= TimeSpan.Zero ? color : null;

    public ClockDto ToDto(DateTimeOffset now) => new(
        (long)Remaining(Color.White, now).TotalMilliseconds,
        (long)Remaining(Color.Black, now).TotalMilliseconds,
        Running,
        (long)Increment.TotalMilliseconds);

    private void Set(Color color, TimeSpan value)
    {
        if (color == Color.White) _white = value;
        else _black = value;
    }
}
