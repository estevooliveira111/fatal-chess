using FatalChess.Engine;

namespace FatalChess.Engine.Tests;

public class PieceMovementTests
{
    private static string[] Destinos(string fen, string from)
    {
        var sq = Square.Parse(from);
        return MoveGenerator.GeneratePseudoLegal(Position.FromFen(fen))
            .Where(m => m.From == sq)
            .Select(m => Square.Name(m.To))
            .Order()
            .ToArray();
    }

    [Fact]
    public void PosicaoInicial_Tem20Lances()
    {
        Assert.Equal(20, MoveGenerator.GeneratePseudoLegal(Position.Initial).Count);
    }

    [Fact]
    public void Cavalo_NoCanto_TemDoisLances()
    {
        Assert.Equal(["b3", "c2"], Destinos("4k3/8/8/8/8/8/8/N3K3 w - - 0 1", "a1"));
    }

    [Fact]
    public void Cavalo_PulaPecas()
    {
        Assert.Equal(["a3", "c3"], Destinos(Position.StartFen, "b1"));
    }

    [Fact]
    public void Dama_NoCentroDoTabuleiroVazio_Tem27Lances()
    {
        Assert.Equal(27, Destinos("k7/8/8/8/3Q4/8/8/7K w - - 0 1", "d4").Length);
    }

    [Fact]
    public void Torre_ParaAntesDePecaPropria_ECapturaInimiga()
    {
        // Torre em a1, peão branco em a3, peão preto em c1.
        Assert.Equal(["a2", "b1", "c1"], Destinos("4k3/8/8/8/8/P7/8/R1p1K3 w - - 0 1", "a1"));
    }

    [Fact]
    public void Bispo_AndaSoNaDiagonal()
    {
        Assert.Equal(["a1", "a3", "c1", "c3", "d4", "e5", "f6", "g7", "h8"],
            Destinos("4k3/8/8/8/8/8/1B6/4K3 w - - 0 1", "b2"));
    }

    [Fact]
    public void Rei_NoMeio_Tem8Lances()
    {
        Assert.Equal(8, Destinos("k7/8/8/4K3/8/8/8/8 w - - 0 1", "e5").Length);
    }

    [Fact]
    public void Peao_AvancaUmaOuDuasDaCasaInicial()
    {
        Assert.Equal(["e3", "e4"], Destinos(Position.StartFen, "e2"));
    }

    [Fact]
    public void Peao_ForaDaCasaInicial_AvancaSoUma()
    {
        Assert.Equal(["e4"], Destinos("4k3/8/8/8/8/4P3/8/4K3 w - - 0 1", "e3"));
    }

    [Fact]
    public void Peao_Bloqueado_NaoAvanca()
    {
        Assert.Empty(Destinos("4k3/8/8/8/4p3/4P3/8/4K3 w - - 0 1", "e3"));
        Assert.DoesNotContain("e4", Destinos("4k3/8/8/8/4p3/8/4P3/4K3 w - - 0 1", "e2"));
    }

    [Fact]
    public void Peao_CapturaNaDiagonal_SoPecaInimiga()
    {
        // Peão branco e4, peão preto d5, cavalo branco f5.
        Assert.Equal(["d5", "e5"], Destinos("4k3/8/8/3p1N2/4P3/8/8/4K3 w - - 0 1", "e4"));
    }

    [Fact]
    public void PeaoPreto_AndaParaBaixo()
    {
        Assert.Equal(["d5", "d6"], Destinos("4k3/3p4/8/8/8/8/8/4K3 b - - 0 1", "d7"));
    }

    [Fact]
    public void SoGeraLancesDeQuemJoga()
    {
        var moves = MoveGenerator.GeneratePseudoLegal(Position.FromFen(Position.StartFen.Replace(" w ", " b ")));
        Assert.All(moves, m => Assert.True(Square.Rank(m.From) >= 6));
    }

    [Fact]
    public void Apply_MovePecaETrocaVez()
    {
        var p = Position.Initial.Apply(new Move(Square.Parse("g1"), Square.Parse("f3")));

        Assert.Null(p["g1"]);
        Assert.Equal(new Piece(PieceType.Knight, Color.White), p["f3"]);
        Assert.Equal(Color.Black, p.SideToMove);
        Assert.Equal(1, p.HalfmoveClock);
        Assert.Equal(1, p.FullmoveNumber);
    }

    [Fact]
    public void Apply_AvancoDuplo_MarcaEnPassant()
    {
        var p = Position.Initial.Apply(new Move(Square.Parse("e2"), Square.Parse("e4"), MoveFlags.DoublePawnPush));

        Assert.Equal("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1", p.ToFen());
    }

    [Fact]
    public void Apply_LanceDasPretas_IncrementaNumeroDoLance()
    {
        var p = Position.FromFen("4k3/8/8/8/8/8/8/4K3 b - - 5 10").Apply(new Move(Square.Parse("e8"), Square.Parse("d8")));

        Assert.Equal(11, p.FullmoveNumber);
        Assert.Equal(6, p.HalfmoveClock);
    }

    [Fact]
    public void Apply_Captura_ZeraContador()
    {
        var p = Position.FromFen("4k3/8/8/3p4/8/8/8/3RK3 w - - 7 20")
            .Apply(new Move(Square.Parse("d1"), Square.Parse("d5"), MoveFlags.Capture));

        Assert.Equal(0, p.HalfmoveClock);
        Assert.Equal(new Piece(PieceType.Rook, Color.White), p["d5"]);
    }

    [Fact]
    public void Apply_MoverReiOuTorre_PerdeDireitoDeRoque()
    {
        const string fen = "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1";

        Assert.Equal(CastlingRights.BlackKingside | CastlingRights.BlackQueenside,
            Position.FromFen(fen).Apply(new Move(Square.Parse("e1"), Square.Parse("e2"))).Castling);
        Assert.Equal(CastlingRights.All & ~CastlingRights.WhiteKingside,
            Position.FromFen(fen).Apply(new Move(Square.Parse("h1"), Square.Parse("h5"))).Castling);
    }

    [Fact]
    public void Apply_CapturarTorreNoCanto_TiraDireitoDeRoqueDoAdversario()
    {
        var p = Position.FromFen("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1")
            .Apply(new Move(Square.Parse("a1"), Square.Parse("a8"), MoveFlags.Capture));

        Assert.Equal(CastlingRights.WhiteKingside | CastlingRights.BlackKingside, p.Castling);
    }

    [Fact]
    public void Apply_PecaDoAdversario_Lanca()
    {
        Assert.Throws<InvalidOperationException>(() =>
            Position.Initial.Apply(new Move(Square.Parse("e7"), Square.Parse("e5"))));
    }
}
