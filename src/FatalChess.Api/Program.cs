using System.Text.Json;
using System.Text.Json.Serialization;
using FatalChess.Api.Games;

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
builder.Services.AddSignalR().AddJsonProtocol(options =>
    options.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.CamelCase)));
builder.Services.AddSingleton<GameService>();
builder.Services.Configure<GameExpirationOptions>(builder.Configuration.GetSection(GameExpirationOptions.Section));
builder.Services.AddSingleton<GameCleanupService>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<GameCleanupService>());

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.UseCors(DevCorsPolicy);
}

app.MapGet("/health", () => Results.Ok(new { status = "ok" }));
app.MapGameEndpoints();
app.MapHub<GameHub>(GameHub.Path);

app.Run();

public partial class Program;
