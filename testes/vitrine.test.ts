import {
  Children,
  createElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { enviarPedido } from "@/app/loja/[slug]/acoes";
import { Carrinho } from "@/app/loja/[slug]/carrinho";
import { CartaoProduto } from "@/app/loja/[slug]/cartao-produto";
import { CompreTambem } from "@/app/loja/[slug]/compre-tambem";
import { DetalhesProduto } from "@/app/loja/[slug]/detalhes-produto";
import { LojaCliente } from "@/app/loja/[slug]/loja-cliente";
import { TopoLoja } from "@/app/loja/[slug]/topo-loja";
import { FotoProduto } from "@/componentes/foto-produto";
import { lerCarrinho, montarCarrinho, type ItemCarrinho } from "@/lib/carrinho";
import { outrosProdutos } from "@/lib/compre-tambem";
import type { CardapioCliente, ProdutoCliente } from "@/lib/dados-cliente";

const uuid = (n: number) => `40000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const X_BURGER = uuid(1);
const BACON = uuid(90);
const FOTO = "http://x.invalid/foto";
const DESENHO = "M7 3v18"; // o começo do desenho de quem não tem foto

const { memoria, carrinho, rpc } = vi.hoisted(() => ({
  memoria: { ligada: false, vagas: [] as unknown[], vez: 0 },
  carrinho: {} as Record<string, unknown>,
  rpc: vi.fn(),
}));
// Sem navegador: a LojaCliente é chamada como função, com um estado de mentira.
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return {
    ...react,
    useState(inicial: unknown) {
      if (!memoria.ligada) return react.useState(inicial);
      const { vagas } = memoria;
      const vez = memoria.vez++;
      if (!(vez in vagas)) vagas[vez] = typeof inicial === "function" ? inicial() : inicial;
      return [vagas[vez], (novo: unknown) => void (vagas[vez] = novo)];
    },
    useRef: (inicial: unknown) =>
      memoria.ligada ? { current: inicial } : react.useRef(inicial),
    useEffect: () => {},
    useMemo: (fazer: () => unknown) => fazer(),
  };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({}), unstable_rethrow: () => {} }));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => new Map() }));
vi.mock("@/lib/supabase/secreta", () => ({ criarClienteSecreto: () => ({ rpc }) }));
vi.mock("@/app/loja/[slug]/usar-carrinho", () => ({ useCarrinho: () => carrinho }));
vi.mock("@/app/loja/[slug]/usar-cupom", () => ({
  useCupom: () => ({ codigo: null, desconto: 0, recusa: null, esquecerRecusa() {} }),
}));
vi.mock("@/app/loja/[slug]/usar-tela-larga", () => ({ useTelaLarga: () => false }));

const produto = (id: string, mudanca: Partial<ProdutoCliente> = {}): ProdutoCliente => ({
  id,
  nome: `Produto ${id}`,
  descricao: "",
  preco_centavos: 1000,
  disponivel: true,
  foto: null,
  grupos: [],
  ...mudanca,
});
const categoria = (nome: string, ...ids: string[]) => ({
  id: nome,
  nome,
  produtos: ids.map((id) => produto(id)),
});
const ids = (produtos: ProdutoCliente[]) => produtos.map(({ id }) => id);
const comBacon = produto(X_BURGER, {
  nome: "X-Burger",
  grupos: [
    {
      ...{ id: uuid(80), nome: "Adicionais", minimo: 0, maximo: 2 },
      opcoes: [
        {
          ...{ id: BACON, nome: "Bacon", descricao: "", preco_centavos: 400 },
          ...{ foto: "http://x.invalid/bacon", disponivel: true },
        },
      ],
    },
  ],
});

function porNoCarrinho(itens: ItemCarrinho[], produtos: ProdutoCliente[]) {
  Object.assign(carrinho, montarCarrinho(itens, produtos), { itens, mudar: vi.fn() });
}
beforeEach(() => porNoCarrinho([], []));

describe("compre também: o que entra", () => {
  it("um de cada outra categoria por vez, na ordem do cardápio, e depois a mesma", () => {
    const cardapio = [
      categoria("Lanches", "l1", "l2", "l3"),
      categoria("Bebidas", "b1", "b2", "b3"),
      categoria("Doces", "d1"),
    ];
    expect(ids(outrosProdutos(cardapio, "l2"))).toEqual(["b1", "d1", "b2", "b3", "l1", "l3"]);
    expect(ids(outrosProdutos(cardapio, "d1"))).toEqual(["l1", "b1", "l2", "b2", "l3", "b3"]);
  });

  it("esgotado não entra nem gasta a vez da categoria", () => {
    const cardapio = [
      categoria("Lanches", "l1", "l2"),
      categoria("Bebidas", "b1", "b2"),
      categoria("Doces", "d1"),
    ];
    cardapio[0].produtos[1].disponivel = false;
    cardapio[1].produtos[0].disponivel = false;
    expect(ids(outrosProdutos(cardapio, "l1"))).toEqual(["b2", "d1"]);
  });

  it("para em 10", () => {
    const muitos = (letra: string) => Array.from({ length: 12 }, (_, i) => letra + i);
    const cardapio = [categoria("A", ...muitos("a")), categoria("B", ...muitos("b"))];
    expect(ids(outrosProdutos(cardapio, "a0"))).toEqual(muitos("b").slice(0, 10));
  });

  it("vazio se não sobra nenhum", () => {
    expect(outrosProdutos([categoria("A", "a")], "a")).toEqual([]);
  });
});

type Elemento = ReactElement<Record<string, unknown> & { children?: ReactNode }>;
const todos = (no: ReactNode): Elemento[] =>
  Children.toArray(no).flatMap((filho) =>
    isValidElement<Elemento["props"]>(filho) ? [filho, ...todos(filho.props.children)] : [],
  );

const cardapioCom = (mudanca: Partial<CardapioCliente> = {}): CardapioCliente => ({
  ...{ nome: "X-Tudo", slug: "x-tudo", telefone: "", endereco: "", logo: null },
  ...{ banner: null, cor: "laranja", aberta: true, aceitaEntrega: false },
  ...{ pedidoMinimoCentavos: 0, bairros: [], categorias: [] },
  ...mudanca,
});

function abrirLoja(categorias: CardapioCliente["categorias"]) {
  memoria.vagas = [];
  const elementos = (tipo: unknown) => {
    Object.assign(memoria, { ligada: true, vez: 0 });
    const tela = LojaCliente({ cardapio: cardapioCom({ categorias }) });
    memoria.ligada = false;
    return todos(tela).filter(({ type }) => type === tipo);
  };
  const detalhes = () => elementos(DetalhesProduto)[0];
  return {
    detalhes,
    html: () => renderToStaticMarkup(detalhes()).replaceAll("\u00a0", " "),
    tocar: (tipo: unknown, funcao: string, ...valores: unknown[]) =>
      (elementos(tipo)[0].props[funcao] as (...valores: unknown[]) => void)(...valores),
  };
}

describe("compre também: na tela", () => {
  const suco = produto("suco", { nome: "Suco", foto: FOTO, preco_centavos: 700 });
  const cardapio = [
    { id: "1", nome: "Lanches", produtos: [comBacon] },
    { id: "2", nome: "Bebidas", produtos: [suco] },
  ];

  it("mostra foto, nome e preço, com A partir de como no cardápio", () => {
    const combo = { ...comBacon, grupos: comBacon.grupos.map((g) => ({ ...g, minimo: 1 })) };
    const html = renderToStaticMarkup(
      createElement(CompreTambem, { produtos: [suco, combo], aoAbrir() {} }),
    ).replaceAll("\u00a0", " ");
    expect(html).toContain("Compre também");
    expect(html).toContain(`src="${FOTO}"`);
    expect(html).toContain(DESENHO);
    expect(html).toContain(">R$ 7,00<");
    expect(html).toContain(">A partir de R$ 14,00<");
  });

  it("vem depois das opções; some sem outro produto", () => {
    const loja = abrirLoja(cardapio);
    loja.tocar(CartaoProduto, "aoAbrir");
    expect(loja.html()).toMatch(/Adicionais.*Bacon.*Compre também.*Suco/);
    const sozinha = abrirLoja(cardapio.slice(0, 1));
    sozinha.tocar(CartaoProduto, "aoAbrir");
    expect(sozinha.html()).toContain("Adicionais");
    expect(sozinha.html()).not.toContain("Compre também");
  });

  it("some ao editar um item do carrinho", () => {
    const item = { produtoId: X_BURGER, quantidade: 3, opcoes: [BACON] };
    porNoCarrinho([item], [comBacon, suco]);
    const loja = abrirLoja(cardapio);
    loja.tocar(Carrinho, "aoEditar", 0);
    expect(loja.html()).toContain(">Salvar<");
    expect(loja.html()).not.toContain("Compre também");
  });

  it("abrir outro item começa do zero e não põe nada no carrinho", () => {
    const loja = abrirLoja(cardapio);
    loja.tocar(CartaoProduto, "aoAbrir");
    const antes = loja.detalhes();
    loja.tocar(DetalhesProduto, "aoAbrir", suco);
    const depois = loja.detalhes();
    // Chave diferente: o React descarta a quantidade, as escolhas e a rolagem de antes.
    expect(antes.key).toContain(X_BURGER);
    expect(depois.key).toContain("suco");
    expect(depois.props).toMatchObject({ produto: suco, item: undefined });
    expect(loja.html()).toMatch(/aria-live="polite"[^>]*>1</);
    expect(carrinho.mudar).not.toHaveBeenCalled();
  });
});

describe("foto inteira", () => {
  it.each([
    ["cartão", createElement(CartaoProduto, { produto: produto("a", { foto: FOTO }), aoAbrir() {} })],
    ["painel e opções", createElement(FotoProduto, { src: FOTO, lado: 64 })],
    [
      "detalhes",
      createElement(DetalhesProduto, {
        ...{ produto: produto("a", { foto: FOTO }), impedimento: null, outros: [] },
        ...{ aoAbrir() {}, aoSalvar() {}, aoFechar() {} },
      }),
    ],
  ])("%s: cabe no espaço, com branco em volta", (_nome, elemento) => {
    const foto = renderToStaticMarkup(elemento).match(/<img[^>]*>/)![0];
    expect(foto).toContain("object-contain");
    expect(foto).toContain("bg-white");
    expect(foto).not.toContain("object-cover");
  });
});

describe("carrinho", () => {
  const desenhar = (mudanca: Partial<ProdutoCliente>) => {
    const atual = { ...comBacon, ...mudanca };
    const item = { produtoId: X_BURGER, quantidade: 1, opcoes: [BACON] };
    porNoCarrinho([item], [atual]);
    return renderToStaticMarkup(
      createElement(Carrinho, {
        ...{ carrinho: carrinho as never, aoEditar() {}, aoContinuar() {} },
        cupom: { codigo: null, desconto: 0, recusa: null } as never,
      }),
    );
  };

  it("com foto, mostra a do produto; adicionais só em texto", () => {
    const html = desenhar({ foto: FOTO });
    expect(html.match(/<img[^>]*src="([^"]*)"/g)).toHaveLength(1);
    expect(html).toMatch(/<img[^>]*src="http:\/\/x\.invalid\/foto"[^>]*>.*X-Burger.*Adicionais: Bacon/);
    expect(html).not.toContain("http://x.invalid/bacon");
  });

  it("sem foto, mostra o desenho do cardápio", () => {
    const html = desenhar({});
    expect(html).not.toContain("<img");
    expect(html).toContain(DESENHO);
  });

  it("sem campo de observação no carrinho nem nos detalhes", () => {
    const loja = abrirLoja([{ id: "1", nome: "Lanches", produtos: [comBacon] }]);
    loja.tocar(CartaoProduto, "aoAbrir");
    for (const html of [desenhar({}), loja.html()]) {
      expect(html).not.toMatch(/observa/i);
      expect(html).not.toContain('maxLength="');
    }
  });
});

describe("carrinho guardado com observação", () => {
  const antigo = (quantidade: number, observacao: string, opcoes: string[] = []) => ({
    ...{ produtoId: X_BURGER, quantidade, observacao, opcoes },
  });
  const ler = (...itens: object[]) =>
    lerCarrinho(JSON.stringify(itens)).map((item) => {
      expect(Object.keys(item).sort()).toEqual(["opcoes", "produtoId", "quantidade"]);
      return [item.quantidade, item.opcoes.length];
    });

  it("descarta a observação, de qualquer tamanho", () => {
    expect(ler(antigo(2, "sem cebola"))).toEqual([[2, 0]]);
    expect(ler(antigo(2, "a".repeat(999)))).toEqual([[2, 0]]);
  });

  it("junta o que só mudava nela, na ordem, e separa o resto", () => {
    const linhas = [antigo(2, "sem cebola"), antigo(1, "", [BACON]), antigo(3, "")];
    expect(ler(...linhas, antigo(1, "bem passado", [BACON]))).toEqual([
      [5, 0],
      [2, 1],
    ]);
  });

  it("a soma para no máximo de sempre", () => {
    expect(ler(antigo(30, "sem sal"), antigo(30, ""))).toEqual([[50, 0]]);
  });

  it("linhas repetidas que não mudavam nela continuam separadas, sem perder quantidade", () => {
    expect(ler(antigo(30, ""), antigo(30, ""))).toEqual([[30, 0], [30, 0]]);
  });

  it("a observação não chega ao banco nem se vier de uma tela antiga", async () => {
    rpc.mockResolvedValue({ data: { codigo: uuid(5) }, error: null });
    const digitado = {
      ...{ nome: "Ana", telefone: "(11) 91234-5678", tipo: "retirada" as const },
      ...{ bairroId: "", rua: "", numero: "", referencia: "", observacao: "Troco para 50" },
    };
    const itens = [antigo(1, "segredo")];
    expect((await enviarPedido("x-tudo", uuid(6), digitado, itens, 1000)).ok).toBe(true);
    const enviado = rpc.mock.lastCall?.[1];
    expect(enviado.p_itens).toEqual([{ produto_id: X_BURGER, quantidade: 1, opcoes: [] }]);
    // A do pedido continua.
    expect(enviado.p_observacao).toBe("Troco para 50");
  });
});

describe("topo da loja", () => {
  const topo = (mudanca: Partial<CardapioCliente>) =>
    renderToStaticMarkup(createElement(TopoLoja, { cardapio: cardapioCom(mudanca) }));
  const ENDERECO = "Rua A, 10";

  it("banner, logo, nome, endereço e só depois Aberta", () => {
    const html = topo({
      ...{ banner: "http://x.invalid/banner", logo: "http://x.invalid/logo" },
      ...{ endereco: ENDERECO, aceitaEntrega: true },
    });
    const ordem = [
      "/banner",
      "/logo",
      "X-Tudo</h1>",
      ENDERECO,
      ">Aberta<",
      "Mais informações",
    ].map((texto) => html.indexOf(texto));
    expect(ordem).not.toContain(-1);
    expect(ordem).toEqual(ordem.toSorted((a, b) => a - b));
  });

  it.each([
    ["sem banner", { logo: "http://x.invalid/logo", endereco: ENDERECO }, 1, true],
    ["sem logo", { banner: "http://x.invalid/banner", endereco: ENDERECO }, 1, true],
    ["sem endereço", { banner: "b", logo: "l" }, 2, false],
    ["sem nada", {}, 0, false],
  ])("%s", (_nome, mudanca, imagens, comEndereco) => {
    const html = topo(mudanca);
    expect(html.match(/<img/g) ?? []).toHaveLength(imagens);
    expect(html.includes(ENDERECO)).toBe(comEndereco);
    expect(/>X<\/div>/.test(html)).toBe(!("logo" in mudanca));
    expect(html).toContain("X-Tudo</h1>");
  });
});

it("categorias em maiúsculas só no visual: o texto fica como foi digitado", () => {
  const html = renderToStaticMarkup(
    createElement(LojaCliente, {
      cardapio: cardapioCom({ categorias: [categoria("Lanches da casa", "a")] }),
    }),
  );
  for (const nome of ["Todos", "Lanches da casa"]) {
    expect(html).toMatch(new RegExp(`<span class="[^"]*\\buppercase\\b[^"]*">${nome}<`));
  }
  expect(html).toMatch(/<h2 class="[^"]*\buppercase\b[^"]*">Lanches da casa</);
});
