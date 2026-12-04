#!/bin/sh
# Roda todos os testes do projeto (.NET + Angular). Use antes de cada commit.
set -e
cd "$(dirname "$0")/.."

echo "==> Testes .NET"
dotnet test FatalChess.slnx

echo "==> Testes Angular"
cd src/FatalChess.Web
[ -d node_modules ] || npm ci
npx ng test --watch=false

echo "==> Etapa 2 só sob demanda (build + verificação do bundle)"
npx ng build --progress=false
cd ../..
node scripts/verifica-lazy-load.mjs

echo "==> Tudo verde ✅"
