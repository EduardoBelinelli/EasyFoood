import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { escolherEntregador } from "@/app/painel/pedidos/acoes";
import { CartaoPedido } from "@/app/painel/pedidos/cartao-pedido";
import { JanelaEntregador } from "@/app/painel/pedidos/chamar-entregador";
import { GET } from "@/app/painel/pedidos/dados/route";
import { DetalhesPedido } from "@/app/painel/pedidos/detalhes-pedido";
import type { PedidoPainel } from "@/lib/pedidos-painel";

const LOJA = "10000000-0000-4000-8000-000000000001";
const ENTREGADOR = "70000000-0000-4000-8000-000000000009";
const OUTRO = "70000000-0000-4000-8000-000000000008";
const PEDIDO = "50000000-0000-4000-8000-000000000007";

type Resposta = { data?: unknown; error?: { code: string; message: string } };

// Banco de mentira: anota os comandos e devolve a resposta combinada de cada tabela.
const { comandos, respostas, exigirLoja, exigirUsuario } = vi.hoisted(() => ({
  comandos: [] as [string, ...unknown[]][],
  respostas: {} as Record<string, unknown>,
  exigirLoja: vi.fn(),
  exigirUsuario: vi.fn(),
}));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {} }));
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
                pronto({ data: [], error: null, ...(respostas[tabela] as object) });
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

const responder = (entregadores: Resposta, pedidos: Resposta = {}) =>
  Object.assign(respostas, { entregadores, pedidos });

beforeEach(() => {
  comandos.length = 0;
  responder({ data: { id: ENTREGADOR, nome: "Zé" } }, { data: [{ id: PEDIDO }] });
  exigirLoja.mockReset().mockResolvedValue({ id: LOJA });
  exigirUsuario.mockReset().mockResolvedValue({ id: "u1" });
  vi.spyOn(console, "error").mockReset().mockImplementation(() => {});
});

const ERRO_SALVAR = "Não consegui salvar. Tente de novo.";
const EXCLUIDO = "Este entregador não está mais cadastrado. Escolha outro.";

describe("escolherEntregador", () => {
  const leitura = [
    ["from", "entregadores"],
    ["select", "id, nome"],
    ["eq", "id", ENTREGADOR],
    ["maybeSingle"],
  ];
  const gravacao = (entregador_id: string | null, entregador_nome: string | null) => [
    ["from", "pedidos"],
    ["update", { entregador_id, entregador_nome }],
    ["eq", "id", PEDIDO],
    ["eq", "tipo", "entrega"],
    ["eq", "pagamento_status", "pago"],
    ["in", "status", ["pronto", "saiu_para_entrega"]],
    ["select", "id"],
  ];

  it("grava o id e o nome lidos do banco, só em pedido que pode receber", async () => {
    expect(await escolherEntregador(PEDIDO, ENTREGADOR)).toEqual({ ok: true });
    expect(comandos).toEqual([...leitura, ...gravacao(ENTREGADOR, "Zé")]);
  });

  it("null limpa o id e o nome, com os mesmos filtros", async () => {
    expect(await escolherEntregador(PEDIDO, null)).toEqual({ ok: true });
    expect(comandos).toEqual(gravacao(null, null));
  });

  it("entregador de outra loja ou já excluído: avisa e não grava", async () => {
    responder({ data: null });
    expect(await escolherEntregador(PEDIDO, ENTREGADOR)).toEqual({
      ok: false,
      erro: EXCLUIDO,
    });
    expect(comandos).toEqual(leitura);
  });

  it("entregador excluído no meio da gravação", async () => {
    const error = { code: "23503", message: "pedidos_entregador_fkey" };
    responder({ data: { id: ENTREGADOR, nome: "Zé" } }, { data: null, error });
    expect(await escolherEntregador(PEDIDO, ENTREGADOR)).toEqual({
      ok: false,
      erro: EXCLUIDO,
    });
  });

  it.each([ENTREGADOR, null])("nenhum pedido gravado, com %s: avisa", async (id) => {
    responder({ data: { id: ENTREGADOR, nome: "Zé" } }, { data: [] });
    expect(await escolherEntregador(PEDIDO, id)).toEqual({
      ok: false,
      erro: "Este pedido já foi atualizado.",
    });
  });

  it.each([
    ["abc", ENTREGADOR],
    ["abc", null],
    [PEDIDO, "abc"],
    [PEDIDO, ""],
    [PEDIDO, undefined as never],
    [PEDIDO, { nome: "Zé" } as never],
  ])("id inválido nem chega ao banco: %s e %s", async (pedido, entregador) => {
    expect(await escolherEntregador(pedido, entregador)).toEqual({
      ok: false,
      erro: ERRO_SALVAR,
    });
    expect(comandos).toEqual([]);
  });

  const falha = { data: null, error: { code: "XX000", message: "segredo" } };
  it.each([
    ["ler o entregador", falha, {}],
    ["gravar o pedido", { data: { id: ENTREGADOR, nome: "Zé" } }, falha],
  ])("falha ao %s: o detalhe fica só no servidor", async (_nome, entregadores, pedidos) => {
    responder(entregadores, pedidos);
    expect(await escolherEntregador(PEDIDO, ENTREGADOR)).toEqual({
      ok: false,
      erro: ERRO_SALVAR,
    });
    expect(console.error).toHaveBeenCalledExactlyOnceWith(
      expect.any(String),
      "XX000",
      "segredo",
    );
  });

  it("sem login, nem chega ao banco", async () => {
    exigirUsuario.mockRejectedValue(new Error("IR PARA /entrar"));
    await expect(escolherEntregador(PEDIDO, ENTREGADOR)).rejects.toThrow("/entrar");
    expect(comandos).toEqual([]);
  });
});

