# 0001 — Usar TypeScript em Node e na extensão, com Vitest para testes

Status: aceita
Data: 2026-12-06
Afeta: todos os módulos

## Contexto
O projeto é uma extensão do Microsoft Edge (Manifest V3) que oferece um toolkit de computer use
no navegador para o Claude Code, via MCP. Há duas partes que precisam conversar: o servidor MCP
local e a extensão. O usuário escolheu TypeScript.

## Decisão
- Linguagem: TypeScript nas duas partes (servidor MCP em Node.js ≥ 22 e extensão MV3), com tipos
  compartilhados para o protocolo entre elas em `src/shared/`.
- Gerenciador de pacotes: npm, um único `package.json` na raiz.
- Testes: Vitest, com dois projetos — `unit` (`src/**/*.test.ts`) e `evals` (`evals/**/*.eval.ts`).
- Verificação estática: `tsc --noEmit` em modo `strict`.
- Cliente MCP alvo: Claude Code.

## Alternativas consideradas
- Python no servidor MCP: duas linguagens no mesmo projeto e nenhum tipo compartilhado com a extensão.
- Jest: mais lento e com suporte a ESM/TypeScript menos direto que o Vitest.
- Monorepo com workspaces: complexidade desnecessária enquanto houver só duas partes pequenas.

## Consequências
- (+) Um só toolchain; o protocolo servidor↔extensão é verificado pelo compilador nas duas pontas.
- (+) Vitest roda TypeScript sem passo de build.
- (−) A extensão vai precisar de um passo de empacotamento próprio (a definir quando existir código).

## Como verificar
`scripts/gates.d/10-typecheck.sh`, `20-unit.sh` e `30-evals.sh`.
