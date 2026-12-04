using FatalChess.Engine;

namespace FatalChess.Api.Games;

/// <summary>Uma partida viva na memória do servidor. Todos os métodos são thread-safe.</summary>
public sealed class GameSession
{
    private readonly Lock _sync = new();
    private readonly Game _game = new();
    private PlayerSlot? _white;
    private PlayerSlot? _black;
    private Color? _drawOfferedBy;
    private ChessClock? _clock;
    /// <summary>Convite secreto de uso único (partida online esperando adversário). Some ao ser usado.</summary>
    private string? _inviteCode;
    private BotLevel? _botLevel;
    private Color _botColor;
    /// <summary>1 enquanto o computador pensa (evita duas buscas para o mesmo lance).</summary>
    private int _botThinking;

    public GameSession(string id, GameMode mode, DateTimeOffset now)
    {
        Id = id;
        Mode = mode;
        CreatedAt = now;
        LastActivityAt = now;
        LastActionAt = now;
    }

    public string Id { get; }

    public GameMode Mode { get; }

    public DateTimeOffset CreatedAt { get; }

    /// <summary>Último evento qualquer (inclui conectar/desconectar).</summary>
    public DateTimeOffset LastActivityAt { get; private set; }

    /// <summary>Última ação de jogo (lance, entrada de jogador, abandono, empate). Conexões não contam.</summary>
    public DateTimeOffset LastActionAt { get; private set; }

    public DateTimeOffset? FinishedAt { get; private set; }

    /// <summary>Aumenta a cada mudança; o cliente descarta estados mais velhos que o que já tem.</summary>
    public int Version { get; private set; }

    /// <summary>Total de conexões SignalR abertas nesta partida (só jogadores entram).</summary>
    public int Connections { get; private set; }

    /// <summary>Registra uma conexão em tempo real. Retorna o papel de quem conectou.</summary>
    public PlayerRole Connect(string? token, DateTimeOffset now)
    {
        lock (_sync)
        {
            Connections++;
            var role = RoleOfUnsafe(token);
            foreach (var slot in SlotsFor(role)) slot.Connections++;
            TouchPresence(now);
            return role;
        }
    }

    public void Disconnect(string? token, DateTimeOffset now)
    {
        lock (_sync)
        {
            Connections = Math.Max(0, Connections - 1);
            foreach (var slot in SlotsFor(RoleOfUnsafe(token))) slot.Connections = Math.Max(0, slot.Connections - 1);
            TouchPresence(now);
        }
    }

    /// <summary>Liga o relógio (chamado logo após criar, antes de alguém conhecer a partida).</summary>
    public void ConfigureClock(TimeSpan initial, TimeSpan increment)
    {
        lock (_sync) _clock = new ChessClock(initial, increment);
    }

    /// <summary>Se o tempo de alguém acabou, encerra a partida. Retorna true se mudou algo.</summary>
    public bool CheckTimeout(DateTimeOffset now)
    {
        lock (_sync) return CheckTimeoutUnsafe(now);
    }

    /// <summary>
    /// Coloca o criador da partida. Na partida local, o mesmo token controla as duas cores.
    /// Contra o computador, a outra cadeira é dele (com um token que nunca sai do servidor).
    /// </summary>
    public (string Token, PlayerRole Role) SeatCreator(string nickname, ColorChoice choice, Engine.BotLevel botLevel = Engine.BotLevel.Medium)
    {
        lock (_sync)
        {
            var token = Ids.NewToken();
            if (Mode == GameMode.Local)
            {
                _white = new PlayerSlot(token, "Brancas");
                _black = new PlayerSlot(token, "Pretas");
                return (token, PlayerRole.Both);
            }

            var color = choice switch
            {
                ColorChoice.White => Color.White,
                ColorChoice.Black => Color.Black,
                _ => Random.Shared.Next(2) == 0 ? Color.White : Color.Black,
            };
            var slot = new PlayerSlot(token, nickname);
            if (color == Color.White) _white = slot;
            else _black = slot;

            if (Mode == GameMode.Bot)
            {
                _botLevel = botLevel;
                _botColor = color.Opponent();
                var bot = new PlayerSlot(Ids.NewToken(), BotName(botLevel));
                if (color == Color.White) _black = bot;
                else _white = bot;
                return (token, color == Color.White ? PlayerRole.White : PlayerRole.Black);
            }

            _inviteCode = Ids.NewToken();
            return (token, color == Color.White ? PlayerRole.White : PlayerRole.Black);
        }
    }

