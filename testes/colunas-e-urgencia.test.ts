import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CartaoPedido } from "@/app/painel/pedidos/cartao-pedido";
import { DetalhesPedido } from "@/app/painel/pedidos/detalhes-pedido";
import { PainelPedidos } from "@/app/painel/pedidos/painel-pedidos";
import { colunaDoPedido, COLUNAS, type Etapa } from "@/lib/etapas";
import { buscarPedidos } from "@/lib/busca-pedidos";
import type { ListaPedidos, PedidoPainel } from "@/lib/pedidos-painel";
import { pedidosUrgentes } from "@/lib/urgencia";

// Sem navegador nos testes: a tela é chamada como função, com um estado de mentira que
// dura de um desenho para o outro, e o "toque" chama o onClick do botão.
type Memoria = { vagas: unknown[]; vez: number };
const { react, gravacoes, aoVivo, tocarAviso } = vi.hoisted(() => ({
  tocarAviso: vi.fn(),
  react: { memoria: { vagas: [], vez: 0 } as { vagas: unknown[]; vez: number } },
  gravacoes: [] as { pedido: string; para: string; responder: (r: object) => void }[],
  aoVivo: { receber: (() => {}) as (lista: unknown, chegouNovo: boolean) => void },
}));
vi.mock("react", async (original) => {
  function vaga<T>(inicial: () => T): [T, (novo: T) => void] {
    const { memoria } = react;
    const posicao = memoria.vez++;
    if (!(posicao in memoria.vagas)) memoria.vagas[posicao] = inicial();
    return [
      memoria.vagas[posicao] as T,
      (novo) => void (memoria.vagas[posicao] = novo),
    ];
  }
  const resolver = (valor: unknown, antes?: unknown) =>
    typeof valor === "function" ? valor(antes) : valor;
  return {
    ...(await original<typeof import("react")>()),
    useState(inicial: unknown) {
      const { vagas, vez } = react.memoria;
      const [valor, mudar] = vaga(() => resolver(inicial));
      return [valor, (novo: unknown) => mudar(resolver(novo, vagas[vez]))];
    },
    useRef: (inicial: unknown) => vaga(() => ({ current: inicial }))[0],
    // Só na primeira vez: é o que importa para o relógio da tela.
    useEffect: (efeito: () => void) => void vaga(() => (efeito(), true)),
    useTransition: () => [false, (fazer: () => void) => fazer()],
    useSyncExternalStore: (_ouvir: unknown, ler: () => unknown) => ler(),
  };
});
vi.mock("@/lib/som", () => ({
  somLigado: () => true,
  ouvirSom: vi.fn(),
  tocarAviso,
}));
vi.mock("@/lib/supabase/navegador", () => ({ criarClienteNavegador: vi.fn() }));
vi.mock("@/lib/pedidos-ao-vivo", () => ({
  acompanharPedidos: (opcoes: { aoReceber: typeof aoVivo.receber }) => {
    aoVivo.receber = opcoes.aoReceber;
    return { atualizar: vi.fn(), encerrar: vi.fn() };
  },
}));
vi.mock("@/app/painel/pedidos/acoes", () => ({
  mudarEtapa: (pedido: string, _de: string, para: string) =>
    new Promise((responder) => gravacoes.push({ pedido, para, responder })),
}));

const MINUTO = 60_000;
const AGORA = Date.parse("2026-12-27T15:00:00Z");
/** "parado" em milissegundos. O id e o número são a posição na lista. */
type Dados = Partial<PedidoPainel> & { parado?: number };
const lista = (...dados: Dados[]): ListaPedidos => ({
  agora: AGORA,
  pedidos: dados.map(({ parado = 0, ...resto }, posicao) => ({
    ...{ id: `p${posicao + 1}`, numero: posicao + 1, status: "novo", tipo: "entrega" },
    ...{ cliente_nome: "Ana", cliente_telefone: "11912345678" },
    ...{ endereco_entrega: "Rua A, 1", entrega_bairro: null, entrega_referencia: null },
    ...{ entregador_id: null, entregador_nome: null, observacao: "" },
    ...{ subtotal_centavos: 0, taxa_entrega_centavos: 0, total_centavos: 0 },
    ...{ pago_em: new Date(AGORA).toISOString(), pedido_itens: [] },
    atualizado_em: new Date(AGORA - parado).toISOString(),
    ...resto,
  })) as PedidoPainel[],
});

