using FatalChess.Engine;

namespace FatalChess.Engine.Tests;

public class FenTests
{
    [Theory]
    [InlineData(Position.StartFen)]
    [InlineData("r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1")]
    [InlineData("8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1")]
    [InlineData("rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2")]
    [InlineData("rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8")]
    public void FromFen_ToFen_IdaEVolta(string fen)
    {
        Assert.Equal(fen, Position.FromFen(fen).ToFen());
    }

    [Fact]
    public void PosicaoInicial_TemPecasNasCasasCertas()
    {
        var p = Position.Initial;

        Assert.Equal(new Piece(PieceType.King, Color.White), p["e1"]);
        Assert.Equal(new Piece(PieceType.Queen, Color.Black), p["d8"]);
        Assert.Equal(new Piece(PieceType.Pawn, Color.White), p["a2"]);
        Assert.Null(p["e4"]);
        Assert.Equal(Color.White, p.SideToMove);
        Assert.Equal(CastlingRights.All, p.Castling);
        Assert.Null(p.EnPassantSquare);
        Assert.Equal(0, p.HalfmoveClock);
        Assert.Equal(1, p.FullmoveNumber);
    }

    [Fact]
    public void FromFen_LeEnPassantEContadores()
    {
        var p = Position.FromFen("rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 3 7");

        Assert.Equal(Square.Parse("e6"), p.EnPassantSquare);
        Assert.Equal(3, p.HalfmoveClock);
        Assert.Equal(7, p.FullmoveNumber);
    }

    [Fact]
    public void FromFen_SemContadores_UsaPadrao()
    {
        var p = Position.FromFen("4k3/8/8/8/8/8/8/4K3 b - -");

        Assert.Equal(Color.Black, p.SideToMove);
        Assert.Equal("4k3/8/8/8/8/8/8/4K3 b - - 0 1", p.ToFen());
    }

    [Theory]
    [InlineData("")]
    [InlineData("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP w KQkq - 0 1")] // 7 fileiras
    [InlineData("rnbqkbnr/pppppppp/9/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1")] // fileira grande demais
    [InlineData("rnbqkbnr/ppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1")] // fileira curta
    [InlineData("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR x KQkq - 0 1")] // vez inválida
    [InlineData("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkX - 0 1")] // roque inválido
    [InlineData("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KKkq - 0 1")] // roque repetido
    [InlineData("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq e4 0 1")] // en passant na fileira errada
    [InlineData("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - -1 1")] // contador negativo
    [InlineData("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQ1BNR w kq - 0 1")] // sem rei branco
    [InlineData("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNX w KQkq - 0 1")] // peça inválida
    public void FromFen_Invalido_LancaFormatException(string fen)
    {
        Assert.Throws<FormatException>(() => Position.FromFen(fen));
    }

    [Theory]
    [InlineData("a1", 0)]
    [InlineData("h1", 7)]
    [InlineData("e4", 28)]
    [InlineData("h8", 63)]
    public void Square_ParseENome(string name, int index)
    {
        Assert.Equal(index, Square.Parse(name));
        Assert.Equal(name, Square.Name(index));
    }

    [Theory]
    [InlineData("i1")]
    [InlineData("a9")]
    [InlineData("a")]
    public void Square_ParseInvalido_Lanca(string name)
    {
        Assert.Throws<FormatException>(() => Square.Parse(name));
    }
}
