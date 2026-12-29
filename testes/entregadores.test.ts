import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { excluirEntregador, salvarEntregador } from "@/app/painel/loja/acoes";
import { Entregadores } from "@/app/painel/loja/entregadores";
import { buscarParaChamar, mudarEtapa } from "@/app/painel/pedidos/acoes";
import { CartaoPedido } from "@/app/painel/pedidos/cartao-pedido";
import { Acompanhamento } from "@/app/pedido/[codigo]/acompanhamento";
import type { PedidoCliente } from "@/lib/dados-cliente";
import { validarEntregador } from "@/lib/entregadores";
import type { Etapa } from "@/lib/etapas";
import type { PedidoPainel } from "@/lib/pedidos-painel";
import {
  linkWhatsApp,
  mensagemDaEntrega,
  mensagemDoComprovante,
} from "@/lib/whatsapp";

const LOJA = "10000000-0000-4000-8000-000000000001";
const OUTRA_LOJA = "20000000-0000-4000-8000-000000000002";
const ENTREGADOR = "70000000-0000-4000-8000-000000000009";
const PEDIDO = "50000000-0000-4000-8000-000000000007";

// Banco de mentira: anota os comandos e devolve a resposta combinada.
const { comandos, banco } = vi.hoisted(() => ({
  comandos: [] as [string, ...unknown[]][],
  banco: {
    resposta: {} as { data?: unknown; error?: { code: string; message: string } },
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({}),
  unstable_rethrow: () => {},
}));
vi.mock("@/lib/acesso", () => {
  const exigirLoja = async () => ({
    id: LOJA,
    nome: "X-Tudo",
    endereco: "Av. Central, 1",
    telefone: "segredo",
  });
  const lojaDoMaster = async () => undefined;
  return { exigirLoja, exigirDono: exigirLoja, exigirUsuario: exigirLoja, lojaDoMaster };
});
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

const filtros = () => comandos.filter(([comando]) => comando === "eq");

beforeEach(() => {
  comandos.length = 0;
  banco.resposta = {};
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("mudarEtapa confere o tipo na mesma gravação", () => {
  const etapas: Etapa[] = [
    "novo",
    "em_preparo",
    "pronto",
    "saiu_para_entrega",
    "concluido",
    "cancelado",
  ];
  // O tipo exigido em cada passo; null serve para os dois.
  const passos: Record<string, string | null> = {
    "novo>em_preparo": null,
    "em_preparo>pronto": null,
    "pronto>concluido": "retirada",
    "pronto>saiu_para_entrega": "entrega",
    "saiu_para_entrega>concluido": "entrega",
    "novo>cancelado": null,
    "em_preparo>cancelado": null,
    "pronto>cancelado": null,
    "saiu_para_entrega>cancelado": "entrega",
  };

  it.each(etapas.flatMap((de) => etapas.map((para) => [de, para] as const)))(
    "%s para %s",
    async (de, para) => {
      banco.resposta = { data: [{ id: PEDIDO }] };
      const { ok } = await mudarEtapa(PEDIDO, de, para);
      const tipo = passos[`${de}>${para}`];
      expect(ok).toBe(tipo !== undefined);
      if (!ok) {
        expect(comandos).toEqual([]);
        return;
      }
      expect(comandos.slice(0, 2)).toEqual([
        ["from", "pedidos"],
        ["update", { status: para }],
      ]);
      expect(filtros()).toEqual([
        ["eq", "id", PEDIDO],
        ["eq", "status", de],
        ["eq", "pagamento_status", "pago"],
        ...(tipo ? [["eq", "tipo", tipo]] : []),
      ]);
    },
  );

  it("tipo que não combina: o banco não acha a linha e nada muda", async () => {
    banco.resposta = { data: [] };
    expect(await mudarEtapa(PEDIDO, "pronto", "concluido")).toEqual({
      ok: false,
      erro: "Não consegui salvar. Tente de novo.",
    });
  });
});

describe("validarEntregador", () => {
  it("guarda só os números, sem o 55", () => {
    expect(
      validarEntregador({ nome: " Zé ", whatsapp: "+55 (11) 91234-5678" }),
    ).toEqual({ ok: true, dados: { nome: "Zé", whatsapp: "11912345678" } });
    expect(validarEntregador({ nome: "a".repeat(60), whatsapp: "1133334444" }).ok).toBe(true);
  });

  it("diz o que falta", () => {
    expect(validarEntregador({ nome: " ", whatsapp: "91234-5678" })).toEqual({
      ok: false,
      erros: {
        nome: "Escreva o nome do entregador.",
        whatsapp: "Escreva o WhatsApp com DDD, como (11) 91234-5678.",
      },
    });
    expect(
      validarEntregador({ nome: "a".repeat(61), whatsapp: "11912345678" }),
    ).toEqual({ ok: false, erros: { nome: "Use no máximo 60 letras." } });
  });

  it("não quebra com tipo errado", () => {
    expect(validarEntregador(null).ok).toBe(false);
    expect(validarEntregador({ nome: 5, whatsapp: {} } as never).ok).toBe(false);
  });
});

describe("ações do cadastro", () => {
  const digitado = { nome: "Zé", whatsapp: "(11) 91234-5678", loja_id: OUTRA_LOJA };
  const dados = { nome: "Zé", whatsapp: "11912345678" };

  it("novo entra na loja do login, ignorando o loja_id mandado", async () => {
    expect(await salvarEntregador(null, digitado)).toEqual({ ok: true });
    expect(comandos.slice(0, 2)).toEqual([
      ["from", "entregadores"],
      ["insert", { ...dados, loja_id: LOJA }],
    ]);
  });

  it.each([
    ["editar", () => salvarEntregador(ENTREGADOR, digitado), ["update", dados]],
    ["excluir", () => excluirEntregador(ENTREGADOR), ["delete"]],
  ])("%s só alcança a loja do login", async (_nome, acao, comando) => {
    expect(await acao()).toEqual({ ok: true });
    expect(comandos[1]).toEqual(comando);
    expect(filtros()).toEqual([
      ["eq", "id", ENTREGADOR],
      ["eq", "loja_id", LOJA],
    ]);
  });

  it("editar o de outra loja falha: nenhuma linha é gravada", async () => {
    banco.resposta = { data: null, error: { code: "PGRST116", message: "0 rows" } };
    expect((await salvarEntregador(ENTREGADOR, digitado)).ok).toBe(false);
  });

  it("número repetido avisa no campo", async () => {
    banco.resposta = { error: { code: "23505", message: "entregadores_loja_id_whatsapp_key" } };
    expect(await salvarEntregador(null, digitado)).toEqual({
      ok: false,
      erros: { whatsapp: "Você já cadastrou esse número." },
    });
  });

  it("outra falha do banco vira aviso, sem detalhe interno", async () => {
    banco.resposta = { error: { code: "XX000", message: "segredo" } };
    const erro = "Não consegui salvar. Tente de novo.";
    expect(await salvarEntregador(null, digitado)).toEqual({
      ok: false,
      erros: {},
      geral: erro,
    });
    expect(await excluirEntregador(ENTREGADOR)).toEqual({ ok: false, erro });
  });

  it("dados inválidos nem chegam ao banco", async () => {
    expect((await salvarEntregador("abc", digitado)).ok).toBe(false);
    expect((await salvarEntregador(null, { nome: "Zé", whatsapp: "123" })).ok).toBe(false);
    expect((await excluirEntregador("abc")).ok).toBe(false);
    expect(comandos).toEqual([]);
  });

  it("lista vazia e lista com nome, número e botões", () => {
    const tela = (entregadores: object[]) =>
      renderToStaticMarkup(
        createElement(Entregadores, { entregadores: entregadores as never }),
      );
    expect(tela([])).toContain("Nenhum entregador cadastrado.");
    const html = tela([{ id: ENTREGADOR, ...dados }]);
    expect(html).not.toContain("Nenhum entregador cadastrado.");
    expect(html).toContain("(11) 91234-5678</span>");
    expect(html).toContain('aria-label="Editar Zé"');
    expect(html).toContain('aria-label="Excluir Zé"');
  });
});

describe("chamar entregador", () => {
  it("busca só os da loja do login, em ordem alfabética, sem dados a mais", async () => {
    banco.resposta = {
      data: ["Zé", "Ângela", "bruno"].map((nome) => ({ id: nome, nome, whatsapp: "" })),
    };
    const resposta = await buscarParaChamar();
    expect(resposta).toMatchObject({
      ok: true,
      dados: { entregadores: [{ nome: "Ângela" }, { nome: "bruno" }, { nome: "Zé" }] },
    });
    expect(resposta.ok && resposta.dados.loja).toEqual({
      nome: "X-Tudo",
      endereco: "Av. Central, 1",
    });
    expect(comandos[0]).toEqual(["from", "entregadores"]);
  });

  it("falha do banco vira aviso, sem detalhe interno", async () => {
    banco.resposta = { data: null, error: { code: "XX000", message: "segredo" } };
    expect(await buscarParaChamar()).toEqual({
      ok: false,
      erro: "Não consegui carregar os entregadores. Tente de novo.",
    });
  });

  const cartao = (tipo: "entrega" | "retirada", status: Etapa) =>
    renderToStaticMarkup(
      createElement(CartaoPedido, {
        pedido: {
          numero: 7,
          status,
          tipo,
          cliente_nome: "Ana",
          subtotal_centavos: 1000,
          taxa_entrega_centavos: 0,
          total_centavos: 1000,
          pago_em: new Date(0).toISOString(),
          pedido_itens: [],
        } as unknown as PedidoPainel,
        agora: 0,
        aoAbrir: () => {},
        aoMudar: async () => {},
      }),
    );

  it.each([
    ["entrega", "novo", ["Começar preparo"]],
    ["entrega", "em_preparo", ["Marcar como pronto"]],
    ["entrega", "pronto", ["Escolher entregador", "Saiu para entrega"]],
    ["entrega", "saiu_para_entrega", ["Escolher entregador", "Marcar como entregue"]],
    ["entrega", "concluido", []],
    ["retirada", "novo", ["Começar preparo"]],
    ["retirada", "em_preparo", ["Marcar como pronto"]],
    ["retirada", "pronto", ["Concluir"]],
    ["retirada", "concluido", []],
  ] as const)("botões de %s em %s", (tipo, status, botoes) => {
    const html = cartao(tipo, status);
    // O primeiro botão é o cartão, que abre os detalhes: os outros ficam fora dele.
    const [, ...outros] = html.matchAll(/<button[^>]*>(.*?)<\/button>/g);
    expect(outros.map(([, texto]) => texto)).toEqual(botoes);
  });

  it("finalizados: Entregue na entrega, Concluído na retirada", () => {
    expect(cartao("entrega", "concluido")).toContain(">Entregue</span>");
    expect(cartao("retirada", "concluido")).toContain(">Concluído</span>");
    expect(cartao("entrega", "cancelado")).toContain(">Cancelado</span>");
  });
});

describe("mensagens do WhatsApp", () => {
  const pedido = {
    numero: 12,
    cliente_nome: "Ana & João",
    cliente_telefone: "(11) 91234-5678",
    endereco_entrega: "Rua das Flores, 123, apto #4 - Centro",
    entrega_bairro: "Centro",
    entrega_referencia: "perto da praça",
    observacao: "troco? não",
    total_centavos: 123450,
  } as unknown as PedidoPainel;
  const loja = { nome: "X-Tudo", endereco: "Av. Central, 1" };

  it("entrega completa", () => {
    expect(mensagemDaEntrega(pedido, loja)).toBe(
      [
        "Nova corrida! Entrega do pedido nº 12",
        "Retirar em: X-Tudo, Av. Central, 1",
        "Cliente: Ana & João",
        "Telefone: (11) 91234-5678",
        "Entregar em: Rua das Flores, 123, apto #4 - Centro",
        "Referência: perto da praça",
        "Observação: troco? não",
        "Total: R$ 1.234,50 (já pago)",
      ].join("\n"),
    );
  });

  it("sem as linhas vazias, e sem vírgula sobrando", () => {
    const vazio = { ...pedido, entrega_referencia: null, observacao: " " };
    expect(mensagemDaEntrega(vazio, { nome: "X-Tudo", endereco: "" })).toBe(
      [
        "Nova corrida! Entrega do pedido nº 12",
        "Retirar em: X-Tudo",
        "Cliente: Ana & João",
        "Telefone: (11) 91234-5678",
        "Entregar em: Rua das Flores, 123, apto #4 - Centro",
        "Total: R$ 1.234,50 (já pago)",
      ].join("\n"),
    );
  });

  it("acento, &, #, ?, + e quebra de linha chegam iguais pelo link", () => {
    const texto = `${mensagemDaEntrega(pedido, loja)}\n100% + "aspas" 🍔`;
    const link = linkWhatsApp("11912345678", texto);
    expect(link).toMatch(/^https:\/\/wa\.me\/5511912345678\?text=[^&#\s"]+$/);
    const url = new URL(link);
    expect([...url.searchParams.keys()]).toEqual(["text"]);
    expect(url.searchParams.get("text")).toBe(texto);
    expect(url.hash).toBe("");
  });

  it("comprovante", () => {
    expect(mensagemDoComprovante(12, 4480)).toBe(
      "Olá! Segue o comprovante do pedido nº 12, no valor de R$ 44,80.",
    );
  });
});

describe("tela do pedido", () => {
  const pedido = (mudanca: Partial<PedidoCliente> = {}): PedidoCliente => ({
    numero: 12,
    status: "novo",
    pagamento: "pago",
    tipo: "entrega",
    ...{ cupomCodigo: null, descontoCentavos: 0 },
    taxaEntregaCentavos: 500,
    totalCentavos: 4480,
    itens: [],
    loja: { nome: "X-Tudo", slug: "x-tudo", telefone: "(11) 93333-4444" },
    ...mudanca,
  });
  const tela = (mudanca?: Partial<PedidoCliente>) =>
    renderToStaticMarkup(
      createElement(Acompanhamento, {
        codigo: PEDIDO,
        inicial: pedido(mudanca),
        pagamento: null,
      }),
    );
  const andamento = (mudanca: Partial<PedidoCliente>) => {
    const [, lista] = tela(mudanca).match(/<ol[^>]*>(.*?)<\/ol>/) ?? [];
    return lista.split("</li>").slice(0, -1).map((item) => ({
      texto: item.replace(/<[^>]*>/g, ""),
      atual: item.includes("aria-current"),
    }));
  };

  it("entrega tem o passo novo e termina em Entregue", () => {
    const passos = andamento({ status: "saiu_para_entrega" });
    expect(passos.map(({ texto }) => texto)).toEqual([
      "Pedido recebido",
      "Em preparo",
      "Pronto",
      "A caminho",
      "Entregue",
    ]);
    expect(passos.findIndex(({ atual }) => atual)).toBe(3);
    expect(andamento({ status: "concluido" })[4].atual).toBe(true);
  });

  it("retirada não tem o passo novo e termina em Entregue", () => {
    const passos = andamento({ tipo: "retirada", status: "concluido" });
    expect(passos.map(({ texto }) => texto)).toEqual([
      "Pedido recebido",
      "Em preparo",
      "Pronto",
      "Entregue",
    ]);
    expect(passos[3].atual).toBe(true);
  });

  const comTelefone = (telefone: string | null) => ({
    loja: { nome: "X-Tudo", slug: "x-tudo", telefone },
  });
  it.each([
    ["pendente", { pagamento: "pendente" }, true],
    ["pago", {}, true],
    ["pago e entregue", { status: "concluido" }, true],
    ["cancelado e pago", { status: "cancelado" }, false],
    ["cancelado e pendente", { status: "cancelado", pagamento: "pendente" }, false],
    ["devolvido", { pagamento: "estornado" }, false],
    ["loja sem telefone", comTelefone(""), false],
    ["loja sem telefone nenhum", comTelefone(null), false],
    ["loja com telefone inválido", comTelefone("3333-4444"), false],
  ] as [string, Partial<PedidoCliente>, boolean][])(
    "Enviar comprovante, %s: %s",
    (_nome, mudanca, aparece) => {
      const html = tela(mudanca);
      expect(html.includes("Enviar comprovante")).toBe(aparece);
      expect(html.includes("Anexe a foto ou o PDF na conversa.")).toBe(aparece);
      expect(html.includes("wa.me")).toBe(aparece);
    },
  );

  it("o link leva ao WhatsApp da loja, em outra aba", () => {
    const [tag] = tela().match(/<a [^>]*wa\.me[^>]*>/) ?? [];
    expect(tag).toContain('target="_blank"');
    const href = tag?.match(/href="([^"]*)"/)?.[1] ?? "";
    expect(href).toMatch(/^https:\/\/wa\.me\/5511933334444\?text=/);
    expect(new URL(href).searchParams.get("text")).toBe(
      "Olá! Segue o comprovante do pedido nº 12, no valor de R$ 44,80.",
    );
  });
});
