import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mudarEtapa } from "@/app/painel/pedidos/acoes";
import { CartaoPedido } from "@/app/painel/pedidos/cartao-pedido";
import { DetalhesPedido } from "@/app/painel/pedidos/detalhes-pedido";
import { GET } from "@/app/painel/pedidos/dados/route";
import { Acompanhamento } from "@/app/pedido/[codigo]/acompanhamento";
import type { PedidoCliente } from "@/lib/dados-cliente";
import { etapaDoCliente, podeMudar, type Etapa } from "@/lib/etapas";
import { haQuantoTempo, inicioDoDia } from "@/lib/horario";
import { acompanharPedidos } from "@/lib/pedidos-ao-vivo";
import type { ListaPedidos, PedidoPainel } from "@/lib/pedidos-painel";

const LOJA = "10000000-0000-4000-8000-000000000001";
const PEDIDO = "50000000-0000-4000-8000-000000000007";

// Banco de mentira: anota os comandos e devolve a resposta combinada.
const { comandos, banco, exigirLoja, exigirUsuario } = vi.hoisted(() => ({
  comandos: [] as [string, ...unknown[]][],
  banco: { resposta: {} as { data?: unknown; error?: unknown } },
  exigirLoja: vi.fn(),
  exigirUsuario: vi.fn(),
}));
vi.mock("@/lib/acesso", () => ({
  exigirLoja,
  exigirUsuario,
  lojaDoMaster: async () => undefined,
}));
vi.mock("@/lib/supabase/servidor", () => ({
  criarClienteServidor: async () => ({
    from(tabela: string) {
      comandos.push(["from", tabela]);
      const corrente: object = new Proxy(
        {},
        {
          get(_alvo, comando: string) {
            if (comando === "then") {
              return (pronto: (r: unknown) => void) =>
                pronto({ data: [], error: null, ...banco.resposta });
            }
            return (...valores: unknown[]) => {
              comandos.push([comando, ...valores]);
              return corrente;
            };
          },
        },
      );
      return corrente;
    },
  }),
}));

