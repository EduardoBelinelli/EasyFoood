import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LayoutLojaCliente from "@/app/loja/[slug]/layout";
import PaginaPedido from "@/app/pedido/[codigo]/page";
import { MenuCliente } from "@/componentes/menu-cliente";
import { MenuPainel } from "@/componentes/menu-painel";

const { tela, temChaveSecreta, buscarLoja, buscarPedido } = vi.hoisted(() => ({
  tela: { caminho: "/" },
  temChaveSecreta: vi.fn(),
  buscarLoja: vi.fn(),
  buscarPedido: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => tela.caminho,
  notFound: () => {
    throw new Error("404");
  },
}));
vi.mock("@/lib/supabase/secreta", () => ({ temChaveSecreta }));
vi.mock("@/lib/conta-cliente", () => ({ buscarLoja }));
vi.mock("@/lib/dados-cliente", () => ({ buscarPedido }));
vi.mock("@/lib/pagamento/pagamento", () => ({ Pagamento: () => null }));

beforeEach(() => {
  temChaveSecreta.mockReset().mockReturnValue(true);
  buscarLoja.mockReset().mockResolvedValue({ id: "1", nome: "X-Tudo", cor: "azul" });
  buscarPedido.mockReset().mockResolvedValue({
    numero: 1,
    status: "novo",
    pagamento: "pago",
    tipo: "retirada",
    taxaEntregaCentavos: 0,
    totalCentavos: 1000,
    itens: [],
    loja: { nome: "X-Tudo", slug: "x-tudo", telefone: null },
  });
});

/** Os links do menu; o atual vem marcado com "*". */
function itens(html: string): string[] {
  const [, menu = ""] = html.match(/<nav[^>]*>(.*?)<\/nav>/) ?? [];
  return [...menu.matchAll(/<a ([^>]*)>(.*?)<\/a>/g)].map(([, atributos, dentro]) => {
    const [, href] = atributos.match(/href="([^"]*)"/) ?? [];
    const nome = dentro.replace(/<[^>]*>/g, "");
    return `${atributos.includes('aria-current="page"') ? "*" : ""}${nome} ${href}`;
  });
}
const desenhar = (elemento: ReactElement) => itens(renderToStaticMarkup(elemento));

describe("menu do painel", () => {
  it.each([
    ["/painel", "Pedidos"],
    ["/painel/dashboard", "Dashboard"],
    ["/painel/cardapio", "Cardápio"],
    ["/painel/cupons", "Cupons"],
    ["/painel/loja", "Loja"],
    ["/painel/perfil", "Perfil"],
  ])("em %s, só %s está marcado, e todos têm nome", (caminho, atual) => {
    tela.caminho = caminho;
    expect(desenhar(createElement(MenuPainel))).toEqual(
      [
        "Pedidos /painel",
        "Dashboard /painel/dashboard",
        "Cardápio /painel/cardapio",
        "Cupons /painel/cupons",
        "Loja /painel/loja",
        "Perfil /painel/perfil",
      ].map((item) => (item.startsWith(`${atual} `) ? `*${item}` : item)),
    );
  });

  it("o nome aparece como dica só nos itens que mostram apenas o ícone", () => {
    tela.caminho = "/painel";
    const html = renderToStaticMarkup(createElement(MenuPainel));
    expect([...html.matchAll(/title="([^"]*)"/g)].map(([, dica]) => dica)).toEqual([
      "Dashboard",
      "Cardápio",
      "Cupons",
      "Loja",
      "Perfil",
    ]);
  });
});

describe("menu do cliente", () => {
  const com = (atual: string) =>
    [
      "Cardápio /loja/x-tudo",
      "Cupons /loja/x-tudo/cupons",
      "Meus pedidos /loja/x-tudo/pedidos",
      "Perfil /loja/x-tudo/perfil",
    ].map((item) => (item.startsWith(`${atual} /`) ? `*${item}` : item));
  const NO_CARDAPIO = com("Cardápio");
  const NOS_PEDIDOS = com("Meus pedidos");

  it.each([
    ["/loja/x-tudo", NO_CARDAPIO],
    ["/loja/x-tudo/cupons", com("Cupons")],
    ["/loja/x-tudo/pedidos", NOS_PEDIDOS],
    ["/loja/x-tudo/perfil", com("Perfil")],
    ["/pedido/50000000-0000-4000-8000-000000000007", NOS_PEDIDOS],
  ])("item atual em %s", (caminho, esperado) => {
    tela.caminho = caminho;
    expect(desenhar(createElement(MenuCliente, { slug: "x-tudo" }))).toEqual(esperado);
  });

  const layout = async () => {
    tela.caminho = "/loja/x-tudo";
    const props = { children: "PAGINA", params: Promise.resolve({ slug: "x-tudo" }) };
    return renderToStaticMarkup(await LayoutLojaCliente(props));
  };

  it("loja que existe tem o menu", async () => {
    const html = await layout();
    expect(itens(html)).toEqual(NO_CARDAPIO);
    expect(html).toContain("PAGINA");
  });

  it("loja que não existe fica sem o menu", async () => {
    buscarLoja.mockResolvedValue(null);
    expect(await layout()).toBe("PAGINA");
  });

  it("sem configuração, sem o menu e sem chegar ao banco", async () => {
    temChaveSecreta.mockReturnValue(false);
    expect(await layout()).toBe("PAGINA");
    expect(buscarLoja).not.toHaveBeenCalled();
  });

  const paginaPedido = () =>
    PaginaPedido({
      params: Promise.resolve({ codigo: "abc" }),
      searchParams: Promise.resolve({}),
    });

  it("a tela do pedido tem o menu, com Meus pedidos marcado", async () => {
    tela.caminho = "/pedido/abc";
    expect(desenhar(await paginaPedido())).toEqual(NOS_PEDIDOS);
  });

  it("pedido que não existe e falta de configuração: sem o menu", async () => {
    buscarPedido.mockResolvedValue(null);
    await expect(paginaPedido()).rejects.toThrow("404");
    temChaveSecreta.mockReturnValue(false);
    expect(desenhar(await paginaPedido())).toEqual([]);
  });
});
