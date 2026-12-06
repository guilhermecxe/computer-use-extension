# 0003 — Rodar os evals no Edge instalado, carregando a extensão pelo CDP

Status: aceita
Data: 2026-12-06
Afeta: spec/conexao.md, spec/abas.md, spec/navegacao.md, spec/leitura.md, spec/acoes.md, spec/diagnostico.md

## Contexto
Os evals precisam exercitar o caminho real: cliente MCP → servidor → extensão → navegador. Para isso
o teste precisa abrir um navegador com a extensão carregada. O Edge e o Chrome oficiais removeram a
flag `--load-extension`, e a documentação da Playwright recomenda baixar o Chromium dela. Mas o projeto
tem um limite de 1 GB em disco que inclui downloads fora da pasta, e o Chromium ocuparia boa parte disso.

## Decisão
Os evals com navegador (`*.browser.eval.ts`) abrem o Microsoft Edge já instalado (Playwright,
`channel: "msedge"`, contexto persistente, sem a flag padrão `--disable-extensions`, com
`--enable-unsafe-extension-debugging`) e carregam a extensão com o comando CDP
`Extensions.loadUnpacked`. Testado em 2026-12-06: o service worker roda com `chrome.debugger` e
`chrome.tabGroups`, também em modo headless.

## Alternativas consideradas
- Chromium da Playwright com `--load-extension` (caminho documentado): download de centenas de MB,
  contando contra o limite de 1 GB, e testaria outro navegador que não o Edge.
- Só testes manuais no Edge: nenhuma prova automática dos comportamentos da spec.
- Testar a extensão com as APIs do navegador simuladas (mocks): não provaria cliques confiáveis,
  screenshots, árvore de acessibilidade nem o grupo de abas.

## Consequências
- (+) Nenhum navegador baixado; os evals testam o Edge de verdade.
- (−) Depende de um comando CDP e de uma flag sem garantia de estabilidade. Se o Edge mudar, os evals
  quebram na montagem do ambiente (falha clara, não falso positivo) e esta decisão precisa ser revista.
- (−) A máquina (e o runner do CI) precisa ter o Edge instalado.

## Como verificar
Todos os `evals/**/*.browser.eval.ts` usam `evals/_support/ambiente.ts`, que monta esse ambiente.