beforeEach(() => {
  comandos.length = 0;
  banco.resposta = {};
  exigirLoja.mockReset().mockResolvedValue({ id: LOJA });
  exigirUsuario.mockReset().mockResolvedValue({ id: "u1" });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.useRealTimers());

const etapas: Etapa[] = [
  "novo",
  "em_preparo",
  "pronto",
  "saiu_para_entrega",
  "concluido",
  "cancelado",
];

describe("caminhos de etapa", () => {
  const comuns = [
    "novo>em_preparo",
    "em_preparo>pronto",
    "novo>cancelado",
    "em_preparo>cancelado",
    "pronto>cancelado",
  ];
  const permitidos = {
    retirada: [...comuns, "pronto>concluido"],
    entrega: [
      ...comuns,
      "pronto>saiu_para_entrega",
      "saiu_para_entrega>concluido",
      "saiu_para_entrega>cancelado",
    ],
  };
  const todos = (["retirada", "entrega"] as const).flatMap((tipo) =>
    etapas.flatMap((de) => etapas.map((para) => [tipo, de, para] as const)),
  );

  it.each(todos)("%s: %s para %s", (tipo, de, para) => {
    expect(podeMudar(tipo, de, para)).toBe(
      permitidos[tipo].includes(`${de}>${para}`),
    );
  });

  it("não quebra com valor estranho", () => {
    expect(podeMudar("entrega", "constructor", undefined)).toBe(false);
    expect(podeMudar("entrega", undefined, undefined)).toBe(false);
    expect(podeMudar("entrega", null, "cancelado")).toBe(false);
  });
});

describe("mudarEtapa", () => {
  it("só grava se pago e ainda na etapa da tela", async () => {
    banco.resposta = { data: [{ id: PEDIDO }] };
    expect(await mudarEtapa(PEDIDO, "novo", "em_preparo")).toEqual({ ok: true });
    expect(comandos).toEqual([
      ["from", "pedidos"],
      ["update", { status: "em_preparo" }],
      ["eq", "id", PEDIDO],
      ["eq", "status", "novo"],
      ["eq", "pagamento_status", "pago"],
      ["select", "id"],
    ]);
  });

  it("não achou o pedido: avisa", async () => {
    banco.resposta = { data: [] };
    expect(await mudarEtapa(PEDIDO, "novo", "em_preparo")).toEqual({
      ok: false,
      erro: "Não consegui salvar. Tente de novo.",
    });
  });

  it.each([
    [PEDIDO, "novo", "pronto"],
    [PEDIDO, "concluido", "cancelado"],
    [PEDIDO, "em_preparo", "novo"],
    ["abc", "novo", "em_preparo"],
  ] as const)("recusa sem chamar o banco: %s, %s para %s", async (id, de, para) => {
    expect((await mudarEtapa(id, de, para)).ok).toBe(false);
    expect(comandos).toEqual([]);
  });

  it("sem login, nem chega ao banco", async () => {
    exigirUsuario.mockRejectedValue(new Error("IR PARA /entrar"));
    await expect(mudarEtapa(PEDIDO, "novo", "em_preparo")).rejects.toThrow("/entrar");
    expect(comandos).toEqual([]);
  });
});

describe("busca dos pedidos", () => {
  it("só pedidos pagos", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-25T02:30:00Z") }); // 23h30 do dia 24
    banco.resposta = { data: [{ id: PEDIDO }] };
    const resposta = await GET();
    expect(await resposta.json()).toEqual({
      pedidos: [{ id: PEDIDO }],
      agora: Date.parse("2026-12-25T02:30:00Z"),
    });
    expect(comandos).toContainEqual(["eq", "pagamento_status", "pago"]);
    expect(comandos).toContainEqual([
      "or",
      'status.in.(novo,em_preparo,pronto,saiu_para_entrega),atualizado_em.gte."2026-12-24T03:00:00.000Z"',
    ]);
  });

  it("falha do banco responde 500, sem detalhe interno", async () => {
    banco.resposta = { data: null, error: { message: "segredo" } };
    const resposta = await GET();
    expect(resposta.status).toBe(500);
    expect(await resposta.json()).toBeNull();
  });
});

