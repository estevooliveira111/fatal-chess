namespace FatalChess.Api.Games;

public enum GameMode
{
    /// <summary>Dois jogadores no mesmo navegador (hot-seat).</summary>
    Local,

    /// <summary>Dois navegadores via link de convite.</summary>
    Online,
}

public enum PlayerRole
{
    White,
    Black,

    /// <summary>Partida local: o mesmo token joga com as duas cores.</summary>
    Both,

    /// <summary>Não é jogador desta partida (só uso interno: nunca vai para o cliente).</summary>
    None,
}

public enum ColorChoice
{
    White,
    Black,
    Random,
}

public enum ActionError
{
    None,
    GameNotFound,
    NotAPlayer,
    NotYourTurn,
    WaitingForOpponent,
    GameOver,
    IllegalMove,
    NoDrawOffer,
    InvalidRequest,
    ServerFull,
    InvalidInvite,
    TooManyAttempts,
}

public static class ActionErrorMessages
{
    public static string Message(this ActionError error) => error switch
    {
        ActionError.GameNotFound => "Partida não encontrada (ela pode ter expirado).",
        ActionError.NotAPlayer => "Você não é jogador desta partida.",
        ActionError.NotYourTurn => "Não é a sua vez.",
        ActionError.WaitingForOpponent => "Aguardando o adversário entrar.",
        ActionError.GameOver => "A partida já terminou.",
        ActionError.IllegalMove => "Lance ilegal.",
        ActionError.NoDrawOffer => "Não há proposta de empate para responder.",
        ActionError.InvalidRequest => "Requisição inválida.",
        ActionError.ServerFull => "Servidor cheio no momento. Tente de novo em alguns minutos.",
        ActionError.InvalidInvite => "Convite inválido ou já usado.",
        ActionError.TooManyAttempts => "Muitas tentativas erradas. Espere alguns minutos.",
        _ => "",
    };
}