it("a busca do painel traz o entregador", async () => {
  await GET();
  const [, campos] = comandos.find(([comando]) => comando === "select") ?? [];
  expect(campos).toContain("entregador_id, entregador_nome,");
});

const pedidoCom = (dados: object) =>
  ({
    id: PEDIDO,
    numero: 7,
    status: "pronto",
    tipo: "entrega",
    cliente_nome: "Ana",
    cliente_telefone: "(11) 91234-5678",
    endereco_entrega: "Rua das Flores, 123 - Centro",
    entrega_bairro: "Centro",
    entrega_referencia: null,
    entregador_id: null,
    entregador_nome: null,
    observacao: "",
    subtotal_centavos: 1000,
    taxa_entrega_centavos: 500,
    total_centavos: 1500,
    pago_em: new Date(0).toISOString(),
    pedido_itens: [],
    ...dados,
  }) as unknown as PedidoPainel;
const comZe = { entregador_id: ENTREGADOR, entregador_nome: "Zé" };
// Excluído do cadastro: só o nome continua no pedido.
const excluido = { entregador_id: null, entregador_nome: "Zé" };

const nada = async () => {};
const cartao = (dados: object) =>
  renderToStaticMarkup(
    createElement(CartaoPedido, {
      pedido: pedidoCom(dados),
      agora: 0,
      aoAbrir: nada,
      aoMudar: nada,
    }),
  );
const detalhes = (dados: object) =>
  renderToStaticMarkup(
    createElement(DetalhesPedido, {
      pedido: pedidoCom(dados),
      nomeLoja: "X-Tudo",
      erro: "",
      aoMudar: nada,
      aoCancelar: nada,
      aoFechar: nada,
    }),
  );