describe("ao vivo", () => {
  const pedido = (id: string, status: Etapa = "novo") => ({ id, status });
  const lista = (...pedidos: object[]) =>
    ({ pedidos, agora: 0 }) as unknown as ListaPedidos;
  const passar = (ms: number) => vi.advanceTimersByTimeAsync(ms);

  function montar(inicial = lista()) {
    vi.useFakeTimers();
    let avisar: (evento: { new: object }) => void = () => {};
    let situacao: (nova: string) => void = () => {};
    const canal = {
      on: vi.fn((_tipo, _filtro, funcao) => ((avisar = funcao), canal)),
      subscribe: vi.fn((funcao) => ((situacao = funcao), canal)),
    };
    const supabase = {
      realtime: { setAuth: vi.fn(async () => {}) },
      channel: vi.fn(() => canal),
      removeChannel: vi.fn(async () => "ok"),
    };
    const buscar = vi.fn(async (): Promise<ListaPedidos | null> => inicial);
    const aoReceber = vi.fn();
    const aoMudarConexao = vi.fn();
    const acompanhamento = acompanharPedidos({
      supabase: supabase as never,
      lojaId: LOJA,
      inicial,
      buscar,
      aoReceber,
      aoMudarConexao,
    });
    return {
      ...{ canal, supabase, buscar, aoReceber, aoMudarConexao, acompanhamento },
      avisar: (linha: object) => avisar({ new: linha }),
      situacao: (nova: string) => situacao(nova),
      toques: () => aoReceber.mock.calls.filter(([, novo]) => novo).length,
      naTela: () => aoReceber.mock.lastCall?.[0].pedidos.map((p: { id: string }) => p.id),
    };
  }

  it("ouve criações e alterações só da própria loja, com o login", async () => {
    const t = montar();
    await passar(0);
    expect(t.supabase.realtime.setAuth).toHaveBeenCalledBefore(t.supabase.channel);
    expect(t.canal.on).toHaveBeenCalledExactlyOnceWith(
      "postgres_changes",
      { event: "*", schema: "public", table: "pedidos", filter: `loja_id=eq.${LOJA}` },
      expect.any(Function),
    );
  });

  it("pendente que vira pago aparece uma vez só, com um som", async () => {
    const t = montar();
    await passar(0);
    t.situacao("SUBSCRIBED");
    await passar(0);
    t.buscar.mockClear();
    t.avisar({ id: "a", pagamento_status: "pendente" });
    await passar(0);
    expect(t.buscar).not.toHaveBeenCalled();

    t.buscar.mockResolvedValue(lista(pedido("a")));
    t.avisar({ id: "a", pagamento_status: "pago" });
    t.avisar({ id: "a", pagamento_status: "pago" });
    await passar(60_000);
    expect(t.naTela()).toEqual(["a"]);
    expect(t.toques()).toBe(1);
  });

  it("reconectar não duplica nem toca de novo, mas traz o que chegou na queda", async () => {
    const t = montar(lista(pedido("a")));
    await passar(0);
    t.situacao("SUBSCRIBED");
    await passar(0);
    t.situacao("CHANNEL_ERROR");
    t.situacao("SUBSCRIBED");
    await passar(0);
    expect(t.naTela()).toEqual(["a"]);
    expect(t.toques()).toBe(0);

    t.situacao("TIMED_OUT");
    t.buscar.mockResolvedValue(lista(pedido("a"), pedido("b")));
    t.situacao("SUBSCRIBED");
    await passar(0);
    expect(t.naTela()).toEqual(["a", "b"]);
    expect(t.toques()).toBe(1);
  });

  it("não toca para pedido que mudou de etapa nem para o que já chegou em preparo", async () => {
    const t = montar(lista(pedido("a")));
    t.buscar.mockResolvedValue(lista(pedido("a", "em_preparo"), pedido("b", "em_preparo")));
    await t.acompanhamento.atualizar();
    expect(t.naTela()).toEqual(["a", "b"]);
    expect(t.toques()).toBe(0);
  });

  it("busca a cada 60 segundos conectado e a cada 15 sem conexão", async () => {
    const t = montar();
    await passar(0);
    t.situacao("SUBSCRIBED");
    await passar(0);
    t.buscar.mockClear();
    await passar(120_000);
    expect(t.buscar).toHaveBeenCalledTimes(2);

    t.situacao("CHANNEL_ERROR");
    expect(t.aoMudarConexao).toHaveBeenLastCalledWith("caiu");
    t.buscar.mockClear();
    await passar(60_000);
    expect(t.buscar).toHaveBeenCalledTimes(4);
  });

  it("canal fechado pelo Supabase é aberto de novo", async () => {
    const t = montar();
    await passar(0);
    t.situacao("CLOSED");
    await passar(15_000);
    expect(t.supabase.channel).toHaveBeenCalledTimes(2);
    t.situacao("SUBSCRIBED");
    expect(t.aoMudarConexao).toHaveBeenLastCalledWith("ligada");
  });

  it("busca que falha mantém o que está na tela", async () => {
    const t = montar(lista(pedido("a")));
    t.buscar.mockResolvedValue(null);
    await t.acompanhamento.atualizar();
    expect(t.aoReceber).not.toHaveBeenCalled();
  });

  it("depois de gravar, descarta a resposta antiga que estava a caminho", async () => {
    const t = montar(lista(pedido("a")));
    const respostas: ((l: ListaPedidos) => void)[] = [];
    t.buscar.mockImplementation(() => new Promise((pronto) => respostas.push(pronto)));
    void t.acompanhamento.atualizar();
    const fim = t.acompanhamento.atualizar(true);
    respostas[0](lista(pedido("a")));
    await passar(0);
    expect(t.aoReceber).not.toHaveBeenCalled();
    respostas[1](lista(pedido("a", "em_preparo")));
    await fim;
    expect(t.aoReceber).toHaveBeenCalledExactlyOnceWith(
      lista(pedido("a", "em_preparo")),
      false,
    );
  });

  it("ao sair da tela, fecha a conexão e para de buscar", async () => {
    const t = montar();
    await passar(0);
    t.acompanhamento.encerrar();
    expect(t.supabase.removeChannel).toHaveBeenCalledExactlyOnceWith(t.canal);
    t.situacao("SUBSCRIBED");
    await passar(120_000);
    expect(t.buscar).not.toHaveBeenCalled();
  });

  it("sair antes de conectar não abre conexão", async () => {
    const t = montar();
    t.acompanhamento.encerrar();
    await passar(60_000);
    expect(t.supabase.channel).not.toHaveBeenCalled();
  });
});

