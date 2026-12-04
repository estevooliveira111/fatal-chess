using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using FatalChess.Api.Games;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.HttpOverrides;

const string DevCorsPolicy = "DevFrontend";

var builder = WebApplication.CreateBuilder(args);

// Railway define a porta pela variável PORT.
var port = Environment.GetEnvironmentVariable("PORT");
if (!string.IsNullOrWhiteSpace(port))
{
    builder.WebHost.UseUrls($"http://0.0.0.0:{port}");
}

builder.Services.AddCors(options =>
{
    // Só para desenvolvimento: em produção o Angular é servido pela própria API (mesma origem).
    options.AddPolicy(DevCorsPolicy, policy => policy
        .WithOrigins("http://localhost:4200")
        .AllowAnyHeader()
        .AllowAnyMethod()
        .AllowCredentials());
});

builder.Services.ConfigureHttpJsonOptions(options =>
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.CamelCase)));

builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton<GameStore>();
builder.Services.AddSingleton<IGameNotifier, SignalRGameNotifier>();
// Tempo real: o servidor manda um ping a cada 10 s (o proxy do Railway não derruba a conexão ociosa)
// e considera o cliente caído depois de 30 s sem notícias.
builder.Services.AddSignalR(options =>
{
    options.KeepAliveInterval = TimeSpan.FromSeconds(10);
    options.ClientTimeoutInterval = TimeSpan.FromSeconds(30);
    options.MaximumReceiveMessageSize = 16 * 1024;
}).AddJsonProtocol(options =>
    options.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.CamelCase)));
builder.Services.Configure<BotOptions>(builder.Configuration.GetSection(BotOptions.Section));
builder.Services.AddSingleton<BotRunner>();
builder.Services.AddSingleton<GameService>();
builder.Services.AddSingleton<FailedAttempts>();
builder.Services.Configure<GameExpirationOptions>(builder.Configuration.GetSection(GameExpirationOptions.Section));
builder.Services.AddSingleton<GameCleanupService>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<GameCleanupService>());

// O Railway fica na frente como proxy: o IP real vem no X-Forwarded-For.
// ForwardLimit = 1 usa só a entrada que o próprio proxy acrescentou (o cliente não consegue forjar).
builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    options.ForwardLimit = 1;
    options.KnownIPNetworks.Clear();
    options.KnownProxies.Clear();
});

// Um cliente sozinho não pode encher o servidor de partidas.
var createLimit = builder.Configuration.GetValue("RateLimit:CreateGamesPerWindow", 20);
var createWindow = builder.Configuration.GetValue("RateLimit:CreateGamesWindow", TimeSpan.FromMinutes(10));
builder.Services.AddRateLimiter(options =>
{
    options.AddPolicy(GameEndpoints.CreateGamePolicy, context =>
        RateLimitPartition.GetFixedWindowLimiter(
            context.Connection.RemoteIpAddress?.ToString() ?? "desconhecido",
            _ => new FixedWindowRateLimiterOptions { PermitLimit = createLimit, Window = createWindow, QueueLimit = 0 }));
    options.OnRejected = async (context, token) =>
    {
        context.HttpContext.Response.StatusCode = StatusCodes.Status429TooManyRequests;
        await context.HttpContext.Response.WriteAsJsonAsync(
            new { error = "tooManyRequests", message = "Muitas partidas criadas. Espere alguns minutos." }, token);
    };
});

var app = builder.Build();

app.UseForwardedHeaders();

// Cabeçalhos básicos de segurança para todas as respostas.
app.Use(async (context, next) =>
{
    var headers = context.Response.Headers;
    headers["X-Content-Type-Options"] = "nosniff";
    headers["X-Frame-Options"] = "DENY";
    headers["Referrer-Policy"] = "no-referrer";
    headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()";
    // Só HTTPS por um ano (o navegador ignora em HTTP; no Railway o TLS termina no proxy).
    headers.StrictTransportSecurity = "max-age=31536000; includeSubDomains";
    // Só código do próprio site. connect-src inclui o wss:// do mesmo domínio (o Safari antigo não
    // conta WebSocket como 'self'). Texturas do 3D são canvas → data:/blob:.
    var host = context.Request.Host.Value;
    headers.ContentSecurityPolicy = string.Join("; ",
        "default-src 'self'",
        "script-src 'self'",
        $"connect-src 'self' wss://{host}",
        "img-src 'self' data: blob:",
        "style-src 'self' 'unsafe-inline'",
        "font-src 'self'",
        "worker-src 'self'",
        "manifest-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'");
    // Estado da partida, PGN e tempo real nunca ficam em cache (navegador, proxy ou service worker).
    if (context.Request.Path.StartsWithSegments("/api") || context.Request.Path.StartsWithSegments("/hubs"))
    {
        headers.CacheControl = "no-store";
        headers.Pragma = "no-cache";
    }
    await next();
});

// Em produção o build do Angular fica em wwwroot e é servido por aqui (mesma origem da API).
app.UseDefaultFiles();
app.UseStaticFiles(new StaticFileOptions
{
    OnPrepareResponse = context =>
    {
        // Só os arquivos com hash no nome (main-ABC12345.js) podem ficar em cache para sempre.
        // O resto (index.html, service worker, ngsw.json, manifesto, ícones) sempre revalida,
        // senão o webapp instalado nunca enxerga uma versão nova.
        context.Context.Response.Headers.CacheControl = StaticCache.IsHashed(context.File.Name)
            ? "public, max-age=31536000, immutable"
            : "no-cache";
    },
});

app.UseRateLimiter();

if (app.Environment.IsDevelopment())
{
    app.UseCors(DevCorsPolicy);
}

app.MapGet("/health", () => Results.Ok(new { status = "ok" }));
app.MapGameEndpoints();
// WebSocket primeiro; long polling só como reserva (redes que bloqueiam WebSocket).
app.MapHub<GameHub>(GameHub.Path, options =>
    options.Transports = HttpTransportType.WebSockets | HttpTransportType.LongPolling);

// Rotas da API que não existem respondem 404 (não caem no index.html do Angular).
app.Map("/api/{**rest}", () => Results.Json(new { error = "notFound", message = "Rota não encontrada." }, statusCode: 404));

// Qualquer outra rota (ex.: /game/abc) é do Angular.
app.MapFallbackToFile("index.html", new StaticFileOptions
{
    OnPrepareResponse = context => context.Context.Response.Headers.CacheControl = "no-cache",
});

app.Run();

public partial class Program;

/// <summary>Regra de cache dos arquivos estáticos do Angular.</summary>
public static partial class StaticCache
{
    // O Angular gera nomes como main-ABCD1234.js, chunk-ABCD1234.js e styles-ABCD1234.css.
    [System.Text.RegularExpressions.GeneratedRegex(@"-[A-Z0-9]{8}\.(js|mjs|css)$")]
    private static partial System.Text.RegularExpressions.Regex HashedName();

    public static bool IsHashed(string fileName) => HashedName().IsMatch(fileName);
}
