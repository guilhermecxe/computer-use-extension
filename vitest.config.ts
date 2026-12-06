import { defineConfig } from "vitest/config";

// PHOENIX_FAST=1 (pre-commit e hooks): pula evals que precisam de um Edge real (*.browser.eval.ts).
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
          testTimeout: 30_000,
        },
      },
    ],
  },
});
