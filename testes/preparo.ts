import { vi } from "vitest";

// Vale para todos os testes. Fora do Next, estas funções não existem: aqui, a leitura do
// cardápio vai direto ao banco de mentira, e a foto antiga é apagada na hora. Quem testa
// o cardápio guardado é cardapio-guardado.test.ts.
vi.mock("@/lib/cardapio-guardado", () => ({
  guardarPorSlug: (_nome: string, ler: (slug: string) => Promise<unknown>) =>
    async (slug: string) =>
      /^[a-z0-9-]{3,40}$/.test(slug) ? ler(slug) : null,
  vencerCardapio: vi.fn(),
}));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (tarefa: () => unknown) => void tarefa(),
}));
