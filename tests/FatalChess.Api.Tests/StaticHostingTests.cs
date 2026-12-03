using System.Net;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace FatalChess.Api.Tests;

/// <summary>Em produção a API serve o build do Angular (wwwroot) na mesma origem.</summary>
public sealed class StaticHostingTests : IClassFixture<WebApplicationFactory<Program>>, IDisposable
{
    private readonly string _webRoot = Directory.CreateTempSubdirectory("fatal-chess-wwwroot").FullName;
    private readonly HttpClient _client;

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    public StaticHostingTests(WebApplicationFactory<Program> factory)
    {
        File.WriteAllText(Path.Combine(_webRoot, "index.html"), "<!doctype html><title>Fatal Chess</title><fc-root></fc-root>");
        File.WriteAllText(Path.Combine(_webRoot, "main-ABCD1234.js"), "console.log('ok')");
        _client = factory.WithWebHostBuilder(b => b.UseWebRoot(_webRoot)).CreateClient();
    }

    [Fact]
    public async Task Raiz_ServeOIndexDoAngular()
    {
        var response = await _client.GetAsync("/", Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains("Fatal Chess", await response.Content.ReadAsStringAsync(Ct));
        Assert.Equal("no-cache", response.Headers.CacheControl?.ToString());
    }

    [Fact]
    public async Task RotaDoAngular_CaiNoIndex()
    {
        var response = await _client.GetAsync("/game/abc123", Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("text/html", response.Content.Headers.ContentType?.MediaType);
        Assert.Contains("<fc-root>", await response.Content.ReadAsStringAsync(Ct));
    }

    [Fact]
    public async Task ArquivoComHash_CacheLongo()
    {
        var response = await _client.GetAsync("/main-ABCD1234.js", Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("public, max-age=31536000, immutable", response.Headers.CacheControl?.ToString());
    }

    [Fact]
    public async Task RotaDeApiInexistente_404_NaoIndex()
    {
        var response = await _client.GetAsync("/api/nao/existe", Ct);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("application/json", response.Content.Headers.ContentType?.MediaType);
    }

    [Fact]
    public async Task HealthEApi_ContinuamFuncionando()
    {
        Assert.Equal(HttpStatusCode.OK, (await _client.GetAsync("/health", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync("/api/games/naoexiste", Ct)).StatusCode);
    }

    [Fact]
    public async Task CabecalhosDeSeguranca()
    {
        var response = await _client.GetAsync("/", Ct);

        Assert.Equal("nosniff", response.Headers.GetValues("X-Content-Type-Options").Single());
        Assert.Equal("DENY", response.Headers.GetValues("X-Frame-Options").Single());
        Assert.Equal("no-referrer", response.Headers.GetValues("Referrer-Policy").Single());
    }

    [Theory]
    [InlineData("/")]
    [InlineData("/convite/qualquer")]
    [InlineData("/api/games/naoexiste")]
    public async Task Hsts_EmTodasAsRespostas(string url)
    {
        var response = await _client.GetAsync(url, Ct);

        Assert.Equal("max-age=31536000; includeSubDomains", response.Headers.GetValues("Strict-Transport-Security").Single());
    }

    [Fact]
    public async Task Csp_SoCodigoDoProprioSite()
    {
        var response = await _client.GetAsync("/", Ct);
        var diretivas = response.Headers.GetValues("Content-Security-Policy").Single()
            .Split(';', StringSplitOptions.TrimEntries)
            .ToDictionary(d => d.Split(' ')[0], d => d[(d.IndexOf(' ') + 1)..]);

        Assert.Equal("'self'", diretivas["default-src"]);
        Assert.Equal("'self'", diretivas["script-src"]); // sem 'unsafe-inline' nem 'unsafe-eval'
        Assert.Equal("'none'", diretivas["frame-ancestors"]);
        Assert.Equal("'none'", diretivas["object-src"]);
        Assert.Equal("'self' data: blob:", diretivas["img-src"]); // texturas em canvas do 3D
        Assert.Equal($"'self' wss://{_client.BaseAddress!.Authority}", diretivas["connect-src"]);
        Assert.Contains("'self'", diretivas["worker-src"]); // service worker do PWA
    }

    public void Dispose()
    {
        _client.Dispose();
        Directory.Delete(_webRoot, recursive: true);
    }
}
