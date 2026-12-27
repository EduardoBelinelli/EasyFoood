import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { conferirCupom, enviarPedido } from "@/app/loja/[slug]/acoes";
import { excluirCupom, mudarCupomAtivo, salvarCupom } from "@/app/painel/loja/acoes";
import { Cupons } from "@/app/painel/cupons/cupons";
import { CartaoPedido } from "@/app/painel/pedidos/cartao-pedido";
import { DetalhesPedido } from "@/app/painel/pedidos/detalhes-pedido";
import { Acompanhamento } from "@/app/pedido/[codigo]/acompanhamento";
import {
  resumoDoCupom,
  situacaoDoCupom,
  validarCupom,
  type CupomNaLista,
  type DigitadoCupom,
} from "@/lib/cupons";
import type { PedidoCliente } from "@/lib/dados-cliente";
import { diaEmBrasilia } from "@/lib/horario";
import { traduzirRecusa } from "@/lib/pedido";
import type { PedidoPainel } from "@/lib/pedidos-painel";

const LOJA = "10000000-0000-4000-8000-000000000001";
const OUTRA_LOJA = "20000000-0000-4000-8000-000000000002";
const CUPOM = "90000000-0000-4000-8000-000000000013";
const CHAVE = "30000000-0000-4000-8000-000000000003";
const CONTA = "40000000-0000-4000-8000-000000000004";

// Banco de mentira: anota os comandos e devolve a resposta combinada. A regra do cupom
// fica no banco (sql/017 e sql/018); aqui se confere o que vai para ele e o que volta.
const { comandos, banco, rpc, exigirDono, buscarConta, vencerCardapio } = vi.hoisted(() => ({
  comandos: [] as [string, ...unknown[]][],
  banco: { resposta: {} as { error?: { code: string; message: string } } },
  rpc: vi.fn(),
  exigirDono: vi.fn(),
  buscarConta: vi.fn(),
  vencerCardapio: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({}), unstable_rethrow: () => {} }));
vi.mock("@/lib/acesso", () => ({ exigirDono }));
vi.mock("@/lib/cardapio-guardado", () => ({ vencerCardapio }));
vi.mock("@/lib/conta-cliente", () => ({ buscarConta, usarEnderecoDepois: vi.fn() }));
vi.mock("@/lib/supabase/secreta", () => ({ criarClienteSecreto: () => ({ rpc }) }));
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
  rpc.mockReset();
  vencerCardapio.mockReset();
  exigirDono.mockReset().mockResolvedValue({ id: LOJA, slug: "x-tudo" });
  buscarConta.mockReset().mockResolvedValue(null);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const digitado: DigitadoCupom = {
  ...{ codigo: "natal10", tipo: "porcentagem", desconto: "10" },
  ...{ validoAte: "", pedidoMinimo: "", limiteUsos: "", umaVez: false, publico: "todos" },
};
const dados = {
  ...{ codigo: "NATAL10", tipo: "porcentagem", desconto: 10, pedido_minimo_centavos: 0 },
  ...{ valido_ate: null, limite_usos: null, uma_vez_por_cliente: false },
  publico: "todos",
};

