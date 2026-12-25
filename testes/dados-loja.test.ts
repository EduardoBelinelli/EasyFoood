import { describe, expect, it } from "vitest";
import { validarDadosLoja, type DigitadoLoja } from "@/lib/dados-loja";

const certo: DigitadoLoja = {
  nome: " Lanchonete do João ",
  slug: "lanchonete-do-joao",
  telefone: "(11) 91234-5678",
  endereco: "Rua A, 10",
  aceitaEntrega: true,
  taxaEntrega: "R$ 5,00",
};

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
        slug: "lanchonete-do-joao",
        telefone: "(11) 91234-5678",
        endereco: "Rua A, 10",
        aceita_entrega: true,
        taxa_entrega_centavos: 500,
      },
    });
  });

  it("telefone e endereço podem ficar vazios", () => {
    expect(errosDe({ telefone: "", endereco: "" })).toEqual([]);
  });

  it.each<[string, Partial<DigitadoLoja>]>([
    ["nome", { nome: "   " }],
    ["nome", { nome: "a".repeat(81) }],
    ["slug", { slug: "Com Espaço" }],
    ["slug", { slug: "ab" }],
    ["telefone", { telefone: "1234" }],
    ["telefone", { telefone: "11 91234-5678 ramal" }],
    ["endereco", { endereco: "a".repeat(201) }],
    ["taxaEntrega", { taxaEntrega: "" }],
    ["taxaEntrega", { taxaEntrega: "-1" }],
  ])("aponta erro em %s: %j", (campo, mudanca) => {
    expect(errosDe(mudanca)).toEqual([campo]);
  });

  it("sem entrega, ignora a taxa digitada e grava zero", () => {
    const resultado = validarDadosLoja({
      ...certo,
      aceitaEntrega: false,
      taxaEntrega: "abc",
    });
    expect(resultado).toMatchObject({
      ok: true,
      dados: { aceita_entrega: false, taxa_entrega_centavos: 0 },
    });
  });

  it("não quebra com dados de tipo errado", () => {
    expect(validarDadosLoja(null).ok).toBe(false);
    expect(validarDadosLoja({ nome: 5, slug: {} } as never).ok).toBe(false);
  });
});
