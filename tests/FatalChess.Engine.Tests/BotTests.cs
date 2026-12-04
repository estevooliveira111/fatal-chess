using System.Diagnostics;

namespace FatalChess.Engine.Tests;

public class BotTests
{
    public static TheoryData<BotLevel> Niveis => [BotLevel.Easy, BotLevel.Medium, BotLevel.Hard];

    [Theory]
    [MemberData(nameof(Niveis))]
    public void PosicaoInicial_DevolveLanceLegal(BotLevel nivel)
    {
        var game = new Game();

        var move = Bot.ChooseMove(game, nivel, new Random(1));

        Assert.NotNull(move);
        Assert.Contains(move.Value, game.LegalMoves());
    }

    [Theory]
    [MemberData(nameof(Niveis))]
    public void PartidaTerminada_SemLance(BotLevel nivel)
    {
        // Mate do louco: brancas levaram mate.
        var game = Game.FromFen("rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3");

        Assert.True(game.IsOver);
        Assert.Null(Bot.ChooseMove(game, nivel));
    }

    [Theory]
    [InlineData(BotLevel.Medium)]
    [InlineData(BotLevel.Hard)]
    public void AchaMateEmUm(BotLevel nivel)
    {
        // Mate do pastor: Dxf7#.
        var game = Game.FromFen("r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4");

        for (var seed = 0; seed < 5; seed++)
            Assert.Equal("h5f7", Bot.ChooseMove(game, nivel, new Random(seed))!.Value.ToUci());
    }

    [Theory]
    [InlineData(BotLevel.Medium)]
    [InlineData(BotLevel.Hard)]
    public void CapturaDamaDesprotegida(BotLevel nivel)
    {
        // Dama preta solta em d4, o cavalo de f3 captura.
        var game = Game.FromFen("rnb1kbnr/pppp1ppp/8/4p3/3q4/5N2/PPPPPPPP/RNBQKB1R w KQkq - 0 3");

        Assert.Equal("f3d4", Bot.ChooseMove(game, nivel, new Random(3))!.Value.ToUci());
    }

    [Fact]
    public void Dificil_NaoDeixaADamaPendurada()
    {
        // Dama branca em d5 atacada pelo peão de e6: tem que sair dali (ou capturar algo que compense).
        var game = Game.FromFen("rnbqkbnr/pppp1ppp/4p3/3Q4/8/8/PPPPPPPP/RNB1KBNR w KQkq - 0 3");

        var move = Bot.ChooseMove(game, BotLevel.Hard, new Random(7))!.Value;
        var depois = game.Current.Apply(move);

        // Nenhuma captura das pretas ganha a dama.
        Assert.DoesNotContain(MoveGenerator.GenerateLegal(depois),
            m => depois[m.To] is { Type: PieceType.Queen, Color: Color.White });
    }

    [Fact]
    public void LanceUnico_JogaNaHora()
    {
        // Rei preto em xeque pela torre, com uma só fuga (h7).
        var game = Game.FromFen("R6k/8/5K2/8/8/8/8/8 b - - 0 1");

        Assert.Single(game.LegalMoves());
        Assert.Equal("h8h7", Bot.ChooseMove(game, BotLevel.Hard)!.Value.ToUci());
    }

    [Fact]
    public void Dificil_RespeitaLimiteDeTempo()
    {
        var game = Game.FromFen("r1bq1rk1/pp2bppp/2n1pn2/2pp4/3P4/2PBPN2/PP1N1PPP/R1BQ1RK1 w - - 0 8");
        var clock = Stopwatch.StartNew();

        var move = Bot.ChooseMove(game, BotLevel.Hard, new Random(1), TimeSpan.FromMilliseconds(300));

        Assert.NotNull(move);
        Assert.True(clock.Elapsed < TimeSpan.FromSeconds(2), $"Demorou {clock.Elapsed}.");
    }

    [Fact]
    public void Facil_VariaOsLances()
    {
        var game = new Game();

        var lances = Enumerable.Range(0, 30).Select(seed => Bot.ChooseMove(game, BotLevel.Easy, new Random(seed))!.Value).ToHashSet();

        Assert.True(lances.Count >= 3, "O fácil deveria variar bastante.");
    }

    [Fact]
    public void Medio_GanhaDoFacilNaMaioria()
    {
        var vitoriasMedio = 0;
        var derrotasMedio = 0;
        for (var seed = 0; seed < 4; seed++)
        {
            var random = new Random(seed);
            var game = new Game();
            var medioDeBrancas = seed % 2 == 0;
            for (var ply = 0; ply < 160 && !game.IsOver; ply++)
            {
                var vezDoMedio = (game.Current.SideToMove == Color.White) == medioDeBrancas;
                var move = Bot.ChooseMove(game, vezDoMedio ? BotLevel.Medium : BotLevel.Easy, random)!.Value;
                Assert.True(game.TryMove(move.From, move.To, move.Promotion, out _));
            }

            var medioVenceu = game.Result == (medioDeBrancas ? GameResult.WhiteWins : GameResult.BlackWins);
            var facilVenceu = game.Result == (medioDeBrancas ? GameResult.BlackWins : GameResult.WhiteWins);
            if (medioVenceu) vitoriasMedio++;
            if (facilVenceu) derrotasMedio++;
        }

        Assert.True(vitoriasMedio > derrotasMedio, $"Médio {vitoriasMedio} × {derrotasMedio} fácil.");
    }

    [Fact]
    public void Avaliacao_SimetricaEPeloLadoDaVez()
    {
        Assert.Equal(0, Bot.Evaluate(Position.Initial));

        // Brancas com uma dama a mais: bom para as brancas, ruim para as pretas.
        var brancasVez = Position.FromFen("4k3/8/8/8/8/8/8/3QK3 w - - 0 1");
        var pretasVez = Position.FromFen("4k3/8/8/8/8/8/8/3QK3 b - - 0 1");
        Assert.True(Bot.Evaluate(brancasVez) > 800);
        Assert.Equal(-Bot.Evaluate(brancasVez), Bot.Evaluate(pretasVez));
    }
}