describe("validarCupom", () => {
  it.each<[Partial<DigitadoCupom>, object]>([
    [{}, {}],
    [{ codigo: " ab1 " }, { codigo: "AB1" }],
    [{ desconto: "99%" }, { desconto: 99 }],
    [{ tipo: "valor", desconto: "R$ 5,50" }, { tipo: "valor", desconto: 550 }],
    [{ validoAte: "2028-02-29" }, { valido_ate: "2028-02-29" }],
    [{ pedidoMinimo: "30" }, { pedido_minimo_centavos: 3000 }],
    [{ publico: "com_conta" }, { publico: "com_conta" }],
    [{ publico: "sem_conta" }, { publico: "sem_conta" }],
    [{ limiteUsos: "50", umaVez: true }, { limite_usos: 50, uma_vez_por_cliente: true }],
  ])("aceita %j", (mudanca, esperado) => {
    expect(validarCupom({ ...digitado, ...mudanca })).toEqual({
      ok: true,
      dados: { ...dados, ...esperado },
    });
  });

  it.each<[keyof DigitadoCupom, object]>([
    ["codigo", { codigo: "" }],
    ["codigo", { codigo: "ab" }],
    ["codigo", { codigo: "a".repeat(21) }],
    ["codigo", { codigo: "açaí" }],
    ["codigo", { codigo: "dez off" }],
    ["tipo", { tipo: "gratis" }],
    ["desconto", { desconto: "" }],
    ["desconto", { desconto: "0" }],
    ["desconto", { desconto: "100" }],
    ["desconto", { desconto: "9,5" }],
    ["desconto", { tipo: "valor", desconto: "0,00" }],
    ["desconto", { tipo: "valor", desconto: "-5" }],
    ["validoAte", { validoAte: "2027-02-29" }],
    ["validoAte", { validoAte: "31/12/2026" }],
    ["pedidoMinimo", { pedidoMinimo: "abc" }],
    ["limiteUsos", { limiteUsos: "0" }],
    ["limiteUsos", { limiteUsos: "1,5" }],
    ["publico", { publico: "vip" }],
    ["publico", { publico: undefined }],
    ["publico", { publico: "toString" }],
  ])("aponta erro em %s: %j", (campo, mudanca) => {
    const resultado = validarCupom({ ...digitado, ...mudanca } as never);
    expect(resultado.ok ? [] : Object.keys(resultado.erros)).toEqual([campo]);
  });

  it("não quebra com tipo errado", () => {
    expect(validarCupom(null).ok).toBe(false);
    expect(validarCupom({ codigo: 5, desconto: {} } as never).ok).toBe(false);
  });
});