    /// <summary>Este é o código de convite (ainda não usado) desta partida?</summary>
    public bool HasInvite(string code)
    {
        lock (_sync) return Secrets.Equal(_inviteCode, code);
    }

    /// <summary>
    /// Entra pelo convite: ocupa a cadeira livre e apaga o código (vale uma vez só).
    /// Convite errado, já usado ou de partida terminada → null.
    /// </summary>
    public (string Token, PlayerRole Role)? JoinByInvite(string code, string nickname, DateTimeOffset now)
    {
        lock (_sync)
        {
            if (!Secrets.Equal(_inviteCode, code)) return null;
            if (Mode != GameMode.Online || _game.IsOver || !IsWaitingForOpponent) return null;

            _inviteCode = null;
            var slot = new PlayerSlot(Ids.NewToken(), nickname);
            if (_white is null) _white = slot;
            else _black = slot;
            Touch(now);
            return (slot.Token, _white == slot ? PlayerRole.White : PlayerRole.Black);
        }
    }

    public PlayerRole RoleOf(string? token)
    {
        lock (_sync) return RoleOfUnsafe(token);
    }

    public ActionError TryMove(string token, string uci, DateTimeOffset now)
    {
        lock (_sync)
        {
            CheckTimeoutUnsafe(now);
            var error = CheckCanAct(token, requireTurn: true);
            if (error != ActionError.None) return error;

            if (Mode == GameMode.Bot && _game.Current.SideToMove == _botColor) return ActionError.NotYourTurn;
            if (!_game.TryMove(uci, out _)) return ActionError.IllegalMove;

            AfterMoveUnsafe(now);
            return ActionError.None;
        }
    }

    /// <summary>Força do computador (null se a partida não é contra ele).</summary>
    public BotLevel? BotLevel
    {
        get
        {
            lock (_sync) return _botLevel;
        }
    }

    /// <summary>É a vez do computador jogar?</summary>
    public bool IsBotTurn
    {
        get
        {
            lock (_sync) return IsBotTurnUnsafe;
        }
    }

    private bool IsBotTurnUnsafe => Mode == GameMode.Bot && !_game.IsOver && _game.Current.SideToMove == _botColor;

    /// <summary>
    /// Reserva a vez do computador e devolve uma cópia da partida para ele pensar fora do lock
    /// (assim ninguém fica esperando a busca para ler o estado). Null se não é a vez dele ou se
    /// ele já está pensando. Depois chame <see cref="ApplyBotMove"/> (que libera a vez) ou, se desistir,
    /// <see cref="ReleaseBotTurn"/>.
    /// </summary>
    public (Game Snapshot, BotLevel Level)? ClaimBotTurn(DateTimeOffset now)
    {
        lock (_sync)
        {
            CheckTimeoutUnsafe(now);
            if (!IsBotTurnUnsafe || _botThinking != 0) return null;
            _botThinking = 1;

            var copy = new Game(_game.StartPosition);
            foreach (var move in _game.Moves) copy.TryMove(move.From, move.To, move.Promotion, out _);
            return (copy, _botLevel!.Value);
        }
    }

    public void ReleaseBotTurn()
    {
        lock (_sync) _botThinking = 0;
    }

    /// <summary>
    /// Joga o lance escolhido pelo computador, se a partida ainda está onde ele pensou
    /// (<paramref name="plies"/> lances). Retorna true se o lance entrou.
    /// </summary>
    public bool ApplyBotMove(Move move, int plies, DateTimeOffset now)
    {
        lock (_sync)
        {
            CheckTimeoutUnsafe(now);
            if (!IsBotTurnUnsafe || _game.Moves.Count != plies) return false;
            if (!_game.TryMove(move.From, move.To, move.Promotion, out _)) return false;

            _botThinking = 0;
            AfterMoveUnsafe(now);
            return true;
        }
    }

