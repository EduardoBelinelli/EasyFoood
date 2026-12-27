import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { recadoParaAbrir, apagarRecado } from "@/app/loja/[slug]/carrinho-repetido";
import { CuponsDaLoja } from "@/app/loja/[slug]/cupons/cupons-da-loja";
import LayoutCupons from "@/app/loja/[slug]/cupons/layout";
import PaginaCupons from "@/app/loja/[slug]/cupons/page";
import { regrasDoCupom, type CupomDoCliente } from "@/lib/cupons";
import { guardar, ler } from "@/lib/guardado";

const LOJA = "10000000-0000-4000-8000-000000000001";
const CONTA = "40000000-0000-4000-8000-000000000004";
const PRODUTO = "50000000-0000-4000-8000-000000000005";

const { rpc, buscarConta, buscarLoja, push } = vi.hoisted(() => ({
  rpc: vi.fn(),
  buscarConta: vi.fn(),
  buscarLoja: vi.fn(),
  push: vi.fn(),
}));
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  useTransition: () => [false, (fazer: () => unknown) => void fazer()],
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh() {} }),
  unstable_rethrow: () => {},
  notFound: () => {
    throw new Error("404");
  },
}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("@/lib/conta-cliente", () => ({ buscarConta, buscarLoja }));
vi.mock("@/lib/supabase/secreta", () => ({
  temChaveSecreta: () => true,
  criarClienteSecreto: () => ({ rpc }),
}));

const cupom = (codigo: string, mudanca: Partial<CupomDoCliente> = {}): CupomDoCliente => ({
  ...{ codigo, tipo: "porcentagem", desconto: 10, pedido_minimo_centavos: 0 },
  ...{ valido_ate: null, uma_vez_por_cliente: false, publico: "todos", ja_usado: false },
  ...mudanca,
});
const TODOS = [
  cupom("PRATODOS"),
  cupom("COMCONTA", { publico: "com_conta" }),
  cupom("SEMCONTA", { publico: "sem_conta" }),
];
const params = Promise.resolve({ slug: "x-tudo" });
const abrir = async () =>
  renderToStaticMarkup(await PaginaCupons({ params, searchParams: Promise.resolve({}) }))
    .replace(/<[^>]*>/g, "|")
    .replace(/\|+/g, "|")
    .replace(/\u00a0/g, " ");

beforeEach(() => {
  rpc.mockReset().mockResolvedValue({ data: TODOS, error: null });
  buscarConta.mockReset().mockResolvedValue(null);
  buscarLoja.mockReset().mockResolvedValue({ id: LOJA, nome: "X-Tudo", cor: "azul" });
  push.mockReset();
});