describe("painel", () => {
  const cupom: CupomNaLista = {
    ...{ id: CUPOM, codigo: "NATAL10", tipo: "porcentagem", desconto: 10, ativo: true },
    ...{ pedido_minimo_centavos: 3000, valido_ate: "2026-12-31", limite_usos: 50 },
    ...{ uma_vez_por_cliente: true, publico: "todos", usos: 12, situacao: null },
  };
  const simples = {
    tipo: "valor" as const,
    ...{ desconto: 500, pedido_minimo_centavos: 0, valido_ate: null },
    ...{ limite_usos: null, uma_vez_por_cliente: false, usos: 0 },
    publico: "todos" as const,
  };

  it("mostra só as regras que o cupom tem e os usos", () => {
    expect(resumoDoCupom(cupom)).toBe(
      "10% de desconto, até 31/12/2026, mínimo de R$ 30,00, 12 de 50 usos, uma vez por cliente",
    );
    expect(resumoDoCupom(simples)).toBe("R$ 5,00 de desconto, 0 usos");
    expect(resumoDoCupom({ ...simples, usos: 1 })).toBe("R$ 5,00 de desconto, 1 uso");
  });

  it("diz quem pode usar junto das outras regras; para todos, nada", () => {
    const fim = (publico: CupomNaLista["publico"]) =>
      resumoDoCupom({ ...cupom, publico }).split("50 usos, ")[1];
    expect(fim("todos")).toBe("uma vez por cliente");
    expect(fim("com_conta")).toBe("uma vez por cliente, só quem tem conta");
    expect(fim("sem_conta")).toBe("uma vez por cliente, só quem não tem conta");
  });

  it.each([
    ["2026-12-31T23:59:59-03:00", null],
    ["2027-01-01T00:00:00-03:00", "Vencido"],
  ])("no último dia vale até a meia-noite de Brasília: %s", (hora, situacao) => {
    expect(situacaoDoCupom(cupom, diaEmBrasilia(new Date(hora)))).toBe(situacao);
  });

  it("Esgotado só ao chegar no limite", () => {
    const com = (usos: number) => situacaoDoCupom({ ...cupom, usos }, "2026-12-01");
    expect([com(49), com(50), com(51)]).toEqual([null, "Esgotado", "Esgotado"]);
    expect(situacaoDoCupom({ ...simples, usos: 999 }, "2026-12-01")).toBeNull();
  });

  it("a lista mostra a situação, o interruptor e o aviso de vazia", () => {
    const tela = (...cupons: CupomNaLista[]) =>
      renderToStaticMarkup(createElement(Cupons, { cupons }));
    expect(tela()).toContain("Nenhum cupom criado.");
    const html = tela(cupom, { ...cupom, id: LOJA, ativo: false, situacao: "Vencido" });
    expect(html).toContain('aria-label="NATAL10: Ativo"');
    expect(html).toContain('aria-label="NATAL10: Pausado"');
    expect(html.match(/Vencido/g)).toHaveLength(1);
  });

  const filtros = () => comandos.filter(([comando]) => comando === "eq");

  it("cupom novo entra na loja do login, ignorando o que veio a mais", async () => {
    const forjado = { ...digitado, loja_id: OUTRA_LOJA, ativo: false, usos: 0 };
    expect(await salvarCupom(null, forjado)).toEqual({ ok: true });
    expect(comandos.slice(0, 2)).toEqual([
      ["from", "cupons"],
      ["insert", { ...dados, loja_id: LOJA }],
    ]);
    expect(vencerCardapio).not.toHaveBeenCalled();
  });

  it.each([
    ["editar", () => salvarCupom(CUPOM, digitado), ["update", dados]],
    ["pausar", () => mudarCupomAtivo(CUPOM, false), ["update", { ativo: false }]],
    ["excluir", () => excluirCupom(CUPOM), ["delete"]],
  ])("%s só alcança a loja do login", async (_nome, acao, comando) => {
    expect(await acao()).toEqual({ ok: true });
    expect(comandos[1]).toEqual(comando);
    expect(filtros()).toEqual([
      ["eq", "id", CUPOM],
      ["eq", "loja_id", LOJA],
    ]);
  });

  it("funcionário é barrado antes do banco", async () => {
    exigirDono.mockRejectedValue(new Error("IR PARA /painel"));
    await expect(salvarCupom(null, digitado)).rejects.toThrow("/painel");
    await expect(mudarCupomAtivo(CUPOM, true)).rejects.toThrow("/painel");
    await expect(excluirCupom(CUPOM)).rejects.toThrow("/painel");
    expect(comandos).toEqual([]);
  });

  it("código repetido avisa no campo; outra falha não mostra detalhe", async () => {
    banco.resposta = { error: { code: "23505", message: "cupons_loja_id_codigo_key" } };
    expect(await salvarCupom(null, digitado)).toEqual({
      ok: false,
      erros: { codigo: "Você já tem um cupom com este código." },
    });
    banco.resposta = { error: { code: "XX000", message: "segredo" } };
    const erro = "Não consegui salvar. Tente de novo.";
    expect(await salvarCupom(CUPOM, digitado)).toEqual({ ok: false, erros: {}, geral: erro });
    expect(await mudarCupomAtivo(CUPOM, true)).toEqual({ ok: false, erro });
    expect(await excluirCupom(CUPOM)).toEqual({ ok: false, erro });
  });

  it("dados inválidos nem chegam ao banco", async () => {
    expect((await salvarCupom("abc", digitado)).ok).toBe(false);
    expect((await salvarCupom(null, { ...digitado, codigo: "" })).ok).toBe(false);
    expect((await mudarCupomAtivo(CUPOM, "sim" as never)).ok).toBe(false);
    expect((await excluirCupom("abc")).ok).toBe(false);
    expect(comandos).toEqual([]);
  });
});

const mensagens: [{ erro: string; minimo_centavos?: number }, string][] = [
  [
    { erro: "cupom_so_com_conta" },
    "Este cupom é só para quem tem conta. Entre ou crie a sua em Perfil.",
  ],
  [{ erro: "cupom_so_sem_conta" }, "Este cupom é só para quem compra sem conta."],
  [{ erro: "cupom_invalido" }, "Cupom inválido."],
  [{ erro: "cupom_vencido" }, "Este cupom venceu."],
  [{ erro: "cupom_esgotado" }, "Este cupom já acabou."],
  [
    { erro: "cupom_abaixo_do_minimo", minimo_centavos: 3000 },
    "Este cupom vale para pedidos a partir de R$ 30,00 em produtos.",
  ],
  [
    { erro: "cupom_acima_do_desconto", minimo_centavos: 500 },
    "Este cupom vale para pedidos acima de R$ 5,00 em produtos.",
  ],
  [
    { erro: "cupom_usado" },
    "Você já usou este cupom. Se o pedido ainda não foi pago, abra em Meus pedidos.",
  ],
];

