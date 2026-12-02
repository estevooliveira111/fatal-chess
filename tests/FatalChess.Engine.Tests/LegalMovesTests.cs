using FatalChess.Engine;

namespace FatalChess.Engine.Tests;

public class LegalMovesTests
{
    private static string[] Legais(string fen) =>
        MoveGenerator.GenerateLegal(Position.FromFen(fen)).Select(m => m.ToUci()).Order().ToArray();

    [Fact]
    public void PosicaoInicial_Tem20LancesLegais()
    {
        Assert.Equal(20, MoveGenerator.GenerateLegal(Position.Initial).Count);
    }

    [Fact]
    public void PecaCravada_NaoPodeSair()
    {
        // Bispo branco e2 cravado pela torre preta e8 contra o rei e1.
        var lances = Legais("4r2k/8/8/8/8/8/4B3/4K3 w - - 0 1");

        Assert.DoesNotContain(lances, l => l.StartsWith("e2"));
    }

    [Fact]
    public void EmXeque_SoLancesQueResolvem()
    {
        // Torre preta e8 dá xeque; brancas: rei e1, cavalo c3.
        var lances = Legais("4r2k/8/8/8/8/2N5/8/4K3 w - - 0 1");

        // Cavalo só pode bloquear em e2 ou e4; o rei foge para d1, d2, f1, f2.
        Assert.Equal(["c3e2", "c3e4", "e1d1", "e1d2", "e1f1", "e1f2"], lances);
    }

    [Fact]
    public void Rei_NaoPodeIrParaCasaAtacada()
    {
        // Torre preta em d8 controla a coluna d.
        var lances = Legais("3r3k/8/8/8/8/8/8/4K3 w - - 0 1");

        Assert.DoesNotContain("e1d1", lances);
        Assert.DoesNotContain("e1d2", lances);
        Assert.Contains("e1f1", lances);
    }

    [Fact]
    public void Rei_NaoPodeCapturarPecaDefendida()
    {
        // Peão preto d2 defendido pelo bispo preto b4.
        var lances = Legais("7k/8/8/8/1b6/8/3p4/4K3 w - - 0 1");

        Assert.DoesNotContain("e1d2", lances);
    }

    [Fact]
    public void XequeDuplo_SoORei_PodeMover()
    {
        // Torre e8 e bispo b4 dão xeque no rei e1; a dama branca d3 não resolve os dois.
        var lances = Legais("4r2k/8/8/8/1b6/3Q4/8/4K3 w - - 0 1");

        Assert.All(lances, l => Assert.StartsWith("e1", l));
    }

    [Fact]
    public void EnPassant_QueExpoeORei_EIlegal()
    {
        // Rei branco a5, peões b5 (branco) e c5 (preto), torre preta h5: capturar en passant
        // tiraria os dois peões da fileira e deixaria o rei em xeque.
        var lances = Legais("7k/8/8/KPp4r/8/8/8/8 w - c6 0 1");

        Assert.DoesNotContain("b5c6", lances);
    }

    [Theory]
    [InlineData("4r2k/8/8/8/8/8/8/4K3 w - - 0 1", true)]
    [InlineData("7k/8/8/8/8/8/8/4K3 w - - 0 1", false)]
    [InlineData("4k3/8/8/8/8/8/8/4R1K1 b - - 0 1", true)]
    public void IsInCheck(string fen, bool esperado)
    {
        Assert.Equal(esperado, MoveGenerator.IsInCheck(Position.FromFen(fen)));
    }
}
