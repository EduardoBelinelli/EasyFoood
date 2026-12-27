import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Finalizar } from "@/app/loja/[slug]/finalizar";
import {
  excluirBairro,
  mudarBairroAtivo,
  salvarBairro,
} from "@/app/painel/loja/acoes";
import {
  emOrdemAlfabetica,
  resumoEntrega,
  textoTaxa,
  validarBairro,
} from "@/lib/bairros";
import type { CardapioCliente } from "@/lib/dados-cliente";
import type { DigitadoPedido } from "@/lib/pedido";

const LOJA = "10000000-0000-4000-8000-000000000001";
const OUTRA_LOJA = "20000000-0000-4000-8000-000000000002";
const BAIRRO = "90000000-0000-4000-8000-000000000013";

// Banco de mentira: anota os comandos e devolve a resposta combinada.
const { comandos, banco } = vi.hoisted(() => ({
  comandos: [] as [string, ...unknown[]][],
  banco: { resposta: {} as { error?: { code: string; message: string } } },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({}),
  unstable_rethrow: () => {},
}));
vi.mock("@/lib/acesso", () => ({ exigirDono: async () => ({ id: LOJA }) }));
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
                pronto({ data: null, error: null, ...banco.resposta });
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
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("validarBairro", () => {
  it.each([
    ["5", 500],
    ["R$ 7,50", 750],
    ["", 0],
    [" ", 0],
    ["0,00", 0],
  ])("taxa %j vira %i centavos", (taxa, taxa_centavos) => {
    expect(validarBairro({ nome: " Centro ", taxa })).toEqual({
      ok: true,
      dados: { nome: "Centro", taxa_centavos },
    });
  });

  it.each([
    ["nome", { nome: " " }],
    ["nome", { nome: "a".repeat(61) }],
    ["taxa", { taxa: "-1" }],
    ["taxa", { taxa: "abc" }],
  ])("aponta erro em %s: %j", (campo, mudanca) => {
    const resultado = validarBairro({ nome: "Centro", taxa: "5", ...mudanca });
    expect(resultado.ok ? [] : Object.keys(resultado.erros)).toEqual([campo]);
  });

  it("aceita 60 letras e não quebra com tipo errado", () => {
    expect(validarBairro({ nome: "a".repeat(60), taxa: "" }).ok).toBe(true);
    expect(validarBairro(null).ok).toBe(false);
    expect(validarBairro({ nome: 5, taxa: {} } as never).ok).toBe(false);
  });
});

describe("ações do painel", () => {
  const digitado = { nome: "Centro", taxa: "5", loja_id: OUTRA_LOJA, ativo: false };
  const filtros = () => comandos.filter(([comando]) => comando === "eq");

  it("bairro novo entra na loja do login, ignorando o loja_id mandado", async () => {
    expect(await salvarBairro(null, digitado)).toEqual({ ok: true });
    expect(comandos[0]).toEqual(["from", "bairros_entrega"]);
    expect(comandos[1]).toEqual([
      "insert",
      { nome: "Centro", taxa_centavos: 500, loja_id: LOJA },
    ]);
  });

  it.each([
    ["editar", () => salvarBairro(BAIRRO, digitado), ["update", { nome: "Centro", taxa_centavos: 500 }]],
    ["pausar", () => mudarBairroAtivo(BAIRRO, false), ["update", { ativo: false }]],
    ["excluir", () => excluirBairro(BAIRRO), ["delete"]],
  ])("%s só alcança a loja do login", async (_nome, acao, comando) => {
    expect(await acao()).toEqual({ ok: true });
    expect(comandos[1]).toEqual(comando);
    expect(filtros()).toEqual([
      ["eq", "id", BAIRRO],
      ["eq", "loja_id", LOJA],
    ]);
  });

  it("nome repetido avisa no campo", async () => {
    banco.resposta = { error: { code: "23505", message: "bairros_entrega_loja_nome_key" } };
    expect(await salvarBairro(null, digitado)).toEqual({
      ok: false,
      erros: { nome: "Você já cadastrou esse bairro." },
    });
  });

  it("outra falha do banco vira aviso, sem detalhe interno", async () => {
    banco.resposta = { error: { code: "XX000", message: "segredo" } };
    const erro = "Não consegui salvar. Tente de novo.";
    expect(await salvarBairro(BAIRRO, digitado)).toEqual({ ok: false, erros: {}, geral: erro });
    expect(await mudarBairroAtivo(BAIRRO, true)).toEqual({ ok: false, erro });
    expect(await excluirBairro(BAIRRO)).toEqual({ ok: false, erro });
  });

  it("dados inválidos nem chegam ao banco", async () => {
    expect((await salvarBairro("abc", digitado)).ok).toBe(false);
    expect((await salvarBairro(null, { nome: "", taxa: "" })).ok).toBe(false);
    expect((await mudarBairroAtivo(BAIRRO, "sim" as never)).ok).toBe(false);
    expect((await excluirBairro("abc")).ok).toBe(false);
    expect(comandos).toEqual([]);
  });
});

