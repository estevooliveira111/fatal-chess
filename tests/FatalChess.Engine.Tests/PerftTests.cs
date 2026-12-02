using FatalChess.Engine;

namespace FatalChess.Engine.Tests;

/// <summary>Valores de referência: https://www.chessprogramming.org/Perft_Results</summary>
public class PerftTests
{
    private const string Kiwipete = "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1";
    private const string Posicao3 = "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1";
    private const string Posicao4 = "r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1";
    private const string Posicao4Espelhada = "r2q1rk1/pP1p2pp/Q4n2/bbp1p3/Np6/1B3NBn/pPPP1PPP/R3K2R b KQ - 0 1";
    private const string Posicao5 = "rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8";
    private const string Posicao6 = "r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10";

    [Theory]
    [InlineData(Position.StartFen, 1, 20)]
    [InlineData(Position.StartFen, 2, 400)]
    [InlineData(Position.StartFen, 3, 8_902)]
    [InlineData(Position.StartFen, 4, 197_281)]
    [InlineData(Kiwipete, 1, 48)]
    [InlineData(Kiwipete, 2, 2_039)]
    [InlineData(Kiwipete, 3, 97_862)]
    [InlineData(Posicao3, 1, 14)]
    [InlineData(Posicao3, 2, 191)]
    [InlineData(Posicao3, 3, 2_812)]
    [InlineData(Posicao3, 4, 43_238)]
    [InlineData(Posicao3, 5, 674_624)]
    [InlineData(Posicao4, 1, 6)]
    [InlineData(Posicao4, 2, 264)]
    [InlineData(Posicao4, 3, 9_467)]
    [InlineData(Posicao4, 4, 422_333)]
    [InlineData(Posicao4Espelhada, 3, 9_467)]
    [InlineData(Posicao5, 1, 44)]
    [InlineData(Posicao5, 2, 1_486)]
    [InlineData(Posicao5, 3, 62_379)]
    [InlineData(Posicao6, 1, 46)]
    [InlineData(Posicao6, 2, 2_079)]
    [InlineData(Posicao6, 3, 89_890)]
    public void Perft(string fen, int profundidade, long esperado)
    {
        Assert.Equal(esperado, Engine.Perft.Count(Position.FromFen(fen), profundidade));
    }

    [Fact]
    public void Divide_SomaIgualAoPerft()
    {
        var divide = Engine.Perft.Divide(Position.Initial, 3);

        Assert.Equal(20, divide.Count);
        Assert.Equal(8_902, divide.Values.Sum());
    }
}
