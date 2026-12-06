#!/usr/bin/env bash
# Evals: provas executáveis da spec (evals/**/*.eval.ts).
# Com PHOENIX_FAST=1, o vitest.config.ts pula os evals que precisam de um Edge real (*.browser.eval.ts).
set -euo pipefail
npx --no-install vitest run --project evals
