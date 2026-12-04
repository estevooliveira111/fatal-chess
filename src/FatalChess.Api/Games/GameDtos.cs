using FatalChess.Engine;

namespace FatalChess.Api.Games;

public sealed record CreateGameRequest(
    GameMode Mode,
    string? Nickname = null,
    ColorChoice Color = ColorChoice.Random,
    int? Minutes = null,
    int? IncrementSeconds = null,
    /// <summary>Força do computador (só no modo Bot; padrão: médio).</summary>
    BotLevel? Level = null);

/// <summary>Entrar pelo convite secreto: só o apelido (o código vai na URL da API).</summary>
public sealed record JoinRequest(string? Nickname = null);

/// <summary>Lance pela API REST. O token vai só no cabeçalho Authorization: Bearer.</summary>
public sealed record MoveRequest(string Uci);

public sealed record JoinResponse(string GameId, string Token, PlayerRole Role, GameStateDto State);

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
    /// <summary>Código secreto do convite enquanto espera o adversário (só jogadores recebem o estado).</summary>
    string? InviteCode = null,
    /// <summary>Força do computador nas partidas contra ele.</summary>
    BotLevel? BotLevel = null,
    /// <summary>Cor do computador nas partidas contra ele.</summary>
    Color? BotColor = null);

/// <summary>Último lance, com as peças envolvidas (a Etapa 2 usa isso para escolher a animação).</summary>
public sealed record LastMoveDto(string From, string To, string Uci, string San, PieceType Piece, PieceType? Captured);

public sealed record PlayersDto(PlayerDto? White, PlayerDto? Black);

public sealed record PlayerDto(string Nickname, bool Connected);

public sealed record ClockDto(long WhiteMs, long BlackMs, Color? Running, long IncrementMs);
