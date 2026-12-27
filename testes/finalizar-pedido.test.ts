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
import { Finalizar, type ContaNoPedido } from "@/app/loja/[slug]/finalizar";
import { LojaCliente } from "@/app/loja/[slug]/loja-cliente";
import type { CardapioCliente } from "@/lib/dados-cliente";
import { MAXIMO_ENDERECOS } from "@/lib/pedido";

// Sem navegador nos testes: a tela é chamada como função, com um estado de mentira.
const { memoria, carrinho, enviarPedido } = vi.hoisted(() => ({
  enviarPedido: vi.fn(async (...dados: unknown[]) => ({ ok: false, dados })),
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
  useTransition: () => [false, (fazer: () => unknown) => void fazer()],
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({}), unstable_rethrow: () => {} }));
vi.mock("@/app/loja/[slug]/acoes", () => ({ enviarPedido }));
vi.mock("@/app/loja/[slug]/usar-carrinho", () => ({ useCarrinho: () => carrinho }));
vi.mock("@/app/loja/[slug]/usar-cupom", () => ({
  useCupom: () => ({ codigo: null, desconto: 0, recusa: null, esquecerRecusa() {} }),
}));
vi.mock("@/app/loja/[slug]/usar-tela-larga", () => ({ useTelaLarga: () => false }));

type Elemento = ReactElement<Record<string, unknown> & { children?: ReactNode }>;
function todos(no: ReactNode): Elemento[] {
  return Children.toArray(no).flatMap((filho) =>
    isValidElement<Elemento["props"]>(filho)
      ? [filho, ...todos(filho.props.children)]
      : [],
  );
}

