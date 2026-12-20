import { configDefaults, defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL(".", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
    // Интеграционные тесты требуют отдельной временной базы и запускаются
    // собственным конфигом: npm run test:integration.
    exclude: [...configDefaults.exclude, "tests/integration/**"],
  },
});
