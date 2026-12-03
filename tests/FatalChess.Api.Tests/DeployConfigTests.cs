using System.Text.Json;

namespace FatalChess.Api.Tests;

/// <summary>Garante as regras do deploy no Railway (sem precisar de Docker para rodar o teste).</summary>
public class DeployConfigTests
{
    private static readonly string Root = FindRepoRoot();

    private static string FindRepoRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "FatalChess.slnx"))) dir = dir.Parent;
        return dir?.FullName ?? throw new InvalidOperationException("Raiz do repositório não encontrada.");
    }

    private static string Ler(string arquivo) => File.ReadAllText(Path.Combine(Root, arquivo));

    [Fact]
    public void Railway_UmaReplica_ComHealthcheck()
    {
        using var json = JsonDocument.Parse(Ler("railway.json"));
        var deploy = json.RootElement.GetProperty("deploy");

        // Estado das partidas fica em memória: precisa ser exatamente 1 instância.
        Assert.Equal(1, deploy.GetProperty("numReplicas").GetInt32());
        Assert.Equal("/health", deploy.GetProperty("healthcheckPath").GetString());
        Assert.Equal("DOCKERFILE", json.RootElement.GetProperty("build").GetProperty("builder").GetString());
    }

    [Fact]
    public void Dockerfile_ServeAngularPelaApi_EmProducao()
    {
        var dockerfile = Ler("Dockerfile");

        Assert.Contains("COPY --from=web /web/dist/FatalChess.Web/browser ./wwwroot", dockerfile);
        Assert.Contains("ASPNETCORE_ENVIRONMENT=Production", dockerfile);
        Assert.Contains("USER $APP_UID", dockerfile);
        Assert.DoesNotContain("plan", dockerfile);
    }

    [Fact]
    public void Dockerignore_NuncaLevaAPastaPlan()
    {
        var linhas = Ler(".dockerignore").Split('\n').Select(l => l.Trim());

        Assert.Contains("plan/", linhas);
        Assert.Contains("**/node_modules/", linhas);
    }

    [Fact]
    public void Gitignore_NuncaVersionaAPastaPlan()
    {
        Assert.Contains("/plan/", Ler(".gitignore").Split('\n').Select(l => l.Trim()));
    }

    [Fact]
    public void Compose_SemBanco()
    {
        var compose = Ler("docker-compose.yml");

        Assert.DoesNotContain("postgres", compose, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("volumes", compose);
    }

    [Fact]
    public void Dependabot_CobreNpmNugetEDocker()
    {
        var config = Ler(".github/dependabot.yml");

        Assert.Contains("package-ecosystem: npm", config);
        Assert.Contains("directory: /src/FatalChess.Web", config);
        Assert.Contains("package-ecosystem: nuget", config);
        Assert.Contains("package-ecosystem: docker", config);
    }
}
