#!/usr/bin/env bash
# Evals: provas executáveis da spec (evals/**/*.eval.ts).
# Os evals usam o build (dist/), então ele é gerado antes (spec/conexao.md, Interface pública).
# Com PHOENIX_FAST=1, o vitest.config.ts pula os evals que precisam de navegador (*.browser.eval.ts).
set -euo pipefail
npm run build --if-present
npx --no-install vitest run --project evals