describe("página Cupons do cliente", () => {
  it("quem não entrou vê os três; o de quem tem conta leva a Perfil", async () => {
    const tela = await abrir();
    expect(rpc).toHaveBeenCalledExactlyOnceWith("cupons_do_cliente", {
      ...{ p_slug: "x-tudo", p_cliente_id: null },
    });
    expect(tela).toContain("|10% de desconto|Código: |PRATODOS|Usar cupom|");
    expect(tela).toContain("|COMCONTA|Só para quem tem conta|Entrar ou criar conta|");
    expect(tela).toContain("|SEMCONTA|Usar cupom|");
    expect(tela).toContain("|O desconto não vale para a taxa de entrega.|");
  });

  it("quem entrou não recebe o de quem não tem conta", async () => {
    buscarConta.mockResolvedValue({ id: CONTA });
    const tela = await abrir();
    expect(rpc.mock.lastCall![1].p_cliente_id).toBe(CONTA);
    expect(tela).not.toContain("SEMCONTA");
    expect(tela).not.toContain("Só para quem tem conta");
    expect(tela.match(/Usar cupom/g)).toHaveLength(2);
  });

  it("já usado aparece com o aviso e sem o botão", async () => {
    const usado = { uma_vez_por_cliente: true, ja_usado: true };
    rpc.mockResolvedValue({ data: [cupom("UMAVEZ", usado)], error: null });
    const tela = await abrir();
    expect(tela).toContain("|UMAVEZ|Uma vez por cliente|Você já usou este cupom.|");
    expect(tela).not.toContain("Usar cupom");
  });

  it("nada além dos campos combinados vai para o navegador", async () => {
    const aMais = { id: LOJA, loja_id: LOJA, limite_usos: 50, usos: 12, ativo: true };
    rpc.mockResolvedValue({ data: [{ ...cupom("A"), ...aMais }], error: null });
    const pagina = await PaginaCupons({ params, searchParams: Promise.resolve({}) });
    const [tela] = Children.toArray(
      (pagina as ReactElement<{ children: ReactNode }>).props.children,
    ) as ReactElement<{ cupons: object[] }>[];
    expect(tela.props).toEqual({
      ...{ slug: "x-tudo", loja: { nome: "X-Tudo", cor: "azul" }, entrou: false },
      cupons: [cupom("A")],
    });
  });

  it("sem cupons, avisa; falha do banco não vira lista vazia", async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    const tela = await abrir();
    expect(tela).toContain("Nenhum cupom disponível no momento.");
    expect(tela).not.toContain("taxa de entrega");
    vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockResolvedValue({ data: null, error: { message: "x" } });
    await expect(abrir()).rejects.toThrow("Falha ao ler os cupons");
  });

  it("loja que não existe responde 404, já no layout", async () => {
    buscarLoja.mockResolvedValue(null);
    await expect(abrir()).rejects.toThrow("404");
    await expect(LayoutCupons({ children: null, params })).rejects.toThrow("404");
  });
});

it.each<[string, Partial<CupomDoCliente>, string[]]>([
  ["sem regra", {}, []],
  [
    "com todas",
    { valido_ate: "2026-12-31", pedido_minimo_centavos: 3000, uma_vez_por_cliente: true },
    [
      "Válido até 31/12/2026",
      "Pedidos a partir de R$ 30,00 em produtos",
      "Uma vez por cliente",
    ],
  ],
  ["em reais", { tipo: "valor", desconto: 500 }, ["Pedidos acima de R$ 5,00 em produtos"]],
  [
    "em reais, mínimo igual ao desconto",
    { tipo: "valor", desconto: 500, pedido_minimo_centavos: 500 },
    ["Pedidos acima de R$ 5,00 em produtos"],
  ],
  [
    "em reais, mínimo maior",
    { tipo: "valor", desconto: 500, pedido_minimo_centavos: 501 },
    ["Pedidos a partir de R$ 5,01 em produtos"],
  ],
])("regras do cupom: %s", (_nome, mudanca, regras) => {
  const lidas = regrasDoCupom(cupom("A", mudanca)).map((r) => r.replace(/\u00a0/g, " "));
  expect(lidas).toEqual(regras);
});

describe("Usar cupom", () => {
  type Elemento = ReactElement<{ children?: ReactNode; onClick?: () => void }>;
  const todos = (no: ReactNode): Elemento[] =>
    Children.toArray(no).flatMap((filho) =>
      isValidElement<Elemento["props"]>(filho)
        ? [filho, ...todos(filho.props.children)]
        : [],
    );
  const usar = () => {
    const loja = { nome: "X-Tudo", cor: "azul" as const };
    const tela = CuponsDaLoja({ slug: "x-tudo", loja, entrou: false, cupons: TODOS });
    todos(tela).find(({ type }) => type === "button")!.props.onClick!();
  };

  it.each([
    ["vazio, o carrinho não abre", [], undefined],
    ["com itens, o carrinho abre", [{ produtoId: PRODUTO, quantidade: 1, opcoes: [] }], []],
  ])("%s", (_nome, itens, recado) => {
    apagarRecado("x-tudo");
    guardar("carrinho:x-tudo", itens);
    usar();
    expect(ler("cupom:x-tudo", "aba")).toBe('"PRATODOS"');
    expect(recadoParaAbrir("x-tudo")).toEqual(recado);
    expect(push).toHaveBeenCalledExactlyOnceWith("/loja/x-tudo");
  });
});
