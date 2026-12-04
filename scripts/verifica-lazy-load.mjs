#!/usr/bin/env node
// Confere no build de produção que a Etapa 2 (3D, duelos, sangue, sons, música) não entra no
// carregamento inicial: o app abre leve e só baixa isso quando o tabuleiro 3D aparece.
// Uso: depois de `ng build`, rode `node scripts/verifica-lazy-load.mjs`.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dist = join(import.meta.dirname, '..', 'src', 'FatalChess.Web', 'dist', 'FatalChess.Web', 'browser');
const html = readFileSync(join(dist, 'index.html'), 'utf8');

// Arquivos do carregamento inicial: <script src> e <link rel="modulepreload"> do index.html,
// mais tudo que eles importam estaticamente (import ... from "./chunk-X.js").
const initial = new Set([...html.matchAll(/(?:src|href)="([^"]+\.js)"/g)].map((m) => m[1]));
const queue = [...initial];
while (queue.length) {
  const file = queue.pop();
  const code = readFileSync(join(dist, file), 'utf8');
  for (const [, dep] of code.matchAll(/(?:import|from)\s*["']\.\/([^"']+\.js)["']/g)) {
    if (!initial.has(dep)) {
      initial.add(dep);
      queue.push(dep);
    }
  }
}

// Textos que só existem no código da Etapa 2 (sobrevivem à minificação).
const markers = {
  'tabuleiro 3D (Three.js)': 'WebGLRenderer',
  'fila de animações e botão Pular': 'Pular anima',
  'duelos (estilos de ataque)': 'executa o Rei',
  'sons dos golpes': 'machadada',
  'trilha (tambor de guerra)': '"drum"',
  'configurações de efeitos': 'Sangue e desmembramento',
};

const all = readdirSync(dist).filter((f) => f.endsWith('.js'));
let failed = false;
for (const [what, marker] of Object.entries(markers)) {
  const holders = all.filter((f) => readFileSync(join(dist, f), 'utf8').includes(marker));
  const eager = holders.filter((f) => initial.has(f));
  if (holders.length === 0) {
    console.error(`✗ ${what}: marcador "${marker}" não encontrado em nenhum arquivo (verificação inválida)`);
    failed = true;
  } else if (eager.length) {
    console.error(`✗ ${what} está no carregamento inicial: ${eager.join(', ')}`);
    failed = true;
  } else {
    console.log(`✓ ${what}: só sob demanda (${holders.join(', ')})`);
  }
}

console.log(`Carregamento inicial: ${[...initial].join(', ')}`);
process.exit(failed ? 1 : 0);