/** Nestas, o cupom fica no carrinho, à espera do valor. */
const faltaValor = ({ erro }: { erro: string }) =>
  ["cupom_abaixo_do_minimo", "cupom_acima_do_desconto"].includes(erro);

describe("conferirCupom", () => {
  it("manda a conta da sessão e devolve só o código e o desconto", async () => {
    buscarConta.mockResolvedValue({ id: CONTA });
    rpc.mockResolvedValue({
      data: { cupom_id: CUPOM, codigo: "NATAL10", desconto_centavos: 199 },
      error: null,
    });
    expect(await conferirCupom("x-tudo", "natal10", 1999, "(11) 91234-5678")).toEqual({
      ok: true,
      codigo: "NATAL10",
      desconto: 199,
    });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("conferir_cupom", {
      ...{ p_slug: "x-tudo", p_codigo: "natal10", p_subtotal: 1999 },
      ...{ p_cliente_id: CONTA, p_telefone: "(11) 91234-5678" },
    });
  });

  it.each(mensagens)("%j", async (recusa, erro) => {
    expect(traduzirRecusa(recusa)).toBe(erro);
    rpc.mockResolvedValue({ data: recusa, error: null });
    expect(await conferirCupom("x-tudo", "NATAL10", 400, "")).toEqual({
      ...{ ok: false, erro },
      espera: faltaValor(recusa),
    });
  });

  it("falha do banco ou da conta vira aviso; valor estranho nem chega ao banco", async () => {
    const falha = { ok: false, erro: "Não consegui conferir o cupom. Tente de novo." };
    rpc.mockResolvedValue({ data: null, error: { message: "segredo" } });
    expect(await conferirCupom("x-tudo", "NATAL10", 400, "")).toEqual(falha);
    rpc.mockClear();
    for (const [codigo, subtotal, telefone] of [
      [{}, 400, ""],
      ["NATAL10", 1.5, ""],
      ["NATAL10", -1, ""],
      ["NATAL10", 400, null],
    ]) {
      expect(
        await conferirCupom("x-tudo", codigo as never, subtotal as never, telefone as never),
      ).toEqual(falha);
    }
    buscarConta.mockRejectedValue(new Error("fora do ar"));
    expect(await conferirCupom("x-tudo", "NATAL10", 400, "")).toEqual(falha);
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("enviarPedido com cupom", () => {
  const pedido = {
    ...{ nome: "Ana", telefone: "11912345678", tipo: "retirada" as const },
    ...{ bairroId: "", rua: "", numero: "", referencia: "", observacao: "" },
  };
  const item = { produtoId: CUPOM, quantidade: 1, observacao: "", opcoes: [] };
  const enviar = (extra: object = {}, cupom: unknown = "NATAL10") =>
    enviarPedido(
      "x-tudo",
      CHAVE,
      { ...pedido, ...extra },
      [{ ...item, ...extra }],
      1800,
      undefined,
      cupom as string,
    );

  it("manda só o código e o total visto: desconto forjado não vai", async () => {
    rpc.mockResolvedValue({ data: { codigo: CHAVE, na_conta: false }, error: null });
    const forjado = { desconto: 1999, desconto_centavos: 1999, cupom_id: CUPOM };
    expect(await enviar(forjado)).toEqual({ ok: true, codigo: CHAVE, naConta: false });
    const [, enviado] = rpc.mock.lastCall!;
    expect(enviado).toMatchObject({ p_cupom: "NATAL10", p_total_visto: 1800 });
    expect(JSON.stringify(enviado)).not.toMatch(/desconto|cupom_id|1999/);
    await enviar({}, { codigo: "NATAL10" });
    expect(rpc.mock.lastCall![1].p_cupom).toBeUndefined();
  });

  it.each(mensagens)("recusa %j: diz o motivo e, se não falta só valor, tira o cupom", async (recusa, geral) => {
    rpc.mockResolvedValue({ data: recusa, error: null });
    expect(await enviar()).toEqual({
      ...{ ok: false, geral },
      cupom: faltaValor(recusa) ? "confere" : "sai",
    });
  });

  it("outra recusa mantém o cupom e pede nova conferência; falha não mexe nele", async () => {
    rpc.mockResolvedValue({ data: { erro: "total_mudou" }, error: null });
    expect(await enviar()).toEqual({
      ok: false,
      geral: "O preço de um item, a taxa de entrega ou o cupom mudou. Confira o novo total.",
      cupom: "confere",
    });
    // O pedido pode ter sido criado: a mesma chave precisa valer na próxima tentativa.
    rpc.mockResolvedValue({ data: null, error: { message: "sem resposta" } });
    expect(await enviar()).toEqual({
      ok: false,
      geral: "Não consegui enviar o pedido. Tente de novo.",
    });
  });
});

describe("desconto no pedido", () => {
  const pedido = {
    ...{ id: CUPOM, numero: 7, status: "novo", tipo: "entrega", cliente_nome: "Ana" },
    ...{ cliente_telefone: "11912345678", endereco_entrega: "Rua A, 1 - Centro" },
    ...{ entrega_bairro: "Centro", entrega_referencia: null, observacao: "" },
    ...{ entregador_id: null, entregador_nome: null, pedido_itens: [] },
    ...{ subtotal_centavos: 1999, taxa_entrega_centavos: 500, total_centavos: 2300 },
    ...{ cupom_codigo: "NATAL10", desconto_centavos: 199 },
    ...{ pago_em: "2026-12-27T12:00:00Z", atualizado_em: "2026-12-27T12:00:00Z" },
  } satisfies PedidoPainel;
  const nada = () => {};
  const cartao = (pedido: PedidoPainel) =>
    createElement(CartaoPedido, { pedido, agora: 0, aoAbrir: nada, aoMudar: nada });
  const janela = (pedido: PedidoPainel) =>
    createElement(DetalhesPedido, {
      ...{ pedido, nomeLoja: "X-Tudo", erro: "" },
      ...{ aoMudar: nada, aoCancelar: nada, aoFechar: nada },
    });
  const texto = (elemento: Parameters<typeof renderToStaticMarkup>[0]) =>
    renderToStaticMarkup(elemento).replace(/<[^>]*>/g, "|").replace(/\|+/g, "|");

  it.each([
    ["cartão", cartao],
    ["janela", janela],
  ])("%s: entre o Subtotal e a Taxa; sem cupom, nada muda", (_nome, montar) => {
    expect(texto(montar(pedido))).toContain(
      "Subtotal|R$ 19,99|Desconto (NATAL10)|-R$ 1,99|Taxa de entrega|R$ 5,00|TOTAL|R$ 23,00|",
    );
    const sem = texto(montar({ ...pedido, cupom_codigo: null, desconto_centavos: 0 }));
    expect(sem).toContain("Subtotal|R$ 19,99|Taxa de entrega|");
    expect(sem).not.toContain("Desconto");
  });

  it("tela do cliente: a mesma linha, antes da taxa", () => {
    const inicial: PedidoCliente = {
      ...{ numero: 7, status: "novo", pagamento: "pago", tipo: "entrega", itens: [] },
      ...{ cupomCodigo: "NATAL10", descontoCentavos: 199 },
      ...{ taxaEntregaCentavos: 500, totalCentavos: 2300 },
      loja: { nome: "X-Tudo", slug: "x-tudo", telefone: null },
    };
    const tela = (mudanca: Partial<PedidoCliente> = {}) =>
      texto(
        createElement(Acompanhamento, {
          ...{ codigo: CHAVE, pagamento: null, inicial: { ...inicial, ...mudanca } },
        }),
      );
    expect(tela()).toContain("|Desconto (NATAL10)|-R$ 1,99|Taxa de entrega|R$ 5,00|");
    expect(tela({ cupomCodigo: null, descontoCentavos: 0 })).not.toContain("Desconto");
  });
});
