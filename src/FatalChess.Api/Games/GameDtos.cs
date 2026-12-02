using FatalChess.Engine;

namespace FatalChess.Api.Games;

public sealed record CreateGameRequest(
    GameMode Mode,
    string? Nickname = null,
    ColorChoice Color = ColorChoice.Random,
    int? Minutes = null,
    int? IncrementSeconds = null);

public sealed record JoinRequest(string? Nickname = null, string? Token = null);

public sealed record TokenRequest(string Token);

public sealed record MoveRequest(string Token, string Uci);

public sealed record JoinResponse(string GameId, string? Token, PlayerRole Role, GameStateDto State);

public sealed record ErrorResponse(ActionError Error, string Message);

public sealed record GameStateDto(
    string Id,
    GameMode Mode,
    string Fen,
    Color SideToMove,
    GameStatus Status,
    GameResult Result,
    bool IsCheck,
    string? CheckSquare,
    LastMoveDto? LastMove,
    IReadOnlyList<string> SanMoves,
    IReadOnlyList<string> LegalMoves,
    PlayersDto Players,
    bool WaitingForOpponent,
    Color? DrawOfferedBy,
    ClockDto? Clock,
    int Version,
    int Spectators);

/// <summary>Último lance, com as peças envolvidas (a Etapa 2 usa isso para escolher a animação).</summary>
public sealed record LastMoveDto(string From, string To, string Uci, string San, PieceType Piece, PieceType? Captured);

public sealed record PlayersDto(PlayerDto? White, PlayerDto? Black);

public sealed record PlayerDto(string Nickname, bool Connected);

public sealed record ClockDto(long WhiteMs, long BlackMs, Color? Running, long IncrementMs);
