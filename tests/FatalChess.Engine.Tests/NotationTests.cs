using FatalChess.Engine;

namespace FatalChess.Engine.Tests;

public class NotationTests
{
    private static string San(string fen, string uci)
    {
        var position = Position.FromFen(fen);
        var move = MoveGenerator.GenerateLegal(position).Single(m => m.ToUci() == uci);
        return Notation.ToSan(position, move);
    }

    [Theory]
    [InlineData(Position.StartFen, "e2e4", "e4")]
    [InlineData(Position.StartFen, "g1f3", "Nf3")]
    [InlineData("rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2", "e4d5", "exd5")]
    [InlineData("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1", "e1g1", "O-O")]
    [InlineData("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1", "e1c1", "O-O-O")]
    [InlineData("8/P7/8/8/8/8/7k/4K3 w - - 0 1", "a7a8q", "a8=Q")]
    [InlineData("1r6/P7/8/8/8/8/7k/4K3 w - - 0 1", "a7b8n", "axb8=N")]
    [InlineData("4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2", "e5d6", "exd6")]
    [InlineData("4k3/8/8/8/8/8/8/R3K3 w - - 0 1", "a1a8", "Ra8+")]
    [InlineData("rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq g3 0 2", "d8h4", "Qh4#")]
    public void ToSan(string fen, string uci, string esperado)
    {
        Assert.Equal(esperado, San(fen, uci));
    }

    [Fact]
    public void Desambiguacao_PorColuna()
    {
        Assert.Equal("Nbd2", San("4k3/8/8/8/8/8/8/1N2KN2 w - - 0 1", "b1d2"));
    }

    [Fact]
    public void Desambiguacao_PorFileira()
    {
        Assert.Equal("R1a3", San("4k3/8/8/R7/8/8/8/R3K3 w - - 0 1", "a1a3"));
    }

    [Fact]
    public void Desambiguacao_ColunaEFileira()
    {
        Assert.Equal("Qh4e1", San("8/8/k7/8/4Q2Q/8/8/K6Q w - - 0 1", "h4e1"));
    }

    [Fact]
    public void Desambiguacao_IgnoraPecaCravada()
    {
        // Cavalo e2 cravado pela torre e8: só o cavalo b1 pode ir a c3 → "Nc3" sem desambiguação.
        Assert.Equal("Nc3", San("4r2k/8/8/8/8/8/4N3/1N2K3 w - - 0 1", "b1c3"));
    }

    [Theory]
    [InlineData("e4", "e2e4")]
    [InlineData("Nf3", "g1f3")]
    [InlineData("Nf3!?", "g1f3")]
    public void TryParseSan_PosicaoInicial(string san, string uci)
    {
        Assert.True(Notation.TryParseSan(Position.Initial, san, out var move));
        Assert.Equal(uci, move.ToUci());
    }

    [Theory]
    [InlineData("O-O", "e1g1")]
    [InlineData("0-0-0", "e1c1")]
    public void TryParseSan_Roque(string san, string uci)
    {
        Assert.True(Notation.TryParseSan(Position.FromFen("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1"), san, out var move));
        Assert.Equal(uci, move.ToUci());
    }

    [Fact]
    public void TryParseSan_PromocaoSemIgual()
    {
        Assert.True(Notation.TryParseSan(Position.FromFen("8/P7/8/8/8/8/7k/4K3 w - - 0 1"), "a8Q", out var move));
        Assert.Equal("a7a8q", move.ToUci());
    }

    [Theory]
    [InlineData("e5")]
    [InlineData("Ke2")]
    [InlineData("lixo")]
    public void TryParseSan_Ilegal_RetornaFalse(string san)
    {
        Assert.False(Notation.TryParseSan(Position.Initial, san, out _));
    }

    [Fact]
    public void Pgn_MateDoLouco()
    {
        var game = new Game();
        foreach (var uci in new[] { "f2f3", "e7e5", "g2g4", "d8h4" }) game.TryMove(uci, out _);

        var pgn = Notation.ToPgn(game, new Dictionary<string, string>
        {
            ["White"] = "Ana",
            ["Black"] = "Bruno",
            ["Date"] = "2026.12.02",
        });

        const string esperado = """
            [Event "Fatal Chess"]
            [Site "https://chess.estevoo-dev.com"]
            [Date "2026.12.02"]
            [Round "-"]
            [White "Ana"]
            [Black "Bruno"]
            [Result "0-1"]

            1. f3 e5 2. g4 Qh4# 0-1

            """;
        Assert.Equal(esperado.ReplaceLineEndings("\n"), pgn);
    }

    [Fact]
    public void Pgn_PartidaEmAndamento_ComecandoDasPretas_IncluiFen()
    {
        const string fen = "4k3/8/8/8/8/8/4P3/4K3 b - - 0 30";
        var game = Game.FromFen(fen);
        game.TryMove("e8d7", out _);
        game.TryMove("e2e4", out _);

        var pgn = Notation.ToPgn(game);

        Assert.Contains("[Result \"*\"]", pgn);
        Assert.Contains("[SetUp \"1\"]", pgn);
        Assert.Contains($"[FEN \"{fen}\"]", pgn);
        Assert.EndsWith("30... Kd7 31. e4 *\n", pgn);
    }

    [Fact]
    public void Pgn_QuebraLinhasEm80Colunas()
    {
        var game = new Game();
        // 20 meios-lances de peão geram mais de 80 colunas de texto.
        foreach (var uci in new[] { "a2a3", "a7a6", "b2b3", "b7b6", "c2c3", "c7c6", "d2d3", "d7d6", "e2e3", "e7e6",
                     "f2f3", "f7f6", "g2g3", "g7g6", "h2h3", "h7h6", "a3a4", "a6a5", "b3b4", "b6b5" })
            Assert.True(game.TryMove(uci, out _));

        var movetext = Notation.ToPgn(game).Split("\n\n")[1];

        Assert.All(movetext.TrimEnd('\n').Split('\n'), line => Assert.True(line.Length <= 80, line));
    }

    [Fact]
    public void Pgn_EscapaAspasNasTags()
    {
        var pgn = Notation.ToPgn(new Game(), new Dictionary<string, string> { ["White"] = "O \"Rei\"" });
        Assert.Contains("[White \"O \\\"Rei\\\"\"]", pgn);
    }
}
