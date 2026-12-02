# Imagem única do Fatal Chess: Angular (wwwroot) + API ASP.NET Core. Usada no Railway.
# Build local: docker build -t fatal-chess .   |   Rodar: docker run -p 8080:8080 fatal-chess

# 1) Front-end Angular
FROM node:24-alpine AS web
WORKDIR /web
COPY src/FatalChess.Web/package.json src/FatalChess.Web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY src/FatalChess.Web/ ./
RUN CI=1 NG_CLI_ANALYTICS=false npx ng build --configuration production

# 2) API .NET
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS api
WORKDIR /src
COPY src/FatalChess.Engine/FatalChess.Engine.csproj src/FatalChess.Engine/
COPY src/FatalChess.Api/FatalChess.Api.csproj src/FatalChess.Api/
RUN dotnet restore src/FatalChess.Api/FatalChess.Api.csproj
COPY src/FatalChess.Engine/ src/FatalChess.Engine/
COPY src/FatalChess.Api/ src/FatalChess.Api/
RUN dotnet publish src/FatalChess.Api/FatalChess.Api.csproj -c Release -o /app --no-restore

# 3) Runtime (sem SDK, sem Node, usuário sem privilégios)
FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
ENV ASPNETCORE_ENVIRONMENT=Production \
    DOTNET_CLI_TELEMETRY_OPTOUT=1 \
    PORT=8080
COPY --from=api /app ./
COPY --from=web /web/dist/FatalChess.Web/browser ./wwwroot
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["dotnet", "FatalChess.Api.dll"]
