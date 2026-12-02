using FatalChess.Engine;

namespace FatalChess.Engine.Tests;

public class SpecialMovesTests
{
    private static List<Move> Lances(string fen) => MoveGenerator.GeneratePseudoLegal(Position.FromFen(fen));

    private static Move? Achar(string fen, string uci) =>
        Lances(fen).Cast<Move?>().FirstOrDefault(m => m!.Value.ToUci() == uci);

    // ---------- Roque ----------

    private const string RoqueLivre = "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1";

    [Fact]
    public void Roque_DosDoisLados_QuandoLivre()
    {
        Assert.Equal(MoveFlags.CastleKingside, Achar(RoqueLivre, "e1g1")?.Flags);
        Assert.Equal(MoveFlags.CastleQueenside, Achar(RoqueLivre, "e1c1")?.Flags);
    }

    [Fact]
    public void Roque_Pretas()
    {
        var fen = RoqueLivre.Replace(" w ", " b ");
        Assert.NotNull(Achar(fen, "e8g8"));
        Assert.NotNull(Achar(fen, "e8c8"));
    }

    [Fact]
    public void Roque_Apply_MoveReiETorre()
    {
        var p = Position.FromFen(RoqueLivre);

        var pequeno = p.Apply(Achar(RoqueLivre, "e1g1")!.Value);
        Assert.Equal("r3k2r/8/8/8/8/8/8/R4RK1 b kq - 1 1", pequeno.ToFen());

        var grande = p.Apply(Achar(RoqueLivre, "e1c1")!.Value);
        Assert.Equal("r3k2r/8/8/8/8/8/8/2KR3R b kq - 1 1", grande.ToFen());
    }

    [Fact]
    public void Roque_SemDireito_NaoPode()
    {
        const string fen = "r3k2r/8/8/8/8/8/8/R3K2R w Qkq - 0 1";
        Assert.Null(Achar(fen, "e1g1"));
        Assert.NotNull(Achar(fen, "e1c1"));
    }

    [Fact]
    public void Roque_ComPecaNoCaminho_NaoPode()
    {
        Assert.Null(Achar("r3k2r/8/8/8/8/8/8/R3KB1R w KQkq - 0 1", "e1g1"));
        Assert.Null(Achar("r3k2r/8/8/8/8/8/8/RN2K2R w KQkq - 0 1", "e1c1")); // b1 ocupado também impede
    }

    [Fact]
    public void Roque_EmXeque_NaoPode()
    {
        // Torre preta em e5 dá xeque no rei e1.
        const string fen = "r3k2r/8/8/4r3/8/8/8/R3K2R w KQkq - 0 1";
        Assert.Null(Achar(fen, "e1g1"));
        Assert.Null(Achar(fen, "e1c1"));
    }

    [Fact]
    public void Roque_PassandoPorCasaAtacada_NaoPode()
    {
        // Torre preta em f5 ataca f1 → sem roque pequeno; o grande continua possível.
        const string fen = "r3k2r/8/8/5r2/8/8/8/R3K2R w KQkq - 0 1";
        Assert.Null(Achar(fen, "e1g1"));
        Assert.NotNull(Achar(fen, "e1c1"));
    }

    [Fact]
    public void Roque_CasaDeDestinoAtacada_NaoPode()
    {
        // Torre preta em c5 ataca c1.
        Assert.Null(Achar("r3k2r/8/8/2r5/8/8/8/R3K2R w KQkq - 0 1", "e1c1"));
    }

    [Fact]
    public void RoqueGrande_B1Atacada_AindaPode()
    {
        // Só b1 atacada (torre em b5): o rei não passa por b1, então pode.
        Assert.NotNull(Achar("r3k2r/8/8/1r6/8/8/8/R3K2R w KQkq - 0 1", "e1c1"));
    }

    [Fact]
    public void Roque_SemTorre_NaoPode()
    {
        // Direito marcado no FEN, mas a torre não está em h1.
        Assert.Null(Achar("r3k2r/8/8/8/8/8/8/R3K3 w KQkq - 0 1", "e1g1"));
    }

    // ---------- En passant ----------

    [Fact]
    public void EnPassant_CapturaPeaoAoLado()
    {
        const string fen = "4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2";
        var move = Achar(fen, "e5d6");

        Assert.NotNull(move);
        Assert.Equal(MoveFlags.Capture | MoveFlags.EnPassant, move!.Value.Flags);

        var p = Position.FromFen(fen).Apply(move.Value);
        Assert.Equal("4k3/8/3P4/8/8/8/8/4K3 b - - 0 2", p.ToFen());
    }