describe("andamento na tela do cliente", () => {
  const pedido = (pagamento: "pendente" | "pago", status: Etapa): PedidoCliente => ({
    numero: 1,
    status,
    pagamento,
    tipo: "retirada",
    ...{ cupomCodigo: null, descontoCentavos: 0 },
    taxaEntregaCentavos: 0,
    totalCentavos: 1000,
    itens: [],
    loja: { nome: "X-Tudo", slug: "x-tudo", telefone: null },
  });
  const tela = (inicial: PedidoCliente) =>
    renderToStaticMarkup(
      createElement(Acompanhamento, { codigo: PEDIDO, inicial, pagamento: null }),
    );

  it("pendente: aguarda o pagamento e nenhuma etapa fica marcada", () => {
    const html = tela(pedido("pendente", "novo"));
    expect(html.indexOf("Aguardando pagamento")).toBeGreaterThan(0);
    expect(html.indexOf("Aguardando pagamento")).toBeLessThan(
      html.indexOf("Pedido recebido"),
    );
    expect(html).not.toContain("aria-current");
    expect(html).not.toContain("bg-green-700");
  });

  it("pago: começa em Pedido recebido", () => {
    const html = tela(pedido("pago", "novo"));
    expect(html).not.toContain("Aguardando pagamento");
    expect(html).toMatch(/aria-current="step"[^>]*>.*?Pedido recebido/);
    expect(etapaDoCliente(pedido("pago", "pronto"))).toBe(2);
  });
});

describe("escolhas de cada item", () => {
  const opcoes = [
    { grupo: "Ponto da carne", nome: "Ao ponto" },
    { grupo: "Adicionais", nome: "Bacon" },
    { grupo: "Adicionais", nome: "Queijo extra" },
  ];
  const cartao = (item: object, observacao = "") =>
    renderToStaticMarkup(
      createElement(CartaoPedido, {
        pedido: {
          numero: 7,
          status: "novo",
          tipo: "retirada",
          cliente_nome: "Ana",
          observacao,
          subtotal_centavos: 1000,
          taxa_entrega_centavos: 0,
          total_centavos: 1000,
          pago_em: new Date(0).toISOString(),
          pedido_itens: [
            {
              nome: "X-Burger",
              quantidade: 1,
              preco_unitario_centavos: 1000,
              observacao: "",
              opcoes: [],
              ...item,
            },
          ],
        } as unknown as PedidoPainel,
        agora: 0,
        aoAbrir: () => {},
        aoMudar: async () => {},
      }),
    );
  const destaques = (html: string) =>
    [...html.matchAll(/<span class="[^"]*bg-amber-100[^"]*">([^<]*)</g)].map(([, t]) => t);

  it("cartão do painel agrupa as escolhas e destaca as observações", () => {
    const html = cartao({ opcoes, observacao: "sem sal" }, "Troco para 50");
    expect(html).toContain("Ponto da carne: Ao ponto<");
    expect(html).toContain("Adicionais: Bacon, Queijo extra<");
    expect(destaques(html)).toEqual(["Troco para 50", "sem sal"]);
  });

  it("pedido antigo, sem opções nem observação, fica como antes", () => {
    const html = cartao({});
    expect(html).toContain("1×</span> X-Burger</span>");
    expect(destaques(html)).toEqual([]);
  });

  it("acompanhamento do cliente mostra as mesmas escolhas", () => {
    const item = { nome: "X-Burger", quantidade: 1, precoCentavos: 1000, observacao: "" };
    const inicial: PedidoCliente = {
      numero: 1,
      status: "novo",
      pagamento: "pago",
      tipo: "retirada",
      ...{ cupomCodigo: null, descontoCentavos: 0 },
      taxaEntregaCentavos: 0,
      totalCentavos: 1000,
      itens: [{ ...item, opcoes }, { ...item, nome: "Antigo", opcoes: [] }],
      loja: { nome: "X-Tudo", slug: "x-tudo", telefone: null },
    };
    const html = renderToStaticMarkup(
      createElement(Acompanhamento, { codigo: PEDIDO, inicial, pagamento: null }),
    );
    expect(html).toContain("Ponto da carne: Ao ponto<");
    expect(html).toContain("Adicionais: Bacon, Queijo extra<");
    expect(html).toContain("1× Antigo</div>");
  });

  it("a busca do painel traz as opções e o preço de cada item", async () => {
    await GET();
    const [, campos] = comandos.find(([comando]) => comando === "select") ?? [];
    expect(campos).toContain(
      "pedido_itens(nome, quantidade, preco_unitario_centavos, observacao, opcoes)",
    );
  });
});

