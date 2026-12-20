/**
 * Сборка прототипа в статику: dist/app.js + dist/style.css.
 *
 * Используется обычный vite из devDependencies репозитория (npm ci).
 * Сборка не трогает основное приложение: только эту папку.
 *
 * Запуск: node tools/battle-prototype/build.mjs
 */
import { copyFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const here = dirname(fileURLToPath(import.meta.url));

await build({
  configFile: false,
  root: here,
  logLevel: "info",
  build: {
    outDir: resolve(here, "dist"),
    emptyOutDir: true,
    target: "es2019",
    cssCodeSplit: false,
    minify: false,
    lib: {
      entry: resolve(here, "src/app.ts"),
      formats: ["iife"],
      name: "BattlePrototype",
      fileName: () => "app.js",
      cssFileName: "style",
    },
  },
});

// Стили лежат отдельным файлом: страница подключает их напрямую (в том числе через file://).
await copyFile(resolve(here, "src/style.css"), resolve(here, "dist/style.css"));

process.stdout.write("\nГотово: tools/battle-prototype/dist/app.js и dist/style.css\n");
