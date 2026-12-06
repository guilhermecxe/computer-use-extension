#!/usr/bin/env bash
# Unit tests da implementação (src/**/*.test.ts). Descartáveis, como a implementação.
set -euo pipefail
npx --no-install vitest run --project unit