    [Fact]
    public void EnPassant_Pretas()
    {
        const string fen = "4k3/8/8/8/4Pp2/8/8/4K3 b - e3 0 1";
        var p = Position.FromFen(fen).Apply(Achar(fen, "f4e3")!.Value);

        Assert.Equal("4k3/8/8/8/8/4p3/8/4K3 w - - 0 2", p.ToFen());
    }

    [Fact]
    public void EnPassant_SoNoLanceSeguinte()
    {
        // Mesmo arranjo, mas sem casa de en passant marcada.
        Assert.Null(Achar("4k3/8/8/3pP3/8/8/8/4K3 w - - 0 2", "e5d6"));
    }

    [Fact]
    public void EnPassant_FluxoCompleto_AposAvancoDuplo()
    {
        var p = Position.FromFen("4k3/3p4/8/4P3/8/8/8/4K3 b - - 0 1");
        p = p.Apply(MoveGenerator.GeneratePseudoLegal(p).Single(m => m.ToUci() == "d7d5"));

        Assert.Contains(MoveGenerator.GeneratePseudoLegal(p), m => m.ToUci() == "e5d6" && (m.Flags & MoveFlags.EnPassant) != 0);
    }

    // ---------- Promoção ----------

    [Fact]
    public void Promocao_GeraAsQuatroPecas()
    {
        var promos = Lances("4k3/P7/8/8/8/8/8/4K3 w - - 0 1")
            .Where(m => Square.Name(m.From) == "a7")
            .Select(m => m.ToUci())
            .Order()
            .ToArray();

        Assert.Equal(["a7a8b", "a7a8n", "a7a8q", "a7a8r"], promos);
    }

    [Fact]
    public void Promocao_ComCaptura()
    {
        var capturas = Lances("1r2k3/P7/8/8/8/8/8/4K3 w - - 0 1")
            .Where(m => m.ToUci().StartsWith("a7b8"))
            .ToList();

        Assert.Equal(4, capturas.Count);
        Assert.All(capturas, m => Assert.Equal(MoveFlags.Capture | MoveFlags.Promotion, m.Flags));
    }

    [Fact]
    public void Promocao_Apply_TrocaAPeca()
    {
        const string fen = "4k3/P7/8/8/8/8/8/4K3 w - - 0 1";
        var p = Position.FromFen(fen).Apply(Achar(fen, "a7a8n")!.Value);

        Assert.Equal(new Piece(PieceType.Knight, Color.White), p["a8"]);
        Assert.Null(p["a7"]);
    }

    [Fact]
    public void Promocao_Pretas()
    {
        const string fen = "4k3/8/8/8/8/8/7p/4K3 b - - 0 1";
        var p = Position.FromFen(fen).Apply(Achar(fen, "h2h1q")!.Value);

        Assert.Equal(new Piece(PieceType.Queen, Color.Black), p["h1"]);
    }

    // ---------- Ataque ----------

    [Theory]
    [InlineData("4k3/8/8/8/8/8/3p4/4K3 w - - 0 1", "e1", Color.Black, true)]  // peão preto d2 ataca e1
    [InlineData("4k3/8/8/8/8/8/4p3/4K3 w - - 0 1", "e1", Color.Black, false)] // peão não ataca para frente
    [InlineData("4k3/8/8/8/8/5n2/8/4K3 w - - 0 1", "e1", Color.Black, true)]  // cavalo f3
    [InlineData("4k3/8/8/b7/8/8/8/4K3 w - - 0 1", "e1", Color.Black, true)]   // bispo a5
    [InlineData("4k3/8/8/b7/8/2P5/8/4K3 w - - 0 1", "e1", Color.Black, false)] // bispo bloqueado
    [InlineData("4q3/8/8/8/8/8/8/4K2k w - - 0 1", "e1", Color.Black, true)]   // dama e8 na coluna
    [InlineData("8/8/8/8/8/8/3k4/4K3 w - - 0 1", "e1", Color.Black, true)]    // rei d2
    [InlineData("4k3/8/8/8/8/8/8/4K3 w - - 0 1", "e7", Color.White, false)]
    public void IsSquareAttacked(string fen, string square, Color by, bool expected)
    {
        Assert.Equal(expected, MoveGenerator.IsSquareAttacked(Position.FromFen(fen), Square.Parse(square), by));
    }
}