type Elemento = ReactElement<Record<string, unknown> & { children?: ReactNode }>;
function todos(no: ReactNode): Elemento[] {
  return Children.toArray(no).flatMap((filho) =>
    isValidElement<Elemento["props"]>(filho)
      ? [filho, ...todos(filho.props.children)]
      : [],
  );
}
const texto = (no: ReactNode): string =>
  Children.toArray(no)
    .map((filho) =>
      isValidElement<Elemento["props"]>(filho) ? texto(filho.props.children) : filho,
    )
    .join("");
/** Chama o componente com a memória dele. */
function desenhar<P>(memoria: Memoria, componente: (props: P) => ReactNode, props: P) {
  react.memoria = Object.assign(memoria, { vez: 0 });
  return componente(props);
}
function emHtml(no: ReactNode): string {
  react.memoria = { vagas: [], vez: 0 };
  return renderToStaticMarkup(no);
}
const numeros = (html: string) =>
  [...html.matchAll(/PEDIDO Nº (\d+)/g)].map(([, numero]) => Number(numero));

let lojas = 0;
function abrirTela(inicial: ListaPedidos, lojaId = `l${++lojas}`) {
  const memoria: Memoria = { vagas: [], vez: 0 };
  const memoriaDaJanela: Memoria = { vagas: [], vez: 0 };
  // Cada teste abre outra loja, para não lembrar da lista do anterior.
  const props = { lojaId, nomeLoja: "X-Tudo", inicial };
  const tela = () => desenhar(memoria, PainelPedidos, props) as Elemento;
  const achar = (teste: (e: Elemento) => boolean) => todos(tela()).find(teste);
  const cartao = (id: string) =>
    achar((e) => (e.props.pedido as PedidoPainel)?.id === id && "aoAbrir" in e.props)!;
  const abas = () => todos(tela()).filter((e) => "aoTocar" in e.props);
  const janela = () => {
    const aberta = achar((e) => e.type === DetalhesPedido);
    if (!aberta) return null;
    const conteudo = desenhar(memoriaDaJanela, DetalhesPedido, aberta.props as never);
    const botoes = todos(conteudo).filter((e) => e.type === "button");
    return {
      html: emHtml(conteudo),
      botoes: botoes.map((b) => texto(b.props.children)),
      tocar: (nome: string) =>
        (botoes.find((b) => texto(b.props.children) === nome)!.props.onClick as () => void)(),
    };
  };
  tela();
  return {
    janela,
    html: () => emHtml(tela()),
    /** O layout pinta a página toda quando acha isto. */
    vermelho: () => tela().props["data-urgencia"] === true,
    buscar: (busca: string) =>
      (achar((e) => e.type === "input")!.props.onChange as (e: object) => void)({
        target: { value: busca },
      }),
    limpar: () =>
      (achar((e) => texto(e.props.children) === "Limpar busca" && e.type === "button")!
        .props.onClick as () => void)(),
    /** O que a ficha mostra, e se ela barra o toque antes de ele chegar a um botão. */
    ficha(id: string) {
      const li = desenhar({ vagas: [], vez: 0 }, CartaoPedido, cartao(id).props as never);
      const e = { preventDefault: vi.fn(), stopPropagation: vi.fn() };
      const { props } = li as Elemento;
      (props.onClickCapture as (e: object) => void)(e);
      return {
        html: emHtml(li),
        urgente: props["data-urgente"] === true,
        barra: e.preventDefault.mock.calls.length + e.stopPropagation.mock.calls.length === 2,
      };
    },
    abas: () => abas().map((aba) => texto(aba.props.children)),
    aba: (nome: string) => abas().find((aba) => texto(aba.props.children).startsWith(nome))!,
    ver: (nome: string) =>
      (abas().find((aba) => texto(aba.props.children).startsWith(nome))!.props
        .aoTocar as () => void)(),
    /** Os números dos pedidos em cada coluna. */
    colunas: () =>
      Object.fromEntries(
        todos(tela())
          .filter((e) => e.type === "section")
          .map((e) => [e.props["aria-label"], numeros(emHtml(e))]),
      ),
    cancelar: () =>
      (achar((e) => e.type === DetalhesPedido)!.props.aoCancelar as () => void)(),
    fechar: () =>
      (achar((e) => e.type === DetalhesPedido)!.props.aoFechar as () => void)(),
    abrir: (id: string) => (cartao(id).props.aoAbrir as () => void)(),
    avancar: (id: string, para: Etapa) =>
      (cartao(id).props.aoMudar as (para: Etapa) => void)(para),
  };
}
const responder = async (resposta: object) => {
  gravacoes.at(-1)!.responder(resposta);
  await vi.advanceTimersByTimeAsync(0);
};

