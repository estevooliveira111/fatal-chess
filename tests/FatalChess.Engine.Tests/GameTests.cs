using FatalChess.Engine;

namespace FatalChess.Engine.Tests;

public class GameTests
{
    private static Game Jogar(Game game, params string[] lances)
    {
        foreach (var uci in lances)
            Assert.True(game.TryMove(uci, out _), $"Lance {uci} deveria ser legal.");
        return game;
    }

    [Fact]
    public void NovaPartida_EmAndamento()
    {
        var game = new Game();

        Assert.Equal(GameStatus.InProgress, game.Status);
        Assert.Equal(GameResult.Ongoing, game.Result);
        Assert.Equal(20, game.LegalMoves().Count);
    }

    [Fact]
    public void LanceIlegal_ERejeitado()
    {
        var game = new Game();

        Assert.False(game.TryMove("e2e5", out _));
        Assert.False(game.TryMove("e7e5", out _)); // não é a vez das pretas
        Assert.False(game.TryMove("xx", out _));
        Assert.Empty(game.Moves);
    }

    [Fact]
    public void Promocao_SemEscolherPeca_ERejeitada()
    {
        var game = Game.FromFen("4k3/P7/8/8/8/8/8/4K3 w - - 0 1");

        Assert.False(game.TryMove("a7a8", out _));
        Assert.True(game.TryMove("a7a8q", out var move));
        Assert.Equal(PieceType.Queen, move.Promotion);
    }

    [Fact]
    public void MateDoLouco_PretasVencem()
    {
        var game = Jogar(new Game(), "f2f3", "e7e5", "g2g4", "d8h4");

        Assert.Equal(GameStatus.Checkmate, game.Status);
        Assert.Equal(GameResult.BlackWins, game.Result);
        Assert.True(game.IsCheck);
        Assert.Empty(game.LegalMoves());
        Assert.False(game.TryMove("a2a3", out _));
    }

    [Fact]
    public void MatePastor_BrancasVencem()
    {
        var game = Jogar(new Game(), "e2e4", "e7e5", "f1c4", "b8c6", "d1h5", "g8f6", "h5f7");

        Assert.Equal(GameStatus.Checkmate, game.Status);
        Assert.Equal(GameResult.WhiteWins, game.Result);
    }

    [Fact]
    public void Afogamento_Empate()
    {
        // Pretas: rei a8. Brancas: rei b6, dama c6 → dama c7 afoga.
        var game = Jogar(Game.FromFen("k7/8/1KQ5/8/8/8/8/8 w - - 0 1"), "c6c7");

        Assert.Equal(GameStatus.Stalemate, game.Status);
        Assert.Equal(GameResult.Draw, game.Result);
    }

    [Fact]
    public void RegraDos50Lances_Empate()
    {
        var game = Jogar(Game.FromFen("4k3/8/8/8/8/8/8/R3K3 w - - 99 80"), "a1a2");

        Assert.Equal(GameStatus.FiftyMoveRule, game.Status);
        Assert.Equal(GameResult.Draw, game.Result);
    }

    [Fact]
    public void RegraDos50Lances_MateNoUltimoLance_ValeOMate()
    {
        // Torre a1 dá mate em a8 com o rei preto preso em h8 pelo rei branco g6.
        var game = Jogar(Game.FromFen("7k/8/6K1/8/8/8/8/R7 w - - 99 80"), "a1a8");

        Assert.Equal(GameStatus.Checkmate, game.Status);
    }

    [Fact]
    public void RepeticaoTripla_Empate()
    {
        var game = Jogar(new Game(), "g1f3", "g8f6", "f3g1", "f6g8", "g1f3", "g8f6", "f3g1");
        Assert.Equal(GameStatus.InProgress, game.Status);

        Jogar(game, "f6g8"); // posição inicial pela 3ª vez

        Assert.Equal(GameStatus.ThreefoldRepetition, game.Status);
        Assert.Equal(GameResult.Draw, game.Result);
    }