function abrirLoja(mudanca: Partial<CardapioCliente> = {}, conta?: ContaNoPedido) {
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
    return todos(LojaCliente({ cardapio, conta })).filter((e) => e.type === tipo).at(-1);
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
    /** Toca em "Ir para o pagamento" e devolve o que foi para o servidor. */
    enviar() {
      const elemento = achar(Finalizar)!;
      const guardadas = memoria.vagas;
      Object.assign(memoria, { vagas: [], vez: 0 });
      enviarPedido.mockClear();
      const tela = Finalizar(elemento.props as Parameters<typeof Finalizar>[0]);
      const formulario = todos(tela).find(({ type }) => type === "form")!;
      (formulario.props.onSubmit as (e: object) => void)({ preventDefault() {} });
      memoria.vagas = guardadas;
      const [, , pedido, , total, uso] = enviarPedido.mock.lastCall ?? [];
      return { pedido, total, uso };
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

describe("nome e endereços de quem tem conta", () => {
  const id = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const bairros = [
    { id: id(1), nome: "Centro", taxaCentavos: 500 },
    { id: id(2), nome: "Jardim", taxaCentavos: 800 },
  ];
  const favorito = (n: number, bairro = 1) => ({
    ...{ id: id(n + 100), bairroId: id(bairro), bairro: ["", "Centro", "Jardim", "Praia"][bairro] },
    ...{ rua: `Rua ${n}`, numero: `${n}0`, referencia: n === 1 ? "portão azul" : "" },
  });
  const conta = (...enderecos: ContaNoPedido["enderecos"]): ContaNoPedido => ({
    ...{ nome: "Ana", telefone: "11912345678", enderecos },
  });
  const abrir = (de?: ContaNoPedido, mudanca: Partial<CardapioCliente> = {}) => {
    const loja = abrirLoja({ bairros, ...mudanca }, de);
    loja.tocar(Carrinho, "aoContinuar");
    return loja;
  };
  /** Os endereços na ordem, com * no escolhido e ! no desativado. */
  const lista = (html: string) =>
    [...html.matchAll(/<input type="radio"([^>]*name="endereco"[^>]*)>(.*?)<\/label>/g)].map(
      ([, atributos, texto]) =>
        texto.replace(/<[^>]*>/g, "|").split("|").filter(Boolean)[0] +
        (/ checked/.test(atributos) ? "*" : "") +
        (/ disabled/.test(atributos) ? "!" : ""),
    );
  const temCampos = (html: string) => html.includes(">Rua</label>");
  const CAIXA = "Favoritar este endereço";
  const LIMITE =
    "Você já tem 5 endereços favoritos. Remova um em Perfil para salvar outro.";

  it("o nome da conta vem preenchido, e o digitado não é apagado", () => {
    const loja = abrir(conta());
    expect(loja.finalizar()).toContain('value="Ana"');
    loja.tocar(Finalizar, "aoMudar", { nome: "Bia" });
    loja.tocar(Finalizar, "aoVoltar");
    loja.tocar(Carrinho, "aoContinuar");
    expect(loja.finalizar()).toContain('value="Bia"');
    expect(abrir({ ...conta(), nome: null }).finalizar()).not.toContain('value="Ana"');
  });

  it("sem conta: sem lista e sem a caixa", () => {
    const html = abrir().finalizar();
    expect(html).not.toContain("Seus endereços");
    expect(html).not.toContain(CAIXA);
    expect(temCampos(html)).toBe(true);
  });

  it("com conta e sem favoritos: os campos e a caixa, que some na retirada", () => {
    const loja = abrir(conta());
    const html = loja.finalizar();
    expect(html).not.toContain("Seus endereços");
    expect(temCampos(html)).toBe(true);
    expect(html).toContain(CAIXA);
    loja.tocar(Finalizar, "aoMudar", { tipo: "retirada" });
    expect(loja.finalizar()).not.toContain(CAIXA);
  });

  it("marcar a caixa manda o endereço digitado para favoritar", () => {
    const loja = abrir(conta());
    const digitado = { bairroId: id(1), rua: "Rua Nova", numero: "7" };
    loja.tocar(Finalizar, "aoMudar", digitado);
    expect(loja.enviar().uso).toBeUndefined();
    loja.tocar(Finalizar, "aoMudar", { favoritar: true });
    const { pedido, total, uso } = loja.enviar();
    expect(uso).toBe("favoritar");
    expect(total).toBe(5000);
    expect(pedido).toEqual({
      ...{ nome: "Ana", telefone: "(11) 91234-5678", tipo: "entrega" },
      ...digitado,
      ...{ referencia: "", observacao: "" },
    });
  });

  it("o último usado já vem escolhido, com a taxa no total e sem os campos", () => {
    const loja = abrir(conta(favorito(1, 2), favorito(2)));
    const html = loja.finalizar();
    expect(lista(html)).toEqual(["Rua 1, 10 - Jardim*", "Rua 2, 20 - Centro", "Outro endereço"]);
    expect(html).toContain("Ponto de referência: portão azul");
    expect(html).toContain("53,00"); // 45,00 e a taxa de 8,00
    expect(temCampos(html)).toBe(false);
    expect(html).not.toContain(CAIXA);
    expect(loja.enviar()).toEqual({
      pedido: {
        ...{ nome: "Ana", telefone: "(11) 91234-5678", tipo: "entrega", observacao: "" },
        ...{ bairroId: id(2), rua: "Rua 1", numero: "10", referencia: "portão azul" },
      },
      total: 5300,
      uso: "ja-favorito",
    });
  });

  it("a escolha sobrevive a uma ida ao carrinho; Outro endereço vem vazio", () => {
    const loja = abrir(conta(favorito(1), favorito(2)));
    loja.tocar(Finalizar, "aoMudar", { favorito: id(102) });
    loja.tocar(Finalizar, "aoVoltar");
    loja.tocar(Carrinho, "aoContinuar");
    expect(lista(loja.finalizar())[1]).toBe("Rua 2, 20 - Centro*");
    loja.tocar(Finalizar, "aoMudar", { favorito: "outro" });
    const html = loja.finalizar();
    expect(lista(html).at(-1)).toBe("Outro endereço*");
    expect(temCampos(html)).toBe(true);
    expect(html).not.toContain('value="Rua');
    expect(html).toContain(CAIXA);
  });

  it("bairro pausado: desativado, e a escolha passa para o próximo que serve", () => {
    const loja = abrir(conta(favorito(1, 3), favorito(2)));
    const html = loja.finalizar();
    expect(lista(html)).toEqual(["Rua 1, 10 - Praia!", "Rua 2, 20 - Centro*", "Outro endereço"]);
    expect(html.match(/A loja não está entregando neste bairro\./g)).toHaveLength(1);
    // Pausado depois de escolhido.
    loja.tocar(Finalizar, "aoMudar", { favorito: id(101) });
    expect(lista(loja.finalizar())[1]).toBe("Rua 2, 20 - Centro*");
  });

  it("se nenhum serve, fica em Outro endereço, com os campos", () => {
    const html = abrir(conta(favorito(1, 3))).finalizar();
    expect(lista(html)).toEqual(["Rua 1, 10 - Praia!", "Outro endereço*"]);
    expect(temCampos(html)).toBe(true);
  });

  it("com 5, a caixa dá lugar ao aviso", () => {
    expect(MAXIMO_ENDERECOS).toBe(5);
    const cinco = [1, 2, 3, 4, 5].map((n) => favorito(n));
    const loja = abrir(conta(...cinco));
    loja.tocar(Finalizar, "aoMudar", { favorito: "outro" });
    const html = loja.finalizar();
    expect(html).toContain(LIMITE);
    expect(html).not.toContain(CAIXA);
    const quatro = abrir(conta(...cinco.slice(1)));
    quatro.tocar(Finalizar, "aoMudar", { favorito: "outro" });
    expect(quatro.finalizar()).toContain(CAIXA);
  });
});
