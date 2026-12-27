import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import PaginaDashboard from "@/app/painel/dashboard/page";
import { inicioDoPeriodo, lerPeriodo, type Periodo } from "@/lib/dashboard";

const LOJA = "10000000-0000-4000-8000-000000000001";

const { exigirLoja, rpc, single } = vi.hoisted(() => ({
  exigirLoja: vi.fn(),
  rpc: vi.fn(),
  single: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/acesso", () => ({ exigirDono: exigirLoja }));
vi.mock("@/lib/supabase/config", () => ({ configSupabase: () => ({}) }));
vi.mock("@/lib/supabase/servidor", () => ({
  criarClienteServidor: async () => ({ rpc }),
}));

const ZERADO = {
  pedidos_feitos: 0,
  pedidos_finalizados: 0,
  subtotal_centavos: 0,
  taxa_entrega_centavos: 0,
  total_centavos: 0,
};

beforeEach(() => {
  exigirLoja.mockReset().mockResolvedValue({ id: LOJA });
  single.mockReset().mockResolvedValue({ data: ZERADO, error: null });
  rpc.mockReset().mockReturnValue({ single });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

async function abrir(busca: Record<string, string | string[]> = {}) {
  const pagina = await PaginaDashboard({
    params: Promise.resolve({}),
    searchParams: Promise.resolve(busca),
  });
  return renderToStaticMarkup(pagina);
}
/** Os textos da página, na ordem em que aparecem. */
const textos = (html: string) => html.split(/<[^>]*>/).filter(Boolean);
const periodoAtual = (html: string) =>
  html.match(/<a (?=[^>]*aria-current="page")[^>]*>([^<]*)/)?.[1];

const TOPO = ["Dashboard", "Hoje", "7 dias", "Este mês"];
const NOTA = "Pedidos cancelados contam em Pedidos feitos, mas não entram nos valores.";

describe("início do período, em Brasília", () => {
  // As horas estão em UTC: meia-noite em Brasília são 3h.
  it.each<[string, string, Periodo, string]>([
    ["de tarde", "2026-12-26T18:00", "hoje", "2026-12-26"],
    ["de tarde", "2026-12-26T18:00", "7dias", "2026-12-20"],
    ["de tarde", "2026-12-26T18:00", "mes", "2026-12-01"],
    ["23h59", "2026-12-27T02:59", "hoje", "2026-12-26"],
    ["23h59", "2026-12-27T02:59", "7dias", "2026-12-20"],
    ["meia-noite", "2026-12-27T03:00", "hoje", "2026-12-27"],
    ["meia-noite", "2026-12-27T03:00", "7dias", "2026-12-21"],
    ["último minuto do mês", "2026-12-01T02:59", "mes", "2026-11-01"],
    ["primeiro minuto do dia 1º", "2026-12-01T03:00", "mes", "2026-12-01"],
    ["dia 1º", "2026-12-01T15:00", "hoje", "2026-12-01"],
    ["dia 1º", "2026-12-01T15:00", "7dias", "2026-11-25"],
    ["último minuto do ano", "2027-01-01T02:59", "hoje", "2026-12-31"],
    ["último minuto do ano", "2027-01-01T02:59", "mes", "2026-12-01"],
    ["primeiro minuto do ano", "2027-01-01T03:00", "hoje", "2027-01-01"],
    ["primeiro minuto do ano", "2027-01-01T03:00", "7dias", "2026-12-26"],
    ["primeiro minuto do ano", "2027-01-01T03:00", "mes", "2027-01-01"],
    ["1º de março, ano bissexto", "2028-03-01T12:00", "7dias", "2028-02-24"],
  ])("%s (%s), %s", (_quando, agora, periodo, dia) => {
    expect(inicioDoPeriodo(periodo, new Date(`${agora}:00Z`))).toBe(
      `${dia}T03:00:00.000Z`,
    );
  });

  it("período desconhecido vira hoje", () => {
    expect(["hoje", "7dias", "mes"].map(lerPeriodo)).toEqual(["hoje", "7dias", "mes"]);
    for (const valor of [undefined, "", "ano", "MES", ["mes", "hoje"], "constructor"]) {
      expect(lerPeriodo(valor)).toBe("hoje");
    }
  });
});

describe("página Dashboard", () => {
  it("busca sempre a loja do login, mesmo com outra no endereço", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-26T18:00:00Z") });
    try {
      await abrir({ periodo: "mes", loja: "outra", loja_id: "outra", p_loja_id: "outra" });
    } finally {
      vi.useRealTimers();
    }
    expect(rpc.mock.calls).toEqual([
      ["numeros_da_loja", { p_loja_id: LOJA, p_inicio: "2026-12-01T03:00:00.000Z" }],
    ]);
  });

  it("sem login ou sem loja, não busca nada", async () => {
    exigirLoja.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(abrir()).rejects.toThrow("NEXT_REDIRECT");
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    [{}, "Hoje"],
    [{ periodo: "hoje" }, "Hoje"],
    [{ periodo: "7dias" }, "7 dias"],
    [{ periodo: "mes" }, "Este mês"],
    [{ periodo: "ano" }, "Hoje"],
  ])("com %j, o período marcado é %s", async (busca, nome) => {
    expect(periodoAtual(await abrir(busca))).toBe(nome);
  });

  it("mostra os valores", async () => {
    single.mockResolvedValue({
      data: {
        pedidos_feitos: 1234,
        pedidos_finalizados: 7,
        subtotal_centavos: 12_345_678,
        taxa_entrega_centavos: 4_550,
        total_centavos: 12_350_228,
      },
      error: null,
    });
    expect(textos(await abrir())).toEqual([
      ...TOPO,
      ...["Total da loja", "R$ 123.456,78", "Só os produtos, já com os descontos"],
      ...["Taxas de entrega", "R$ 45,50", "Só as entregas"],
      ...["Total geral", "R$ 123.502,28", "Loja + entregas"],
      ...["Pedidos feitos", "1.234", "Pedidos finalizados", "7"],
      NOTA,
    ]);
  });

  it("sem pedidos, mostra zeros e avisa", async () => {
    expect(textos(await abrir())).toEqual([
      ...TOPO,
      "Nenhum pedido neste período.",
      ...["Total da loja", "R$ 0,00", "Só os produtos, já com os descontos"],
      ...["Taxas de entrega", "R$ 0,00", "Só as entregas"],
      ...["Total geral", "R$ 0,00", "Loja + entregas"],
      ...["Pedidos feitos", "0", "Pedidos finalizados", "0"],
      NOTA,
    ]);
  });

  it("se a busca falhar, mostra só o aviso e o botão, sem quebrar a página", async () => {
    single.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "x" } });
    const html = await abrir({ periodo: "7dias" });
    expect(textos(html)).toEqual([
      ...TOPO,
      "Não consegui carregar os números.",
      "Tentar de novo",
    ]);
    expect(periodoAtual(html)).toBe("7 dias");
  });
});