    [Fact]
    public void Repeticao_ComDireitoDeRoqueDiferente_NaoConta()
    {
        // Após 1.e4 e5 a posição tem roque (KQkq). Os reis vão e voltam duas vezes: as peças voltam
        // ao mesmo lugar 3 vezes, mas sem direito de roque — então só conta 2 repetições.
        var game = Jogar(new Game(), "e2e4", "e7e5", "e1e2", "e8e7", "e2e1", "e7e8", "e1e2", "e8e7", "e2e1", "e7e8");

        Assert.Equal(GameStatus.InProgress, game.Status);

        // Ke2 Ke7 aparece pela 3ª vez (lances 4, 8 e 12).
        Jogar(game, "e1e2", "e8e7");
        Assert.Equal(GameStatus.ThreefoldRepetition, game.Status);
    }

    [Theory]
    [InlineData("4k3/8/8/8/8/8/8/4K3 w - - 0 1", true)]          // K×K
    [InlineData("4k3/8/8/8/8/8/8/2B1K3 w - - 0 1", true)]        // K+B×K
    [InlineData("4k3/8/8/8/8/8/8/1N2K3 w - - 0 1", true)]        // K+N×K
    [InlineData("2b1k3/8/8/8/8/8/8/2B1K3 w - - 0 1", false)]     // bispos de cores diferentes (c8 clara, c1 escura)
    [InlineData("3bk3/8/8/8/8/8/8/2B1K3 w - - 0 1", true)]       // bispos na mesma cor (d8 e c1 escuras)
    [InlineData("4k3/8/8/8/8/8/8/1NN1K3 w - - 0 1", false)]      // dois cavalos
    [InlineData("4k3/8/8/8/8/8/8/1N1BK3 w - - 0 1", false)]      // cavalo + bispo
    [InlineData("4k3/8/8/8/8/8/P7/4K3 w - - 0 1", false)]        // peão
    [InlineData("4k3/8/8/8/8/8/8/R3K3 w - - 0 1", false)]        // torre
    public void MaterialInsuficiente(string fen, bool esperado)
    {
        Assert.Equal(esperado, Game.IsInsufficientMaterial(Position.FromFen(fen)));
    }

    [Fact]
    public void CapturaQueDeixaSoReis_Empate()
    {
        var game = Jogar(Game.FromFen("4k3/8/8/8/8/8/3q4/4K3 w - - 0 1"), "e1d2");

        Assert.Equal(GameStatus.InsufficientMaterial, game.Status);
        Assert.Equal(GameResult.Draw, game.Result);
    }

    [Fact]
    public void Abandono()
    {
        var game = new Game();
        game.Resign(Color.White);

        Assert.Equal(GameStatus.Resignation, game.Status);
        Assert.Equal(GameResult.BlackWins, game.Result);
        Assert.Throws<InvalidOperationException>(() => game.AgreeDraw());
    }

    [Fact]
    public void EmpateCombinado()
    {
        var game = new Game();
        game.AgreeDraw();

        Assert.Equal(GameStatus.DrawAgreement, game.Status);
        Assert.Equal(GameResult.Draw, game.Result);
    }

    [Fact]
    public void Tempo_PerdeQuemEstourou()
    {
        var game = new Game();
        game.Timeout(Color.Black);

        Assert.Equal(GameStatus.Timeout, game.Status);
        Assert.Equal(GameResult.WhiteWins, game.Result);
    }

    [Fact]
    public void Tempo_AdversarioSemMaterialParaMate_Empate()
    {
        // Brancas estouram o tempo. Pretas com rei + cavalo contra rei + torre: o mate é possível, então vencem.
        var comCavalo = Game.FromFen("4k3/8/8/8/8/8/5n2/R3K3 w - - 0 1");
        comCavalo.Timeout(Color.White);
        Assert.Equal(GameResult.BlackWins, comCavalo.Result);

        // Pretas só com o rei → empate.
        var soRei = Game.FromFen("4k3/8/8/8/8/8/8/R3K3 w - - 0 1");
        soRei.Timeout(Color.White);
        Assert.Equal(GameResult.Draw, soRei.Result);
    }

    [Fact]
    public void Historico_GuardaLancesEPosicoes()
    {
        var game = Jogar(new Game(), "e2e4", "c7c5");

        Assert.Equal(["e2e4", "c7c5"], game.Moves.Select(m => m.ToUci()).ToArray());
        Assert.Equal(3, game.Positions.Count);
        Assert.Equal(Position.StartFen, game.StartPosition.ToFen());
        Assert.Equal("rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq c6 0 2", game.Current.ToFen());
    }
}