it("ordem alfabética do português, sem mexer na lista recebida", () => {
  const bairros = ["Vila Nova", "centro", "Água Branca", "Bela Vista"].map((nome) => ({ nome }));
  expect(emOrdemAlfabetica(bairros).map(({ nome }) => nome)).toEqual([
    "Água Branca",
    "Bela Vista",
    "centro",
    "Vila Nova",
  ]);
  expect(bairros[0].nome).toBe("Vila Nova");
});

it("texto da taxa e resumo do topo do cardápio", () => {
  expect([textoTaxa(0), textoTaxa(750)]).toEqual(["Grátis", "R$ 7,50"]);
  const resumo = (...taxas: number[]) =>
    resumoEntrega(taxas.map((taxaCentavos) => ({ id: "", nome: "", taxaCentavos })));
  expect(resumo()).toBeNull();
  expect(resumo(0, 0)).toBe("Entrega grátis");
  expect(resumo(800, 500)).toBe("Entrega a partir de R$ 5,00");
});

describe("finalizar", () => {
  const tela = (
    pedido: Partial<DigitadoPedido>,
    { subtotal = 2000, bairros = [{ id: BAIRRO, nome: "Centro", taxaCentavos: 500 }] } = {},
  ) => {
    const cardapio: CardapioCliente = {
      nome: "X-Tudo",
      slug: "x-tudo",
      telefone: "",
      endereco: "",
      logo: null,
      banner: null,
      cor: "laranja",
      aberta: true,
      aceitaEntrega: bairros.length > 0,
      pedidoMinimoCentavos: 2000,
      bairros,
      categorias: [],
    };
    const digitado: DigitadoPedido & { cep: string } = {
      cep: "",
      nome: "",
      telefone: "",
      tipo: "entrega",
      bairroId: "",
      rua: "Rua A",
      numero: "",
      referencia: "",
      observacao: "",
      ...pedido,
    };
    const html = renderToStaticMarkup(
      createElement(Finalizar, {
        cardapio,
        carrinho: { itens: [{}], subtotal } as never,
        cupom: { codigo: null, desconto: 0, recusa: null } as never,
        digitado,
        aoMudar: () => {},
        chaveDoEnvio: () => "",
        aoVoltar: () => {},
      }),
    );
    return {
      html,
      valores: [...html.matchAll(/<dt[^>]*>([^<]*)<\/dt><dd[^>]*>([^<]*)</g)].map(([, r, v]) => `${r}: ${v}`),
      travado: /<button type="submit"[^>]*disabled/.test(html),
    };
  };

  it("antes de escolher o bairro, o total é só o subtotal", () => {
    const { valores, html } = tela({});
    expect(valores).toEqual([
      "Subtotal: R$ 20,00",
      "Taxa de entrega: Escolha o bairro",
      "Total: R$ 20,00",
    ]);
    expect(html).toContain("Centro • R$ 5,00</option>");
    expect(html).toContain("Seu bairro não aparece? A loja ainda não entrega nele.");
  });

  it("com o bairro, soma a taxa dele; subtotal igual ao mínimo passa", () => {
    const { valores, travado, html } = tela({ bairroId: BAIRRO });
    expect(valores).toContain("Taxa de entrega: R$ 5,00");
    expect(valores).toContain("Total: R$ 25,00");
    expect(html).not.toContain("Faltam");
    expect(travado).toBe(false);
  });

  it("abaixo do mínimo trava, sem contar a taxa; na retirada libera", () => {
    const { html, travado } = tela({ bairroId: BAIRRO }, { subtotal: 1600 });
    expect(html).toContain(
      "Faltam R$ 4,00 para o pedido mínimo de entrega, que é R$ 20,00.",
    );
    expect(travado).toBe(true);
    const retirada = tela({ bairroId: BAIRRO, tipo: "retirada" }, { subtotal: 1600 });
    expect(retirada.travado).toBe(false);
    expect(retirada.html).not.toContain("Faltam");
    expect(retirada.valores).toEqual(["Subtotal: R$ 16,00", "Total: R$ 16,00"]);
  });

  it("bairro que saiu da lista volta para Escolha o bairro e mantém a rua", () => {
    const { valores, html } = tela({ bairroId: LOJA });
    expect(valores).toContain("Taxa de entrega: Escolha o bairro");
    expect(html).toContain('value="Rua A"');
  });

  it("sem bairro, só existe a retirada", () => {
    const { html, travado } = tela({}, { bairros: [], subtotal: 100 });
    expect(html).not.toContain("Receber em casa");
    expect(html).not.toContain("Taxa de entrega");
    expect(travado).toBe(false);
  });
});
