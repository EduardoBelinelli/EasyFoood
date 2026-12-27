import {
  Children,
  createElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BotaoCarrinho } from "@/app/loja/[slug]/botao-carrinho";
import { Carrinho } from "@/app/loja/[slug]/carrinho";
import { Finalizar } from "@/app/loja/[slug]/finalizar";
import { LojaCliente } from "@/app/loja/[slug]/loja-cliente";
import type { CardapioCliente } from "@/lib/dados-cliente";

// Sem navegador nos testes: a tela é chamada como função, com um estado de mentira.
const { memoria, carrinho } = vi.hoisted(() => ({
  memoria: { vagas: [] as unknown[], vez: 0 },
  carrinho: { linhas: [], itens: [{}], quantidade: 3, subtotal: 4500, mudar: () => {} },
}));
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  useState(inicial: unknown) {
    const { vagas } = memoria;
    const vez = memoria.vez++;
    const resolver = (valor: unknown) =>
      typeof valor === "function" ? valor(vagas[vez]) : valor;
    if (!(vez in vagas)) vagas[vez] = resolver(inicial);
    return [vagas[vez], (novo: unknown) => void (vagas[vez] = resolver(novo))];
  },
  useRef: (inicial: unknown) => ({ current: inicial }),
  useEffect: () => {},
  useMemo: (fazer: () => unknown) => fazer(),
  useTransition: () => [false, () => {}],
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({}), unstable_rethrow: () => {} }));
vi.mock("@/app/loja/[slug]/usar-carrinho", () => ({ useCarrinho: () => carrinho }));
vi.mock("@/app/loja/[slug]/usar-tela-larga", () => ({ useTelaLarga: () => false }));

type Elemento = ReactElement<Record<string, unknown> & { children?: ReactNode }>;
function todos(no: ReactNode): Elemento[] {
  return Children.toArray(no).flatMap((filho) =>
    isValidElement<Elemento["props"]>(filho)
      ? [filho, ...todos(filho.props.children)]
      : [],
  );
}

function abrirLoja(mudanca: Partial<CardapioCliente> = {}) {
  memoria.vagas = [];
  const cardapio = {
    ...{ nome: "X-Tudo", slug: "x-tudo", cor: "laranja", aberta: true },
    ...{ endereco: "Av. Central, 1", aceitaEntrega: true, pedidoMinimoCentavos: 0 },
    ...{ bairros: [], categorias: [{ id: "c", nome: "Lanches", produtos: [] }] },
    ...mudanca,
  } as unknown as CardapioCliente;
  const achar = (tipo: unknown) => {
    memoria.vez = 0;
    // O último: a janela vem depois do carrinho ao lado dos produtos.
    return todos(LojaCliente({ cardapio })).filter((e) => e.type === tipo).at(-1);
  };
  const tocar = (tipo: unknown, funcao: string, ...valores: unknown[]) =>
    (achar(tipo)!.props[funcao] as (...valores: unknown[]) => void)(...valores);
  return {
    achar,
    tocar,
    finalizar() {
      const elemento = achar(Finalizar)!;
      const guardadas = memoria.vagas;
      Object.assign(memoria, { vagas: [], vez: 0 });
      const html = renderToStaticMarkup(elemento);
      memoria.vagas = guardadas;
      return html;
    },
  };
}
/** As formas de receber, na ordem, com * na escolhida. */
const formas = (html: string) =>
  [...html.matchAll(/<input type="radio"([^>]*)>.*?<span[^>]*>([^<]*)/g)].map(
    ([, atributos, texto]) => texto + (atributos.includes("checked") ? "*" : ""),
  );

beforeEach(() => void Object.assign(carrinho, { quantidade: 3, subtotal: 4500 }));

describe("botão do carrinho", () => {
  const rotulo = (quantidade: number, subtotal: number) => {
    const html = renderToStaticMarkup(
      createElement(BotaoCarrinho, { quantidade, subtotal, aoAbrir: () => {} }),
    );
    return html.match(/aria-label="([^"]*)"/)![1].replaceAll("\u00a0", " ");
  };

  it("diz a quantidade e o valor", () => {
    expect(rotulo(1, 900)).toBe("Ver carrinho, 1 item, R$ 9,00");
    expect(rotulo(3, 4500)).toBe("Ver carrinho, 3 itens, R$ 45,00");
    expect(rotulo(12, 123_456)).toBe("Ver carrinho, 12 itens, R$ 1.234,56");
  });

  it("abre o carrinho", () => {
    const loja = abrirLoja();
    loja.tocar(BotaoCarrinho, "aoAbrir");
    expect(loja.achar(Carrinho)!.props.aoFechar).toBeTruthy(); // o da janela
  });

  it("não aparece com o carrinho vazio nem com a loja fechada", () => {
    expect(abrirLoja().achar(BotaoCarrinho)).toBeTruthy();
    expect(abrirLoja({ aberta: false }).achar(BotaoCarrinho)).toBeUndefined();
    carrinho.quantidade = 0;
    expect(abrirLoja().achar(BotaoCarrinho)).toBeUndefined();
  });
});

describe("como receber", () => {
  const abrirFinalizar = (mudanca?: Partial<CardapioCliente>) => {
    const loja = abrirLoja(mudanca);
    loja.tocar(Carrinho, "aoContinuar");
    return loja;
  };

  it("receber em casa vem primeiro e já escolhido, sem complemento", () => {
    const html = abrirFinalizar().finalizar();
    expect(formas(html)).toEqual(["Receber em casa*", "Retirar no local"]);
    expect(html).toContain("Ponto de referência (opcional)");
    expect(html).not.toMatch(/complemento/i);
  });

  it("loja que não está entregando: só a retirada, já escolhida", () => {
    const html = abrirFinalizar({ aceitaEntrega: false }).finalizar();
    expect(formas(html)).toEqual(["Retirar no local*"]);
    expect(html).not.toContain("Bairro");
  });

  it("a retirada escolhida continua depois de ir ao carrinho e voltar", () => {
    const loja = abrirFinalizar();
    loja.tocar(Finalizar, "aoMudar", { tipo: "retirada" });
    loja.tocar(Finalizar, "aoVoltar");
    expect(loja.achar(Finalizar)).toBeUndefined();
    loja.tocar(Carrinho, "aoContinuar");
    expect(formas(loja.finalizar())).toEqual(["Receber em casa", "Retirar no local*"]);
  });
});