describe("cartão e detalhes", () => {
  const escolher = "Escolher entregador";
  const trocar = "Chamar ou trocar entregador";
  it.each([
    ["entrega", "novo", {}, null],
    ["entrega", "em_preparo", {}, null],
    ["entrega", "pronto", {}, escolher],
    ["entrega", "pronto", comZe, trocar],
    ["entrega", "pronto", excluido, trocar],
    ["entrega", "saiu_para_entrega", {}, escolher],
    ["entrega", "saiu_para_entrega", comZe, trocar],
    ["entrega", "concluido", comZe, null],
    ["entrega", "cancelado", comZe, null],
    ["retirada", "novo", {}, null],
    ["retirada", "em_preparo", {}, null],
    ["retirada", "pronto", {}, null],
    ["retirada", "concluido", {}, null],
  ])("botão de %s em %s, com %o: %s", (tipo, status, entregador, texto) => {
    const html = cartao({ tipo, status, ...entregador });
    const botoes = [...html.matchAll(/<button[^>]*aria-label="([^"]*)"[^>]*>([^<]*)</g)]
      .map(([, rotulo, visivel]) => [rotulo, visivel])
      .filter(([rotulo]) => rotulo.includes("entregador"));
    expect(botoes).toEqual(texto ? [[`${texto}: pedido 7`, texto]] : []);
  });

  it("“Saiu para entrega” continua valendo sem entregador", () => {
    expect(cartao({})).toMatch(
      /<button(?![^>]*disabled="")[^>]*aria-label="Saiu para entrega: pedido 7"/,
    );
  });

  const rotulos = (html: string) =>
    [...html.matchAll(/<span class="shrink-0">([^<]*)<\/span>/g)].map(([, r]) => r);
  const linha = />Entregador<\/span><span[^>]*>Zé<\/span>/;

  it.each(["pronto", "saiu_para_entrega", "concluido", "cancelado"])(
    "linha Entregador no cartão e nos detalhes, em %s",
    (status) => {
      for (const dados of [comZe, excluido]) {
        expect(cartao({ status, ...dados })).toMatch(linha);
        expect(detalhes({ status, ...dados })).toMatch(linha);
      }
      expect(rotulos(cartao({ status }))).not.toContain("Entregador");
      expect(rotulos(detalhes({ status }))).not.toContain("Entregador");
    },
  );

  it("a linha vem depois de Tipo, no cartão e nos detalhes", () => {
    expect(rotulos(cartao(comZe)).join()).toContain("Tipo,Entregador,Pago");
    expect(rotulos(detalhes(comZe)).join()).toContain("Tipo,Entregador");
  });
});

describe("janela do entregador", () => {
  const cadastrados = [
    { id: OUTRO, nome: "Bia", whatsapp: "11988887777" },
    { id: ENTREGADOR, nome: "Zé", whatsapp: "11912345678" },
  ];
  const janela = (dados: object, entregadores = cadastrados) => {
    const tela: ReactElement = createElement(JanelaEntregador, {
      pedido: pedidoCom(dados),
      dados: {
        loja: { nome: "X-Tudo", endereco: "" },
        entregadores,
        podeCadastrar: true,
      },
      aoFechar: nada,
    });
    return renderToStaticMarkup(tela);
  };
  const marcados = (html: string) =>
    [...html.matchAll(/<input[^>]*>/g)].map(([tag]) => tag.includes('checked=""'));

  it("sem entregador no pedido: nada marcado e o botão desativado", () => {
    const html = janela({});
    expect(html).toContain("Entregador do pedido nº 7</h2>");
    expect(html).toContain("(11) 91234-5678</span>");
    expect(marcados(html)).toEqual([false, false]);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Confirmar entregador</);
    expect(html).not.toMatch(/wa\.me|Tirar entregador/);
  });

  it("o do pedido já vem marcado, com o link para o número atual dele", () => {
    const html = janela(comZe);
    expect(marcados(html)).toEqual([false, true]);
    expect(html).toContain("Zé vai fazer esta entrega.");
    expect(html).toMatch(
      /<a href="https:\/\/wa\.me\/5511912345678\?text=[^"]*" target="_blank"[^>]*>Enviar corrida no WhatsApp</,
    );
    expect(html).toContain("Tirar entregador");
    expect(html).not.toContain("Confirmar entregador");
  });

  it("excluído do cadastro: nada marcado, mas dá para tirar", () => {
    const html = janela(excluido);
    expect(marcados(html)).toEqual([false, false]);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Confirmar entregador</);
    expect(html).toContain("Tirar entregador");
  });

  it("sem cadastro nenhum: só o aviso e o caminho para cadastrar", () => {
    const html = janela({}, []);
    expect(html).toContain("Nenhum entregador cadastrado.");
    expect(html).toContain("Cadastrar entregador");
    expect(html).not.toMatch(/<input|Confirmar entregador/);
  });
});