beforeEach(() => {
  vi.useFakeTimers({ now: AGORA });
  gravacoes.length = 0;
  tocarAviso.mockClear();
  vi.stubGlobal("document", { title: "", addEventListener: vi.fn() });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("colunas", () => {
  const casos = [
    ["entrega", "novo", "Novos"],
    ["entrega", "em_preparo", "Em preparo"],
    ["entrega", "pronto", "Prontos"],
    ["entrega", "saiu_para_entrega", "Em entrega"],
    ["entrega", "concluido", null],
    ["entrega", "cancelado", null],
    ["retirada", "novo", "Novos"],
    ["retirada", "em_preparo", "Em preparo"],
    ["retirada", "pronto", "Retirada"],
    ["retirada", "concluido", null],
    ["retirada", "cancelado", null],
  ] as const;

  it.each(casos)("%s em %s: %s", (tipo, status, esperada) => {
    const coluna = colunaDoPedido({ tipo, status });
    const nomes = COLUNAS.filter((c) => c.coluna === coluna).map((c) => c.titulo);
    expect(nomes).toEqual(esperada ? [esperada] : []);
  });

  it("na tela, cada pedido aparece uma vez só, e as abas contam pela mesma regra", () => {
    const t = abrirTela(lista(...casos.map(([tipo, status]) => ({ tipo, status }))));
    expect(t.colunas()).toEqual({
      Novos: [1, 7],
      "Em preparo": [2, 8],
      Prontos: [3],
      "Em entrega": [4],
      Retirada: [9],
    });
    expect(t.abas()).toEqual([
      "Urgência (0)",
      "Em andamento",
      "Novos (2)",
      "Em preparo (2)",
      "Prontos (1)",
      "Em entrega (1)",
      "Retirada (1)",
      "Finalizados",
    ]);
  });

  it("retirada marcada como pronta vai direto para Retirada; entrega, para Prontos", () => {
    const status = "em_preparo";
    const t = abrirTela(lista({ tipo: "retirada", status }, { tipo: "entrega", status }));
    t.avancar("p1", "pronto");
    vi.advanceTimersByTime(400);
    t.avancar("p2", "pronto");
    expect(t.colunas()).toMatchObject({ "Em preparo": [], Prontos: [2], Retirada: [1] });
  });
});

describe("urgência", () => {
  const urgentes = (...dados: Dados[]) => {
    const { pedidos, agora } = lista(...dados);
    return pedidosUrgentes(pedidos, agora).map(({ numero }) => numero);
  };

  it("4 min 59 s não entra; 5 min entra", () => {
    expect(urgentes({ parado: 5 * MINUTO - 1000 }, { parado: 5 * MINUTO })).toEqual([2]);
  });

  it("só Novos, Em preparo e Prontos, do mais parado para o menos", () => {
    const parado = 60 * MINUTO;
    expect(
      urgentes(
        { status: "novo", parado: 6 * MINUTO },
        { status: "em_preparo", parado: 9 * MINUTO },
        { status: "pronto", parado: 7 * MINUTO },
        { status: "em_preparo", tipo: "retirada", parado: 8 * MINUTO },
        { status: "saiu_para_entrega", parado },
        { status: "pronto", tipo: "retirada", parado },
        { status: "concluido", parado },
        { status: "cancelado", parado },
      ),
    ).toEqual([2, 4, 3, 1]);
  });

  it("a tela abre em Novos; vazia, Urgência avisa e não fica vermelha", () => {
    const t = abrirTela(lista({}));
    expect(t.aba("Novos").props.atual).toBe(true);
    expect(t.aba("Urgência").props.alerta).toBe(false);
    t.ver("Urgência");
    expect(t.html()).toContain("Nenhum pedido parado há mais de 5 minutos.");
  });

  it("o relógio da tela faz o pedido entrar sozinho, e ele continua na coluna", () => {
    const t = abrirTela(lista({ parado: 4 * MINUTO + 15_000 }));
    vi.advanceTimersByTime(30_000);
    expect(t.abas()[0]).toBe("Urgência (0)");
    vi.advanceTimersByTime(30_000);
    expect(t.abas()[0]).toBe("Urgência (1)");
    expect(t.aba("Urgência").props.alerta).toBe(true);
    expect(t.colunas()).toMatchObject({ Novos: [1] });
  });

  it("o cartão ganha a etapa e o tempo parado logo abaixo do número, só ali", () => {
    const t = abrirTela(lista({ status: "em_preparo", parado: 7 * MINUTO }));
    expect(t.html()).not.toContain("Parado");
    t.ver("Urgência");
    const linhas = t.html().replace(/<[^>]*>+/g, "|").replace(/\|+/g, "|");
    expect(linhas).toContain("PEDIDO Nº 1|Etapa|Em preparo|Parado|há 7 min|Cliente|");
    expect(linhas).toContain("|Marcar como pronto|");
  });

  it("mudar de etapa tira na hora, e o tempo recomeça", async () => {
    const t = abrirTela(lista({ parado: 9 * MINUTO }, { parado: 6 * MINUTO }));
    t.ver("Urgência");
    expect(numeros(t.html())).toEqual([1, 2]);
    t.avancar("p1", "em_preparo");
    expect(numeros(t.html())).toEqual([2]);
    await responder({ ok: true });
    expect(numeros(t.html())).toEqual([2]);
    vi.advanceTimersByTime(4.5 * MINUTO);
    expect(numeros(t.html())).toEqual([2]);
    vi.advanceTimersByTime(MINUTO);
    expect(numeros(t.html())).toEqual([2, 1]);
  });

  it("se a gravação falhar, o pedido volta para Urgência, no mesmo lugar", async () => {
    const t = abrirTela(lista({ parado: 9 * MINUTO }, { parado: 6 * MINUTO }));
    t.ver("Urgência");
    t.avancar("p1", "em_preparo");
    await responder({ ok: false, erro: "Este pedido já foi atualizado." });
    expect(numeros(t.html())).toEqual([1, 2]);
    expect(t.html()).toContain("Pedido nº 1: Este pedido já foi atualizado.");
  });

  it("escolher o entregador não tira de Urgência", () => {
    const antes = { status: "pronto", parado: 6 * MINUTO } as const;
    const t = abrirTela(lista(antes));
    aoVivo.receber(lista({ ...antes, entregador_id: "e1", entregador_nome: "Zé" }), false);
    expect(t.abas()[0]).toBe("Urgência (1)");
  });
});

describe("próximo passo no pedido aberto", () => {
  it.each([
    ["entrega", "novo", "Começar preparo"],
    ["entrega", "em_preparo", "Marcar como pronto"],
    ["entrega", "pronto", "Saiu para entrega"],
    ["entrega", "saiu_para_entrega", "Marcar como entregue"],
    ["entrega", "concluido", null],
    ["entrega", "cancelado", null],
    ["retirada", "novo", "Começar preparo"],
    ["retirada", "em_preparo", "Marcar como pronto"],
    ["retirada", "pronto", "Concluir"],
    ["retirada", "concluido", null],
    ["retirada", "cancelado", null],
  ] as const)("%s em %s: %s", (tipo, status, botao) => {
    const t = abrirTela(lista({ tipo, status }));
    if (!botao) t.ver("Finalizados");
    t.abrir("p1");
    expect(t.janela()!.botoes).toEqual(
      botao ? [botao, "Fechar", "Cancelar pedido"] : ["Fechar"],
    );
  });

  it.each([
    ["entrega", "novo", "em_preparo"],
    ["entrega", "em_preparo", "pronto"],
    ["entrega", "pronto", "saiu_para_entrega"],
    ["entrega", "saiu_para_entrega", "concluido"],
    ["retirada", "novo", "em_preparo"],
    ["retirada", "em_preparo", "pronto"],
    ["retirada", "pronto", "concluido"],
  ] as const)("%s em %s: avançar fecha antes de gravar", async (tipo, status, para) => {
    const t = abrirTela(lista({ tipo, status }));
    t.abrir("p1");
    t.janela()!.tocar(t.janela()!.botoes[0]);
    expect(t.janela()).toBeNull();
    expect(gravacoes.map((g) => [g.pedido, g.para])).toEqual([["p1", para]]);
    await responder({ ok: true });
    expect(t.janela()).toBeNull();
    expect(t.html()).not.toContain('role="alert"');
  });

  it("se falhar, volta à etapa anterior e avisa no pé da página", async () => {
    const t = abrirTela(lista({}));
    t.abrir("p1");
    t.janela()!.tocar("Começar preparo");
    expect(t.colunas()).toMatchObject({ Novos: [], "Em preparo": [1] });
    await responder({ ok: false, erro: "Este pedido já foi atualizado." });
    expect(t.janela()).toBeNull();
    expect(t.colunas()).toMatchObject({ Novos: [1], "Em preparo": [] });
    expect(t.html()).toMatch(
      /role="alert".*<p>Pedido nº 1: Este pedido já foi atualizado\.<\/p>/,
    );
  });

  it("toque duplo não abre nem muda o pedido que ficou embaixo", () => {
    const t = abrirTela(lista({}, { status: "pronto", tipo: "retirada" }));
    expect(t.ficha("p2").barra).toBe(false);
    t.abrir("p1");
    t.janela()!.tocar("Começar preparo");
    // Nada na ficha recebe o segundo toque: abrir, próximo passo, Avisar, entregador.
    expect(t.ficha("p2").barra).toBe(true);
    t.avancar("p2", "concluido");
    expect(gravacoes).toHaveLength(1);
    vi.advanceTimersByTime(400);
    expect(t.ficha("p2").barra).toBe(false);
    t.avancar("p2", "concluido");
    expect(gravacoes).toHaveLength(2);
  });

  it("cancelar não fecha, nem com toque duplo", () => {
    const t = abrirTela(lista({}));
    t.abrir("p1");
    t.cancelar();
    t.janela()!.tocar("Fechar");
    expect(t.janela()!.botoes).toEqual(["Fechar"]);
    vi.advanceTimersByTime(400);
    t.janela()!.tocar("Fechar");
    expect(t.janela()).toBeNull();
  });
});

describe("fundo vermelho", () => {
  it("só com a aba Urgência aberta e algum pedido nela", () => {
    const t = abrirTela(lista({ parado: 9 * MINUTO }));
    expect(t.vermelho()).toBe(false);
    t.ver("Urgência");
    expect(t.vermelho()).toBe(true);
    t.buscar("ana");
    expect(t.vermelho()).toBe(false);
    t.buscar("");
    expect(t.vermelho()).toBe(true);
    t.ver("Finalizados");
    expect(t.vermelho()).toBe(false);
    t.ver("Urgência");
    t.avancar("p1", "em_preparo"); // zerou
    expect(t.vermelho()).toBe(false);
  });

  it("sem urgência, a aba fica normal até o primeiro pedido completar o tempo", () => {
    const t = abrirTela(lista({ parado: 4.5 * MINUTO }));
    t.ver("Urgência");
    expect(t.vermelho()).toBe(false);
    vi.advanceTimersByTime(30_000);
    expect(t.vermelho()).toBe(true);
  });
});

describe("destaques da ficha", () => {
  const sinais = (t: ReturnType<typeof abrirTela>, id = "p1") => {
    const { html, urgente } = t.ficha(id);
    return [urgente, html.includes(">URGENTE<"), html.includes("EM PREPARO")];
  };

  it("urgente na coluna e na aba; em preparo; os dois juntos; nenhum", () => {
    const t = abrirTela(
      lista(
        { parado: 9 * MINUTO },
        { status: "em_preparo" },
        { status: "em_preparo", parado: 9 * MINUTO },
        { status: "pronto", tipo: "retirada", parado: 60 * MINUTO },
      ),
    );
    expect(sinais(t, "p1")).toEqual([true, true, false]);
    expect(sinais(t, "p2")).toEqual([false, false, true]);
    expect(sinais(t, "p3")).toEqual([true, true, true]);
    expect(sinais(t, "p4")).toEqual([false, false, false]);
    t.ver("Urgência");
    expect(sinais(t, "p1")).toEqual([true, true, false]);
    expect(sinais(t, "p3")).toEqual([true, true, true]);
  });

  it("muda sozinha aos 5 minutos e volta ao normal ao mudar de etapa", () => {
    const t = abrirTela(lista({ parado: 4.5 * MINUTO }));
    expect(sinais(t)).toEqual([false, false, false]);
    vi.advanceTimersByTime(30_000);
    expect(sinais(t)).toEqual([true, true, false]);
    t.avancar("p1", "em_preparo");
    expect(sinais(t)).toEqual([false, false, true]);
  });
});

describe("Avisar", () => {
  const avisar = (dados: Dados) => {
    const html = abrirTela(
      lista({ tipo: "retirada", status: "pronto", numero: 12, ...dados }),
    ).ficha("p1").html;
    return html.match(/<a [^>]*>Avisar</)?.[0].replaceAll("&amp;", "&") ?? null;
  };

  it.each(["11912345678", "(11) 91234-5678", "+55 (11) 91234-5678"])(
    "%s: a mensagem exata, em outra aba",
    (cliente_telefone) => {
      const link = avisar({ cliente_telefone, cliente_nome: " João Araújo " })!;
      const url = new URL(link.match(/href="([^"]*)"/)![1]);
      expect(url.origin + url.pathname).toBe("https://wa.me/5511912345678");
      expect(url.searchParams.get("text")).toBe(
        "Olá, João Araújo! Aqui é da X-Tudo. Seu pedido nº 12 está pronto para retirada.",
      );
      expect(link).toContain('target="_blank" rel="noopener noreferrer"');
    },
  );

  it("vem antes de Concluir, com nome para o leitor de tela", () => {
    expect(avisar({})).toContain('aria-label="Avisar Ana: pedido 12"');
    const { html } = abrirTela(lista({ tipo: "retirada", status: "pronto" })).ficha("p1");
    expect(html).toMatch(/>Avisar<.*>Concluir</);
  });

  it("só na coluna Retirada, e só com telefone que sirva", () => {
    expect(avisar({ status: "em_preparo" })).toBeNull();
    expect(avisar({ tipo: "entrega" })).toBeNull();
    expect(avisar({ cliente_telefone: "1234" })).toBeNull();
    const t = abrirTela(lista({ tipo: "retirada", status: "concluido" }));
    t.ver("Finalizados");
    expect(t.ficha("p1").html).not.toContain("Avisar");
  });

  it("aparece também na busca", () => {
    const t = abrirTela(lista({ tipo: "retirada", status: "pronto" }));
    t.buscar("ana");
    expect(t.ficha("p1").html).toContain(">Avisar<");
  });
});

describe("busca", () => {
  const { pedidos } = lista(
    { numero: 120, cliente_nome: "José da Silva" },
    { numero: 12, cliente_nome: "Conceição" },
    { numero: 112, cliente_nome: "Ana Júlia", status: "concluido" },
    { numero: 1, cliente_nome: "ANA" },
  );
  it.each([
    ["12", [12, 120]],
    ["#12", [12, 120]],
    ["# 12", [12, 120]],
    ["nº 12", [12, 120]],
    ["Nº12", [12, 120]],
    ["n° 12", [12, 120]],
    [" 1 ", [1, 12, 112, 120]],
    ["99", []],
    ["jose", [120]],
    ["CONCEICAO", [12]],
    ["júlia", [112]],
    ["ana", [112, 1]],
    ["ana 1", []],
  ])("%j: %j", (busca, esperados) => {
    expect(buscarPedidos(pedidos, busca).map(({ numero }) => numero)).toEqual(esperados);
  });

  it("toma o lugar das colunas em qualquer aba, com a etapa, e depois volta", () => {
    const t = abrirTela(lista({ cliente_nome: "Zé" }, { status: "concluido" }));
    for (const aba of ["Novos", "Urgência", "Finalizados"]) {
      t.ver(aba);
      t.buscar("a");
      expect(t.colunas()).toEqual({});
      expect(numeros(t.html())).toEqual([2]);
      expect(t.html().replace(/<[^>]*>+/g, "|").replace(/\|+/g, "|")).toContain(
        "|Etapa|Entregue|",
      );
      t.buscar("  "); // só espaço não é busca
      expect(t.aba(aba).props.atual).toBe(true);
      t.buscar("");
      expect(t.aba(aba).props.atual).toBe(true);
    }
    expect(numeros(t.html())).toEqual([2]);
    t.ver("Novos");
    expect(t.colunas()).toMatchObject({ Novos: [1] });
  });

  it("sem resultado: avisa, e Limpar busca volta para a aba", () => {
    const t = abrirTela(lista({}));
    t.buscar(" pizza ");
    expect(t.html()).toContain("Nenhum pedido encontrado para “pizza”.");
    t.limpar();
    expect(t.html()).not.toContain("Nenhum pedido encontrado");
    expect(t.colunas()).toMatchObject({ Novos: [1] });
  });

  it("a ficha achada abre e avança; o pedido novo só entra se combinar", () => {
    const t = abrirTela(lista({}));
    t.buscar("ana");
    aoVivo.receber(lista({}, { cliente_nome: "Bia" }, { cliente_nome: "Mariana" }), true);
    expect(tocarAviso).toHaveBeenCalledTimes(1);
    expect(numeros(t.html())).toEqual([1, 3]);
    t.abrir("p3");
    t.janela()!.tocar("Começar preparo");
    expect(t.janela()).toBeNull();
    expect(t.ficha("p3").html).toContain("EM PREPARO");
  });
});

describe("o pedido já estava em outra etapa", () => {
  const aviso = "O pedido nº 1 mudou de etapa e não foi cancelado. Confira e tente de novo.";

  it("vai direto para a coluna certa, sem aviso", async () => {
    const t = abrirTela(lista({}));
    t.avancar("p1", "em_preparo");
    await responder({ ok: false, etapa: "saiu_para_entrega" });
    expect(t.colunas()).toMatchObject({ Novos: [], "Em preparo": [], "Em entrega": [1] });
    expect(t.html()).not.toContain('role="alert"');
  });

  it("cancelamento que não aconteceu avisa, na janela e fora dela", async () => {
    const t = abrirTela(lista({}));
    t.abrir("p1");
    t.cancelar();
    await responder({ ok: false, etapa: "pronto" });
    expect(t.janela()!.html).toMatch(new RegExp(`role="alert"[^>]*>${aviso}`));
    expect(t.janela()!.botoes[0]).toBe("Saiu para entrega");
    vi.advanceTimersByTime(400);
    t.fechar();
    t.abrir("p1");
    t.cancelar();
    t.fechar();
    await responder({ ok: false, etapa: "saiu_para_entrega" });
    expect(t.html()).toContain(`<p>${aviso}</p>`); // sem repetir "Pedido nº 1:"
    expect(t.colunas()).toMatchObject({ "Em entrega": [1] });
  });

  it("cancelado de verdade não avisa", async () => {
    const t = abrirTela(lista({}));
    t.abrir("p1");
    t.cancelar();
    await responder({ ok: true });
    expect(t.janela()!.html).not.toContain('role="alert"');
    expect(t.janela()!.botoes).toEqual(["Fechar"]);
  });
});

describe("voltar para a tela pelo navegador", () => {
  it("a página guardada, com a lista antiga, não desfaz o que já mudou", async () => {
    const guardada = lista({}, {});
    const t = abrirTela(guardada, "loja");
    t.avancar("p1", "em_preparo");
    await responder({ ok: true });
    expect(abrirTela(guardada, "loja").colunas()).toMatchObject({
      Novos: [2],
      "Em preparo": [1],
    });
    // Outra loja, ou uma página aberta depois, vale como veio.
    expect(abrirTela(guardada, "outra").colunas()).toMatchObject({ Novos: [1, 2] });
    const nova = { ...lista({ status: "pronto" }), agora: AGORA + 1 };
    expect(abrirTela(nova, "loja").colunas()).toMatchObject({ Prontos: [1] });
  });
});

describe("WhatsApp do cliente", () => {
  const janela = (dados: Dados) => {
    const t = abrirTela(lista({ numero: 12, ...dados }));
    t.abrir("p1");
    const { html } = t.janela()!;
    const [link] = html.match(/<a [^>]*>[^<]*/)!;
    return { html, link, href: link.match(/href="([^"]*)"/)![1].replaceAll("&amp;", "&") };
  };

  it.each([
    ["1132145678", "551132145678"],
    ["11912345678", "5511912345678"],
    ["(11) 91234-5678", "5511912345678"],
    ["+55 (11) 91234-5678", "5511912345678"],
  ])("%s abre a conversa com %s", (cliente_telefone, numero) => {
    const { html, link, href } = janela({ cliente_telefone });
    expect(href.split("?")[0]).toBe(`https://wa.me/${numero}`);
    expect(link).toContain('target="_blank"');
    expect(link).toContain('aria-label="Abrir o WhatsApp de Ana"');
    expect(link.endsWith(`>${cliente_telefone}`)).toBe(true);
    expect(html).toContain(">WhatsApp</span>");
    expect(html).not.toContain(">Telefone</span>");
  });

  it("a mensagem vem pronta, com acento e sem quebrar o link", () => {
    const { href } = janela({ cliente_nome: "João & Cia. Araújo" });
    expect(new URL(href).searchParams.get("text")).toBe(
      "Olá, João & Cia. Araújo! Aqui é da X-Tudo, sobre o seu pedido nº 12.",
    );
  });

  it.each(["1234", "0011912345678", "11 91234-5678 ramal 2"])(
    "%s não é telefone: fica o link de ligação",
    (cliente_telefone) => {
      const { html, link, href } = janela({ cliente_telefone });
      expect(href).toBe(`tel:${cliente_telefone.replace(/\D/g, "")}`);
      expect(link).not.toContain("target=");
      expect(html).toContain(">Telefone</span>");
      expect(html).not.toContain("WhatsApp");
    },
  );
});
