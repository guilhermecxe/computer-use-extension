import { defineConfig } from "vitest/config";

// PHOENIX_FAST=1 (pre-commit e hooks): pula evals que precisam de navegador (*.browser.eval.ts).
const fast = process.env.PHOENIX_FAST === "1";

export default defineConfig({
  test: {
    passWithNoTests: true,
    projects: [
      {
        test: {
          name: "unit",
          environment: "node",
          include: ["src/**/*.test.ts"],
        },
      },
      {
        test: {
          name: "evals",
          environment: "node",
          include: ["evals/**/*.eval.ts"],
          exclude: fast ? ["evals/**/*.browser.eval.ts"] : [],
          testTimeout: 60_000,
          hookTimeout: 90_000,
          // Cada arquivo abre o próprio navegador; um de cada vez evita disputa de CPU e timeouts falsos.
          fileParallelism: false,
        },
      },
    ],
  },
});
