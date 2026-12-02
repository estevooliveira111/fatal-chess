# Fatal Chess

Xadrez online (Angular + ASP.NET Core). Sem banco de dados: as partidas vivem só na
memória do servidor e se apagam sozinhas.

## Requisitos
- .NET SDK 10
- Node.js 24.15+ (ou 22.22+) e npm

## Estrutura
```
src/FatalChess.Engine   regras do xadrez (C#, sem dependências)
src/FatalChess.Api      ASP.NET Core: REST + SignalR (porta 5080)
src/FatalChess.Web      Angular (porta 4200, proxy para a API)
tests/                  testes xUnit v3 do motor e da API
scripts/test.sh         roda todos os testes
Dockerfile              imagem única (Angular + API) usada no Railway
railway.json            1 réplica, healthcheck /health
```

## Rodando localmente
Em dois terminais:

```sh
# 1) API
dotnet run --project src/FatalChess.Api --launch-profile http

# 2) Front
cd src/FatalChess.Web
npm ci
npm start
```

Abra http://localhost:4200. O `ng serve` encaminha `/api`, `/hubs` e `/health` para a API
(veja `src/FatalChess.Web/proxy.conf.json`).

## Testes
```sh
./scripts/test.sh
```
Ou separado: `dotnet test FatalChess.slnx` e `cd src/FatalChess.Web && npx ng test --watch=false`.

## Produção
https://chess.estevoo-dev.com (Railway, imagem única do `Dockerfile`). Passo a passo em [DEPLOY.md](DEPLOY.md).

```sh
docker compose up --build   # imagem de produção local em http://localhost:8080
```
