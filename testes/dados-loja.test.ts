import { describe, expect, it } from "vitest";
import { validarDadosLoja, type DigitadoLoja } from "@/lib/dados-loja";

const certo: DigitadoLoja = {
  nome: " Lanchonete do João ",
  telefone: "(11) 91234-5678",
  ...{ cep: "01001-000", numero: " 10 ", rua: "", bairro: "" },
  aceitaEntrega: true,
  pedidoMinimo: "R$ 20,00",
};

const endereco = { cep: "01001000", numero: "10", rua: "", bairro: "" };

function errosDe(mudanca: Partial<DigitadoLoja>) {
  const resultado = validarDadosLoja({ ...certo, ...mudanca });
  return resultado.ok ? [] : Object.keys(resultado.erros);
}

describe("validarDadosLoja", () => {
  it("devolve os dados prontos para o banco", () => {
    expect(validarDadosLoja(certo)).toEqual({
      ok: true,
      dados: {
        nome: "Lanchonete do João",
        telefone: "(11) 91234-5678",
        aceita_entrega: true,
        pedido_minimo_centavos: 2000,
      },
      endereco,
    });
  });

  it("endereço do cardápio enviado junto é ignorado, certo ou errado", () => {
    for (const slug of ["outro-endereco", "Com Espaço", 5]) {
      const forjado = { ...certo, slug };
      expect(validarDadosLoja(forjado)).toEqual(validarDadosLoja(certo));
    }
  });

  it("telefone e endereço podem ficar vazios", () => {
    expect(errosDe({ telefone: "", cep: "", numero: "" })).toEqual([]);
  });

  it.each<[string, Partial<DigitadoLoja>]>([
    ["nome", { nome: "   " }],
    ["nome", { nome: "a".repeat(81) }],
    ["telefone", { telefone: "1234" }],
    ["telefone", { telefone: "11 91234-5678 ramal" }],
    ["cep", { cep: "0100-000" }],
    ["cep", { cep: "01001-000a" }],
    ["numero", { numero: " " }],
    ["numero", { numero: "a".repeat(21) }],
    ["rua", { rua: "a".repeat(121) }],
    ["bairro", { bairro: "a".repeat(61) }],
    ["pedidoMinimo", { pedidoMinimo: "abc" }],
    ["pedidoMinimo", { pedidoMinimo: "-1" }],
  ])("aponta erro em %s: %j", (campo, mudanca) => {
    expect(errosDe(mudanca)).toEqual([campo]);
  });

  it.each(["", " ", "0", "R$ 0,00"])("pedido mínimo %j é sem mínimo", (pedidoMinimo) => {
    expect(validarDadosLoja({ ...certo, pedidoMinimo })).toMatchObject({
      ok: true,
      dados: { pedido_minimo_centavos: 0 },
    });
  });

  it("sem entrega, ignora o mínimo digitado e não mexe no que está gravado", () => {
    const resultado = validarDadosLoja({
      ...certo,
      aceitaEntrega: false,
      pedidoMinimo: "abc",
    });
    expect(resultado).toEqual({
      ok: true,
      dados: {
        nome: "Lanchonete do João",
        telefone: "(11) 91234-5678",
        aceita_entrega: false,
      },
      endereco,
    });
  });

  it("não quebra com dados de tipo errado", () => {
    expect(validarDadosLoja(null).ok).toBe(false);
    expect(validarDadosLoja({ nome: 5, slug: {} } as never).ok).toBe(false);
  });
});