describe("endereço de entrega no painel", () => {
  const base = {
    numero: 7,
    status: "novo",
    tipo: "entrega",
    cliente_nome: "Ana",
    cliente_telefone: "11912345678",
    endereco_entrega: "Rua das Flores, 123, apto 4 - Centro",
    entrega_bairro: "Centro",
    entrega_referencia: "perto da praça",
    observacao: "",
    subtotal_centavos: 1000,
    taxa_entrega_centavos: 500,
    total_centavos: 1500,
    pago_em: new Date(0).toISOString(),
    pedido_itens: [],
  };
  const antigo = {
    ...base,
    endereco_entrega: "Rua A, 10, Centro",
    entrega_bairro: null,
    entrega_referencia: null,
  };
  const telas = (dados: object) => {
    const pedido = dados as unknown as PedidoPainel;
    const nada = async () => {};
    return {
      cartao: renderToStaticMarkup(
        createElement(CartaoPedido, { pedido, agora: 0, aoAbrir: nada, aoMudar: nada }),
      ),
      detalhes: renderToStaticMarkup(
        createElement(DetalhesPedido, {
          ...{ pedido, nomeLoja: "X-Tudo", erro: "" },
          ...{ aoMudar: nada, aoCancelar: nada, aoFechar: nada },
        }),
      ),
    };
  };

  it("cartão e detalhes mostram o endereço completo e a referência", () => {
    const { cartao, detalhes } = telas(base);
    expect(cartao).toMatch(/>Tipo<\/span><span[^>]*>Entrega<\/span>/);
    for (const tela of [cartao, detalhes]) {
      expect(tela).toContain(">ENTREGAR EM<");
      expect(tela).toContain(">Rua das Flores, 123, apto 4 - Centro<");
      expect(tela).toContain(">Ponto de referência: perto da praça<");
      expect(tela).not.toContain(">Bairro<");
    }
  });

  it("pedido antigo e retirada ficam como antes", () => {
    const { cartao, detalhes } = telas(antigo);
    expect(cartao).toContain(">Entrega</span>");
    for (const tela of [cartao, detalhes]) {
      expect(tela).toContain("Rua A, 10, Centro");
      expect(tela).not.toContain("Ponto de referência");
    }
    const retirada = telas({ ...antigo, tipo: "retirada", endereco_entrega: null });
    expect(retirada.cartao).toContain(">Retirada</span>");
    expect(retirada.cartao + retirada.detalhes).not.toContain("ENTREGAR EM");
  });

  it("a busca do painel traz o bairro e a referência", async () => {
    await GET();
    const [, campos] = comandos.find(([comando]) => comando === "select") ?? [];
    expect(campos).toContain("endereco_entrega, entrega_bairro, entrega_referencia,");
  });
});

