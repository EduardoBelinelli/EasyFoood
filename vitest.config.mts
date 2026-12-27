import path from "node:path";
import { defineConfig } from "vitest/config";

const raiz = import.meta.dirname;

export default defineConfig({
  resolve: {
    alias: {
      "@": path.join(raiz, "src"),
      // Fora do Next, "server-only" sempre dá erro; nos testes vira um arquivo vazio.
      "server-only": path.join(raiz, "node_modules/server-only/empty.js"),
    },
  },
  test: {
    include: ["testes/**/*.test.{ts,tsx}"],
    environment: "node",
    setupFiles: ["testes/preparo.ts"],
  },
});