    /// <summary>O último lance (do adversário do computador) foi uma captura?</summary>
    public bool LastMoveWasCapture
    {
        get
        {
            lock (_sync) return _game.Moves.Count > 0 && _game.Moves[^1].IsCapture;
        }
    }

    private void AfterMoveUnsafe(DateTimeOffset now)
    {
        if (_clock is not null)
        {
            // O relógio começa depois do 1º lance de cada lado (como nos sites de xadrez).
            var plies = _game.Moves.Count;
            if (plies == 2) _clock.Start(Color.White, now);
            else if (plies > 2) _clock.Press(now);
        }

        _drawOfferedBy = null;
        Touch(now);
    }

    private static string BotName(BotLevel level) => level switch
    {
        Engine.BotLevel.Easy => "Computador (fácil)",
        Engine.BotLevel.Medium => "Computador (médio)",
        _ => "Computador (difícil)",
    };

    public ActionError Resign(string token, DateTimeOffset now)
    {
        lock (_sync)
        {
            CheckTimeoutUnsafe(now);
            var error = CheckCanAct(token, requireTurn: false);
            if (error != ActionError.None) return error;

            _game.Resign(ColorActingFor(token));
            Touch(now);
            return ActionError.None;
        }
    }

    /// <summary>Propõe empate. Se o adversário já tinha proposto, o empate é aceito. Na partida local é imediato.</summary>
    public ActionError OfferDraw(string token, DateTimeOffset now)
    {
        lock (_sync)
        {
            CheckTimeoutUnsafe(now);
            var error = CheckCanAct(token, requireTurn: false);
            if (error != ActionError.None) return error;

            var color = ColorActingFor(token);
            if (Mode == GameMode.Bot)
            {
                // O computador só aceita quando está perdendo.
                var eval = Bot.Evaluate(_game.Current);
                var botEval = _game.Current.SideToMove == _botColor ? eval : -eval;
                if (botEval > -BotAcceptsDrawBelow) return ActionError.DrawDeclined;
                _game.AgreeDraw();
            }
            else if (Mode == GameMode.Local || _drawOfferedBy == color.Opponent()) _game.AgreeDraw();
            else _drawOfferedBy = color;

            Touch(now);
            return ActionError.None;
        }
    }

    /// <summary>Desvantagem (em centipeões) a partir da qual o computador aceita empate.</summary>
    public const int BotAcceptsDrawBelow = 200;

    public ActionError AcceptDraw(string token, DateTimeOffset now) => RespondDraw(token, now, accept: true);

    public ActionError DeclineDraw(string token, DateTimeOffset now) => RespondDraw(token, now, accept: false);

    public string ToPgn()
    {
        lock (_sync)
        {
            return Notation.ToPgn(_game, new Dictionary<string, string>
            {
                ["Date"] = CreatedAt.UtcDateTime.ToString("yyyy.MM.dd"),
                ["White"] = _white?.Nickname ?? "?",
                ["Black"] = _black?.Nickname ?? "?",
            });
        }
    }

    public GameStateDto ToState(DateTimeOffset now)
    {
        lock (_sync)
        {
            CheckTimeoutUnsafe(now);
            var position = _game.Current;
            var isCheck = _game.IsCheck;

            LastMoveDto? lastMove = null;
            var sanMoves = Notation.SanMoves(_game);
            if (_game.Moves.Count > 0)
            {
                var move = _game.Moves[^1];
                var before = _game.Positions[^2];
                var piece = before[move.From]!.Value.Type;
                PieceType? captured = (move.Flags & MoveFlags.EnPassant) != 0 ? PieceType.Pawn : before[move.To]?.Type;
                lastMove = new LastMoveDto(Square.Name(move.From), Square.Name(move.To), move.ToUci(), sanMoves[^1],
                    piece, captured);
            }

            return new GameStateDto(
                Id,
                Mode,
                position.ToFen(),
                position.SideToMove,
                _game.Status,
                _game.Result,
                isCheck,
                isCheck ? Square.Name(position.KingSquare(position.SideToMove)) : null,
                lastMove,
                sanMoves,
                _game.LegalMoves().Select(m => m.ToUci()).ToList(),
                new PlayersDto(ToPlayerDto(_white), ToPlayerDto(_black)),
                IsWaitingForOpponent,
                _drawOfferedBy,
                _clock?.ToDto(now),
                Version,
                _inviteCode,
                _botLevel,
                _botLevel is null ? null : _botColor);
        }
    }

