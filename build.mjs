// Build: dist/server/main.js (Node) e dist/extension/ (extensão MV3 não empacotada).
import { build } from "esbuild";
import { copyFileSync, mkdirSync, rmSync } from "node:fs";

rmSync("dist", { recursive: true, force: true });
mkdirSync("dist/extension", { recursive: true });

await build({
  entryPoints: ["src/server/main.ts"],
  outfile: "dist/server/main.js",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  packages: "external",
  logLevel: "warning",
});

await build({
  entryPoints: ["src/extension/background.ts"],
  outfile: "dist/extension/background.js",
  bundle: true,
  platform: "browser",
  format: "esm",
  target: "chrome120",
  logLevel: "warning",
});
copyFileSync("src/extension/manifest.json", "dist/extension/manifest.json");
console.log("build ok: dist/server/main.js, dist/extension/");
