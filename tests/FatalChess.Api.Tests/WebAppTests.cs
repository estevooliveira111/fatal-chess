using System.Text.Json;
using Microsoft.AspNetCore.StaticFiles;

namespace FatalChess.Api.Tests;

/// <summary>O jogo é um webapp instalável (PWA): manifesto, ícones, service worker e cache certo.</summary>
public class WebAppTests
{
    private static readonly string Web = Path.Combine(FindRepoRoot(), "src", "FatalChess.Web");

    private static string FindRepoRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "FatalChess.slnx"))) dir = dir.Parent;
        return dir?.FullName ?? throw new InvalidOperationException("Raiz do repositório não encontrada.");
    }

    [Theory]
    [InlineData("main-ABCD1234.js")]
    [InlineData("chunk-Z9Y8X7W6.js")]
    [InlineData("styles-QWERTY12.css")]
    public void ArquivosComHash_FicamEmCacheParaSempre(string arquivo) => Assert.True(StaticCache.IsHashed(arquivo));

    [Theory]
    [InlineData("index.html")]
    [InlineData("ngsw-worker.js")]
    [InlineData("ngsw.json")]
    [InlineData("safety-worker.js")]
    [InlineData("manifest.webmanifest")]
    [InlineData("icon-512.png")]
    [InlineData("favicon.ico")]
    public void ArquivosSemHash_SempreRevalidam(string arquivo) => Assert.False(StaticCache.IsHashed(arquivo));

    [Fact]
    public void Manifesto_InstalavelEmTelaCheia()
    {
        using var json = JsonDocument.Parse(File.ReadAllText(Path.Combine(Web, "public", "manifest.webmanifest")));
        var root = json.RootElement;

        Assert.Equal("Fatal Chess", root.GetProperty("name").GetString());
        Assert.Equal("standalone", root.GetProperty("display").GetString());
        Assert.Equal("/", root.GetProperty("start_url").GetString());

        var icones = root.GetProperty("icons").EnumerateArray().ToList();
        foreach (var tamanho in new[] { "192x192", "512x512" })
            Assert.Contains(icones, i => i.GetProperty("sizes").GetString() == tamanho);
        Assert.Contains(icones, i => i.GetProperty("purpose").GetString() == "maskable");
        foreach (var icone in icones)
            Assert.True(File.Exists(Path.Combine(Web, "public", icone.GetProperty("src").GetString()!)));
    }

    [Fact]
    public void IndexHtml_ApontaManifestoEIcones()
    {
        var index = File.ReadAllText(Path.Combine(Web, "src", "index.html"));

        Assert.Contains("rel=\"manifest\" href=\"manifest.webmanifest\"", index);
        Assert.Contains("name=\"theme-color\"", index);
        Assert.Contains("rel=\"apple-touch-icon\"", index);
    }

    [Fact]
    public void ServiceWorker_NuncaGuardaApiNemTempoReal()
    {
        using var angular = JsonDocument.Parse(File.ReadAllText(Path.Combine(Web, "angular.json")));
        var opcoes = angular.RootElement.GetProperty("projects").GetProperty("FatalChess.Web")
            .GetProperty("architect").GetProperty("build").GetProperty("options");
        Assert.Equal("ngsw-config.json", opcoes.GetProperty("serviceWorker").GetString());

        using var ngsw = JsonDocument.Parse(File.ReadAllText(Path.Combine(Web, "ngsw-config.json")));
        // Partidas são ao vivo: nada de dataGroups (cache de respostas da API).
        Assert.False(ngsw.RootElement.TryGetProperty("dataGroups", out _));
        var navegacao = ngsw.RootElement.GetProperty("navigationUrls").EnumerateArray().Select(e => e.GetString()).ToList();
        Assert.Contains("!/api/**", navegacao);
        Assert.Contains("!/hubs/**", navegacao);
        Assert.Contains("!/health", navegacao);

        // Nenhum grupo de arquivos do service worker pega /api ou /hubs.
        var arquivos = ngsw.RootElement.GetProperty("assetGroups").EnumerateArray()
            .SelectMany(g => g.GetProperty("resources").TryGetProperty("files", out var f) ? f.EnumerateArray() : Enumerable.Empty<JsonElement>())
            .Concat(ngsw.RootElement.GetProperty("assetGroups").EnumerateArray()
                .SelectMany(g => g.GetProperty("resources").TryGetProperty("urls", out var u) ? u.EnumerateArray() : Enumerable.Empty<JsonElement>()))
            .Select(e => e.GetString()!)
            .ToList();
        Assert.DoesNotContain(arquivos, a => a.StartsWith("/api") || a.StartsWith("/hubs") || a == "/**");
    }

    [Fact]
    public void BuildDeProducao_SemCssCriticoInline_QueACspBloquearia()
    {
        // O CSS crítico inline do Angular usa onload="this.media='all'", que a CSP (script-src 'self') bloqueia.
        using var angular = JsonDocument.Parse(File.ReadAllText(Path.Combine(Web, "angular.json")));
        var producao = angular.RootElement.GetProperty("projects").GetProperty("FatalChess.Web")
            .GetProperty("architect").GetProperty("build").GetProperty("configurations").GetProperty("production");

        Assert.False(producao.GetProperty("optimization").GetProperty("styles").GetProperty("inlineCritical").GetBoolean());
        var index = File.ReadAllText(Path.Combine(Web, "src", "index.html"));
        Assert.DoesNotContain("onload=", index);
        Assert.DoesNotMatch(@"<script(?![^>]*\ssrc=)[^>]*>", index);
    }

    [Fact]
    public void Manifesto_TemContentTypeCorreto()
    {
        Assert.True(new FileExtensionContentTypeProvider().TryGetContentType("manifest.webmanifest", out var tipo));
        Assert.Equal("application/manifest+json", tipo);
    }
}