    private bool IsWaitingForOpponent => _white is null || _black is null;

    /// <summary>Partida online ainda sem o segundo jogador.</summary>
    public bool WaitingForOpponent
    {
        get
        {
            lock (_sync) return Mode == GameMode.Online && IsWaitingForOpponent && !_game.IsOver;
        }
    }

    private IEnumerable<PlayerSlot> SlotsFor(PlayerRole role) => role switch
    {
        PlayerRole.White when _white is not null => [_white],
        PlayerRole.Black when _black is not null => [_black],
        PlayerRole.Both when _white is not null && _black is not null => [_white, _black],
        _ => [],
    };

    private ActionError RespondDraw(string token, DateTimeOffset now, bool accept)
    {
        lock (_sync)
        {
            CheckTimeoutUnsafe(now);
            var error = CheckCanAct(token, requireTurn: false);
            if (error != ActionError.None) return error;
            if (_drawOfferedBy is not { } offeredBy || offeredBy == ColorActingFor(token)) return ActionError.NoDrawOffer;

            if (accept) _game.AgreeDraw();
            _drawOfferedBy = null;
            Touch(now);
            return ActionError.None;
        }
    }

    private ActionError CheckCanAct(string? token, bool requireTurn)
    {
        var role = RoleOfUnsafe(token);
        // Token errado responde igual a partida inexistente: não revela que o id existe.
        if (role == PlayerRole.None) return ActionError.GameNotFound;
        if (_game.IsOver) return ActionError.GameOver;
        if (IsWaitingForOpponent) return ActionError.WaitingForOpponent;
        if (requireTurn && role != PlayerRole.Both && ColorOf(role) != _game.Current.SideToMove)
            return ActionError.NotYourTurn;
        return ActionError.None;
    }

    private PlayerRole RoleOfUnsafe(string? token)
    {
        if (string.IsNullOrEmpty(token)) return PlayerRole.None;
        if (Mode == GameMode.Local) return Secrets.Equal(_white?.Token, token) ? PlayerRole.Both : PlayerRole.None;
        if (Secrets.Equal(_white?.Token, token)) return PlayerRole.White;
        if (Secrets.Equal(_black?.Token, token)) return PlayerRole.Black;
        return PlayerRole.None;
    }

    /// <summary>Cor de quem age: na partida local é sempre a cor da vez.</summary>
    private Color ColorActingFor(string token)
    {
        var role = RoleOfUnsafe(token);
        return role == PlayerRole.Both ? _game.Current.SideToMove : ColorOf(role);
    }

    private static Color ColorOf(PlayerRole role) => role == PlayerRole.Black ? Color.Black : Color.White;

    /// <summary>Ação de jogo: renova os prazos de expiração.</summary>
    private void Touch(DateTimeOffset now)
    {
        TouchPresence(now);
        LastActionAt = now;
        if (_game.IsOver)
        {
            FinishedAt ??= now;
            _clock?.Stop(now);
        }
    }

    private bool CheckTimeoutUnsafe(DateTimeOffset now)
    {
        if (_clock?.Flagged(now) is not { } loser || _game.IsOver) return false;
        _game.Timeout(loser);
        _drawOfferedBy = null;
        Touch(now);
        return true;
    }

    /// <summary>Mudança só de presença (conexões): atualiza o estado, mas não segura a partida viva.</summary>
    private void TouchPresence(DateTimeOffset now)
    {
        Version++;
        LastActivityAt = now;
    }

    private static PlayerDto? ToPlayerDto(PlayerSlot? slot) =>
        slot is null ? null : new PlayerDto(slot.Nickname, slot.Connections > 0);
}
