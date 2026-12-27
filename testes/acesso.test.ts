import { AuthRetryableFetchError, AuthSessionMissingError } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mudarAberta } from "@/app/painel/acoes";
import PaginaCardapio from "@/app/painel/cardapio/page";
import LayoutPainel from "@/app/painel/layout";
import { salvarLoja } from "@/app/painel/loja/acoes";
import PaginaLoja from "@/app/painel/loja/page";
import PaginaPedidos from "@/app/painel/page";
import PaginaPerfil from "@/app/painel/perfil/page";

// Supabase de mentira: nenhum teste sai para a internet.
const { getClaims, from, maybeSingle } = vi.hoisted(() => {
  const maybeSingle = vi.fn();
  // A tela Pedidos lê a lista junto com a loja, sem esperar por ela.
  const lista = { overrideTypes: async () => ({ data: [], error: null }) };
  const or = () => ({ order: () => ({ order: () => lista }) });
  return {
    getClaims: vi.fn(),
    maybeSingle,
    from: vi.fn(() => ({ select: () => ({ eq: () => ({ maybeSingle, or }) }) })),
  };
});
vi.mock("@/lib/supabase/servidor", () => ({
  criarClienteServidor: async () => ({ auth: { getClaims }, from }),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  redirect: (destino: string) => {
    throw new Error(`IR PARA ${destino}`);
  },
}));

const paginas = {
  "/painel": () => PaginaPedidos(),
  "/painel/cardapio": () => PaginaCardapio(),
  "/painel/loja": () => PaginaLoja(),
  "/painel/perfil": () => PaginaPerfil(),
  "layout do painel": () =>
    LayoutPainel({ children: null, params: Promise.resolve({}) }),
};
const acoes = {
  mudarAberta: () => mudarAberta(true),
  salvarLoja: () => salvarLoja({} as never),
};

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://supabase.invalid");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "chave-de-teste");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("sem login", () => {
  beforeEach(() => {
    getClaims.mockResolvedValue({
      data: null,
      error: new AuthSessionMissingError(),
    });
  });

  it.each(Object.entries({ ...paginas, ...acoes }))(
    "%s vai para /entrar sem consultar o banco",
    async (_nome, abrir) => {
      await expect(abrir()).rejects.toThrow("IR PARA /entrar");
      expect(from).not.toHaveBeenCalled();
    },
  );
});

describe("com login e sem loja", () => {
  beforeEach(() => {
    getClaims.mockResolvedValue({ data: { claims: { sub: "u1" } }, error: null });
    maybeSingle.mockResolvedValue({ data: null, error: null });
  });

  it.each(["/painel", "/painel/cardapio"] as const)(
    "%s vai para /painel/loja",
    async (caminho) => {
      await expect(paginas[caminho]()).rejects.toThrow("IR PARA /painel/loja");
    },
  );

  it("/painel/loja abre", async () => {
    await expect(PaginaLoja()).resolves.toBeTruthy();
  });
});

it("Supabase fora do ar dá erro, não manda para /entrar", async () => {
  getClaims.mockResolvedValue({
    data: null,
    error: new AuthRetryableFetchError("sem rede", 0),
  });
  await expect(PaginaPedidos()).rejects.toThrow("Não consegui falar com o Supabase.");
});
