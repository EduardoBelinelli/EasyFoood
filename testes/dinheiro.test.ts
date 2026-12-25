import { describe, expect, it } from "vitest";
import { centavosParaTexto, textoParaCentavos } from "@/lib/dinheiro";

describe("centavosParaTexto", () => {
  it.each([
    [1250, "R$ 12,50"],
    [0, "R$ 0,00"],
    [5, "R$ 0,05"],
    [123456, "R$ 1.234,56"],
  ])("%i vira %s", (centavos, texto) => {
    expect(centavosParaTexto(centavos)).toBe(texto);
  });
});

describe("textoParaCentavos", () => {
  it.each([
    ["12,5", 1250],
    ["12.50", 1250],
    ["R$ 1.234,56", 123456],
    ["R$12,50", 1250],
    ["1.234", 123400],
    ["1234,56", 123456],
    ["7", 700],
    ["0", 0],
    ["0,29", 29],
    [" 19,99 ", 1999],
  ])("%s vira %i", (texto, centavos) => {
    expect(textoParaCentavos(texto)).toBe(centavos);
  });

  it.each(["", "   ", "R$", "abc", "12a", "-5", "R$ -5,00", "1,234", "1.2.3", "0.500", "99999999999"])(
    "recusa %j",
    (texto) => {
      expect(textoParaCentavos(texto)).toBeNull();
    },
  );

  it("lê de volta o que ela mesma escreve", () => {
    for (const centavos of [0, 1, 99, 100, 1250, 123456, 99_999_999]) {
      expect(textoParaCentavos(centavosParaTexto(centavos))).toBe(centavos);
    }
  });
});
