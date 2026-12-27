import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import type { Etapa } from "@/lib/etapas";
import type { ListaPedidos } from "@/lib/pedidos-painel";
import { criarTelaDePedidos, type Tela } from "@/lib/tela-de-pedidos";

const lista = (etapas: Record<string, Etapa>, extra: object = {}) =>
  ({
    agora: 1_000,
    pedidos: Object.entries(etapas).map(([id, status]) => ({
      ...{ id, status, atualizado_em: new Date(0).toISOString() },
      ...extra,
    })),
  }) as unknown as ListaPedidos;

function montar(inicial: ListaPedidos) {
  let atual: Tela = { ...inicial, salvando: [] };
  const historico: string[] = [];
  const respostas: Record<string, (aviso: string) => void> = {};
  const quebras: Record<string, (falha: Error) => void> = {};
  const gravar = vi.fn(
    (...[id]: [id: string, de: Etapa, para: Etapa]) =>
      new Promise<string>((pronto, quebrar) => {
        respostas[id] = pronto;
        quebras[id] = quebrar;
      }),
  );
  const etapas = () => Object.fromEntries(atual.pedidos.map((p) => [p.id, p.status]));
  const tela = criarTelaDePedidos({
    inicial,
    gravar,
    aoMudar: (nova) => {
      atual = nova;
      historico.push(JSON.stringify(etapas()));
    },
  });
  const pedido = (id: string) => atual.pedidos.find((p) => p.id === id)!;
  return {
    ...{ tela, gravar, respostas, quebras, etapas, pedido, historico },
    salvando: () => atual.salvando,
    mudar: (id: string, para: Etapa) => tela.mudar(pedido(id), para),
  };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("resposta na hora", () => {
  it("o cartão muda antes de qualquer resposta e grava a partir da etapa antiga", async () => {
    const t = montar(lista({ a: "novo", b: "novo" }));
    const fim = t.mudar("a", "em_preparo");
    expect(t.etapas()).toEqual({ a: "em_preparo", b: "novo" });
    expect(t.salvando()).toEqual(["a"]);
    expect(t.gravar.mock.calls).toEqual([["a", "novo", "em_preparo"]]);
    t.respostas.a("");
    expect(await fim).toBe("");
    expect(t.etapas()).toEqual({ a: "em_preparo", b: "novo" });
    expect(t.salvando()).toEqual([]);
  });

  it("se falhar, volta para onde estava e devolve o aviso", async () => {
    const t = montar(lista({ a: "pronto" }));
    const fim = t.mudar("a", "cancelado");
    expect(t.etapas()).toEqual({ a: "cancelado" });
    t.respostas.a("Este pedido já foi atualizado.");
    expect(await fim).toBe("Este pedido já foi atualizado.");
    expect(t.etapas()).toEqual({ a: "pronto" });
  });

  it("login vencido: desfaz e deixa a ida para /entrar passar", async () => {
    const t = montar(lista({ a: "novo" }));
    const fim = t.mudar("a", "em_preparo");
    t.quebras.a(new Error("IR PARA /entrar"));
    await expect(fim).rejects.toThrow("/entrar");
    expect(t.etapas()).toEqual({ a: "novo" });
    expect(t.salvando()).toEqual([]);
  });

  it("listas antigas no meio da gravação não fazem o cartão voltar", async () => {
    const t = montar(lista({ a: "novo" }));
    const fim = t.mudar("a", "em_preparo");
    t.tela.receber(lista({ a: "novo", c: "novo" }));
    t.tela.passarTempo(30_000);
    t.respostas.a("");
    await fim;
    t.tela.receber(lista({ a: "em_preparo", c: "novo" }));
    expect(t.historico.every((tela) => JSON.parse(tela).a === "em_preparo")).toBe(true);
    expect(t.etapas()).toEqual({ a: "em_preparo", c: "novo" });
  });

  it("na falha, vale a etapa da última lista: outro aparelho já tinha mudado", async () => {
    const t = montar(lista({ a: "novo" }));
    const fim = t.mudar("a", "em_preparo");
    t.tela.receber(lista({ a: "cancelado" }));
    expect(t.etapas()).toEqual({ a: "em_preparo" });
    t.respostas.a("Este pedido já foi atualizado.");
    await fim;
    expect(t.etapas()).toEqual({ a: "cancelado" });
  });

  it("gravou, mas a lista já trouxe um passo seguinte: vale o da lista", async () => {
    const t = montar(lista({ a: "novo" }));
    const fim = t.mudar("a", "em_preparo");
    t.tela.receber(lista({ a: "pronto" }));
    t.respostas.a("");
    await fim;
    expect(t.etapas()).toEqual({ a: "pronto" });
  });

  it("dois pedidos seguidos: um não espera o outro, e a falha de um não desfaz o outro", async () => {
    const t = montar(lista({ a: "novo", b: "em_preparo" }));
    const [a, b] = [t.mudar("a", "em_preparo"), t.mudar("b", "pronto")];
    expect(t.etapas()).toEqual({ a: "em_preparo", b: "pronto" });
    t.respostas.a("Não consegui salvar. Tente de novo.");
    expect(await a).not.toBe("");
    expect(t.etapas()).toEqual({ a: "novo", b: "pronto" });
    expect(t.salvando()).toEqual(["b"]);
    t.respostas.b("");
    expect(await b).toBe("");
    expect(t.etapas()).toEqual({ a: "novo", b: "pronto" });
  });

  it("o mesmo pedido não é gravado duas vezes ao mesmo tempo", () => {
    const t = montar(lista({ a: "novo" }));
    void t.mudar("a", "em_preparo");
    void t.mudar("a", "pronto");
    expect(t.gravar).toHaveBeenCalledTimes(1);
  });

  it("finalizado agora fica com a hora mais nova", () => {
    const t = montar(lista({ a: "pronto", b: "concluido" }, { atualizado_em: "2026-12-27T12:00:00Z" }));
    void t.mudar("a", "concluido");
    const hora = (id: string) => Date.parse(t.pedido(id).atualizado_em);
    expect(hora("a")).toBeGreaterThan(hora("b"));
  });
});

describe("toque duplo", () => {
  it("os botões ignoram toques por 400 ms depois de uma mudança", () => {
    const t = montar(lista({ a: "novo", b: "novo" }));
    expect(t.tela.aceitaToque()).toBe(true);
    void t.mudar("a", "em_preparo");
    expect(t.tela.aceitaToque()).toBe(false);
    vi.advanceTimersByTime(399);
    expect(t.tela.aceitaToque()).toBe(false);
    vi.advanceTimersByTime(1);
    expect(t.tela.aceitaToque()).toBe(true);
  });

  it("e também quando um cartão volta por falha", async () => {
    const t = montar(lista({ a: "novo" }));
    const fim = t.mudar("a", "em_preparo");
    vi.advanceTimersByTime(1_000);
    t.respostas.a("falhou");
    await fim;
    expect(t.tela.aceitaToque()).toBe(false);
  });
});

it("entregador gravado aparece sem esperar a lista, e null tira", () => {
  const t = montar(lista({ a: "pronto", b: "pronto" }));
  t.tela.trocarEntregador("a", { id: "z", nome: "Zé" });
  expect(t.pedido("a")).toMatchObject({ entregador_id: "z", entregador_nome: "Zé" });
  expect(t.pedido("b").entregador_id).toBeUndefined();
  t.tela.trocarEntregador("a", null);
  expect(t.pedido("a")).toMatchObject({ entregador_id: null, entregador_nome: null });
});
