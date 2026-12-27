import path from "node:path";
import type { NextConfig } from "next";

// A pasta de cima (C:\Users\eduar) tem um package-lock.json solto. Sem fixar a
// raiz aqui, o Next poderia achar que o projeto começa lá.
const raiz = path.resolve(import.meta.dirname);

const nextConfig: NextConfig = {
  outputFileTracingRoot: raiz,
  devIndicators: false,
  // O "npm run dev" escreveria no terminal o que cada ação recebe, inclusive senhas.
  logging: { serverFunctions: false },
  // A foto do produto tem até 2 MB; o padrão do Next é 1 MB.
  experimental: { serverActions: { bodySizeLimit: "3mb" } },
  turbopack: {
    root: raiz,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
