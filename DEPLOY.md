# Deploy — Railway + chess.estevoo-dev.com

Um único serviço Docker: a API ASP.NET Core serve o Angular, o REST e o SignalR na mesma
origem. **Sem banco e sem volume** — as partidas vivem só na memória e se apagam sozinhas.
Sem CI/GitHub Actions: build e testes rodam localmente antes de publicar.

## 1. Antes de publicar (local)
```sh
./scripts/test.sh                 # todos os testes (.NET + Angular)
docker compose up --build         # opcional: roda a imagem de produção em http://localhost:8080
```

## 2. Railway
1. Novo projeto → *Deploy from GitHub repo* → este repositório (branch `main`).
2. Em *Settings*, configure no painel (o "Config as Code" do Railway foi descontinuado para serviços
   novos, então o `railway.json` fica só como referência): branch de produção, builder **Dockerfile**
   (`/Dockerfile`), **1 réplica**, **Serverless desligado**, healthcheck em `/health`.
3. **Não** adicione banco, volume nem réplicas extras (o estado é em memória; 2 instâncias quebram as partidas).
4. Variáveis: nenhuma obrigatória. Opcionais:
   - `GameExpiration__WaitingForOpponent`, `GameExpiration__Inactive`, `GameExpiration__AfterFinished` (ex.: `00:10:00`)
   - `RateLimit__CreateGamesPerWindow` (padrão 20 por IP a cada 10 min)
   - `PORT` é definida pelo próprio Railway.
5. Como publicar (escolha uma):
   - **Manual:** botão *Deploy* no painel do Railway.
   - **Automático:** auto-deploy do Railway a cada push na `main` (integração do Railway, não é GitHub Actions).

## 3. Domínio
1. Railway → serviço → *Settings → Networking → Custom Domain* → `chess.estevoo-dev.com`.
2. No DNS de `estevoo-dev.com`, crie o registro que o Railway mostrar:
   - **CNAME** `chess` → `<alvo>.up.railway.app` (+ TXT de verificação, se pedir).
3. Aguarde o certificado HTTPS automático do Railway.

## 4. Conferir em produção
- `https://chess.estevoo-dev.com/health` → `{"status":"ok"}`
- Criar partida online, abrir o link em outro aparelho e jogar até o fim:
  os lances aparecem na hora (WebSocket/SignalR passando pelo proxy do Railway).