describe("cupom do pedido, no cartão e na janela", () => {
  const entrega = {
    numero: 12,
    status: "novo",
    tipo: "entrega",
    cliente_nome: "Ana",
    cliente_telefone: "(11) 91234-5678",
    endereco_entrega: "Rua das Flores, 123 - Centro",
    entrega_bairro: "Centro",
    entrega_referencia: "perto da praça",
    observacao: "Troco para 100",
    // De propósito, não batem com a soma dos itens: a tela mostra o que está no banco.
    subtotal_centavos: 123_456,
    taxa_entrega_centavos: 550,
    total_centavos: 124_006,
    pago_em: new Date(0).toISOString(),
    pedido_itens: [
      {
        nome: "X-Salada",
        quantidade: 2,
        preco_unitario_centavos: 2990, // já com os adicionais
        observacao: "sem cebola",
        opcoes: [
          { grupo: "Adicionais", nome: "Bacon", preco_centavos: 400 },
          { grupo: "Adicionais", nome: "Ovo", preco_centavos: 300 },
        ],
      },
    ],
  };
  /** As linhas do cupom, com "|" entre o rótulo e o valor. */
  const linhasDe = (tela: ReactElement) =>
    renderToStaticMarkup(tela)
      .replace(/<\/span><span class="(text-right|shrink-0 whitespace-nowrap)">/g, "|")
      .replace(/<\/?(span|button|div|li|dialog|h2|a|p)\b[^>]*>/g, "\n")
      .replace(/\n+(?= )/g, "")
      .replace(/\|\n+/g, "|")
      .split("\n")
      .filter(Boolean);
  const pedido = (dados: object) => ({ ...entrega, ...dados }) as unknown as PedidoPainel;
  const linhas = (dados: object) =>
    linhasDe(
      createElement(CartaoPedido, {
        pedido: pedido(dados),
        agora: 5 * 60_000,
        aoAbrir: () => {},
        aoMudar: async () => {},
      }),
    );
  const janela = (dados: object, erro = "") =>
    linhasDe(
      createElement(DetalhesPedido, {
        pedido: pedido(dados),
        nomeLoja: "X-Tudo",
        erro,
        aoMudar: () => {},
        aoCancelar: async () => {},
        aoFechar: () => {},
      }),
    );

  it("entrega: dados, itens e valores na ordem do cupom", () => {
    expect(linhas({})).toEqual([
      "PEDIDO Nº 12",
      "Cliente|Ana",
      "Tipo|Entrega",
      "Pago|há 5 min",
      "ENTREGAR EM",
      "Rua das Flores, 123 - Centro",
      "Ponto de referência: perto da praça",
      "Troco para 100",
      "2× X-Salada|R$ 59,80",
      "Adicionais: Bacon, Ovo",
      "sem cebola",
      "Subtotal|R$ 1.234,56",
      "Taxa de entrega|R$ 5,50",
      "TOTAL|R$ 1.240,06",
      "Começar preparo",
    ]);
  });

  it("retirada: sem endereço e sem taxa de entrega", () => {
    const cupom = linhas({
      tipo: "retirada",
      entrega_bairro: null,
      taxa_entrega_centavos: 0,
      total_centavos: 123_456,
    });
    expect(cupom).toContain("Tipo|Retirada");
    expect(cupom).toContain("TOTAL|R$ 1.234,56");
    expect(cupom.join()).not.toMatch(/ENTREGAR EM|referência|Taxa de entrega/);
  });

  it.each([
    ["entrega", "novo", "Começar preparo"],
    ["entrega", "em_preparo", "Marcar como pronto"],
    ["entrega", "pronto", "Saiu para entrega"],
    ["entrega", "saiu_para_entrega", "Marcar como entregue"],
    ["entrega", "concluido", "Entregue"],
    ["entrega", "cancelado", "Cancelado"],
    ["retirada", "novo", "Começar preparo"],
    ["retirada", "em_preparo", "Marcar como pronto"],
    ["retirada", "pronto", "Concluir"],
    ["retirada", "concluido", "Concluído"],
  ])("%s em %s termina com: %s", (tipo, status, fim) => {
    expect(linhas({ tipo, status }).at(-1)).toBe(fim);
  });

  it("janela de entrega: todos os dados, na ordem do cupom", () => {
    expect(janela({ pago_em: "2026-12-26T01:30:00Z" })).toEqual([
      "PEDIDO Nº 12",
      "Pedido recebido",
      "Pago em|25/12/2026, 22:30",
      "Cliente|Ana",
      "WhatsApp|(11) 91234-5678",
      "Tipo|Entrega",
      "ENTREGAR EM",
      "Rua das Flores, 123 - Centro",
      "Ponto de referência: perto da praça",
      "Troco para 100",
      "2× X-Salada|R$ 59,80",
      "R$ 29,90 cada",
      "Adicionais: Bacon, Ovo",
      "sem cebola",
      "Subtotal|R$ 1.234,56",
      "Taxa de entrega|R$ 5,50",
      "TOTAL|R$ 1.240,06",
      "Começar preparo",
      "Fechar",
      "Cancelar pedido",
    ]);
  });

  it("janela de retirada, com uma unidade: sem endereço, taxa nem preço de cada", () => {
    const [item] = entrega.pedido_itens;
    const cupom = janela({
      tipo: "retirada",
      endereco_entrega: null,
      entrega_bairro: null,
      entrega_referencia: null,
      taxa_entrega_centavos: 0,
      pedido_itens: [{ ...item, quantidade: 1 }],
    });
    expect(cupom).toContain("Tipo|Retirada");
    expect(cupom).toContain("1× X-Salada|R$ 29,90");
    expect(cupom.join()).not.toMatch(/ENTREGAR EM|referência|Taxa de entrega|cada/);
  });

  it("janela de pedido antigo, sem bairro nem referência, com taxa zero", () => {
    const cupom = janela({
      endereco_entrega: "Rua A, 10, Centro",
      entrega_bairro: null,
      entrega_referencia: null,
      taxa_entrega_centavos: 0,
    });
    expect(cupom[cupom.indexOf("ENTREGAR EM") + 1]).toBe("Rua A, 10, Centro");
    expect(cupom).toContain("Taxa de entrega|R$ 0,00");
    expect(cupom.join()).not.toContain("referência");
  });

  it.each([
    ["entrega", "novo", "Pedido recebido", true],
    ["entrega", "em_preparo", "Em preparo", true],
    ["entrega", "pronto", "Pronto", true],
    ["entrega", "saiu_para_entrega", "Saiu para entrega", true],
    ["entrega", "concluido", "Entregue", false],
    ["entrega", "cancelado", "Cancelado", false],
    ["retirada", "pronto", "Pronto", true],
    ["retirada", "concluido", "Concluído", false],
  ])("janela de %s em %s: %s, dá para cancelar: %s", (tipo, status, texto, cancela) => {
    const cupom = janela({ tipo, status });
    expect(cupom[1]).toBe(texto);
    expect(cupom).toContain("Fechar");
    expect(cupom.includes("Cancelar pedido")).toBe(cancela);
  });

  it("janela mostra o erro", () => {
    expect(janela({}, "Este pedido já foi atualizado.")).toContain(
      "Este pedido já foi atualizado.",
    );
  });
});

describe("horário", () => {
  it.each([
    ["2026-12-25T02:59:59Z", "2026-12-24T03:00:00.000Z"],
    ["2026-12-25T03:00:00Z", "2026-12-25T03:00:00.000Z"],
  ])("em %s, o dia em Brasília começou em %s", (agora, inicio) => {
    expect(inicioDoDia(new Date(agora))).toBe(inicio);
  });

  it.each([
    [-5, "agora"],
    [0, "agora"],
    [5, "há 5 min"],
    [130, "há 2 h"],
    [1500, "há 1 dia"],
    [4400, "há 3 dias"],
  ])("%i minutos: %s", (minutos, texto) => {
    const desde = new Date(0).toISOString();
    expect(haQuantoTempo(desde, minutos * 60_000)).toBe(texto);
  });
});
