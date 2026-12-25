import { describe, expect, it } from "vitest";
import { nomeParaSlug, slugValido } from "@/lib/slug";

describe("nomeParaSlug", () => {
  it.each([
    ["Lanchonete do João", "lanchonete-do-joao"],
    ["  Açaí & Cia.  ", "acai-cia"],
    ["X-Tudo 24h!", "x-tudo-24h"],
    ["🍔", ""],
  ])("%s vira %s", (nome, slug) => {
    expect(nomeParaSlug(nome)).toBe(slug);
  });

  it("corta em 40 sem terminar em hífen", () => {
    const slug = nomeParaSlug(`${"a".repeat(39)} ${"b".repeat(20)}`);
    expect(slug).toBe("a".repeat(39));
    expect(nomeParaSlug(`!${"a".repeat(60)}`)).toBe("a".repeat(40));
  });
});

describe("slugValido", () => {
  it.each(["abc", "x-tudo-24h", "a".repeat(40)])("aceita %s", (slug) => {
    expect(slugValido(slug)).toBe(true);
  });
  it.each(["", "ab", "a".repeat(41), "João", "ABC", "a b c", "a/b", "abc\n"])(
    "recusa %j",
    (slug) => {
      expect(slugValido(slug)).toBe(false);
    },
  );
});
