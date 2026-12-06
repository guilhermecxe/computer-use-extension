#!/usr/bin/env bash
# Verificação de tipos (TypeScript strict) em src/ e evals/.
set -euo pipefail
npx --no-install tsc --noEmit
