import { describe, expect, it } from "vitest";
import {
  agruparEscolhas,
  conferirEscolhas,
  escolhasQueValem,
  faltaOpcao,
  grupoSemEscolha,
  menorPreco,
  regraDoGrupo,
  textoEscolha,
  tocarOpcao,
  type GrupoCliente,
} from "@/lib/opcoes";

/** Opções como "a:400" ou "b:0:x" (esgotada). */
const grupo = (minimo: number, maximo: number, ...opcoes: string[]): GrupoCliente => ({
  id: opcoes.join(),
  nome: `Grupo ${opcoes[0]}`,
  minimo,
  maximo,
  opcoes: opcoes.map((texto) => {
    const [id, preco, esgotada] = texto.split(":");
    return {
      id,
      nome: id.toUpperCase(),
      preco_centavos: Number(preco),
      disponivel: !esgotada,
    };
  }),
});

it.each([
  [1, 1, "Obrigatório, escolhe 1"],
  [1, 3, "Obrigatório, até 3"],
  [0, 1, "Opcional, escolhe 1"],
  [0, 3, "Opcional, até 3"],
])("regra de mínimo %i e máximo %i: %s", (minimo, maximo, texto) => {
  expect(regraDoGrupo({ minimo, maximo })).toBe(texto);
});

it.each([
  [1, "Escolha 1 opção"],
  [2, "Escolha até 2 opções"],
  [20, "Escolha até 20 opções"],
])("máximo %i, para o cliente: %s", (maximo, texto) => {
  expect(textoEscolha(maximo)).toBe(texto);
});

describe("tocar numa opção", () => {
  it("máximo 1: escolher outra troca só a do mesmo grupo", () => {
    expect(tocarOpcao(grupo(1, 1, "a:0", "b:0"), ["z", "a"], "b")).toEqual(["z", "b"]);
  });

  it("máximo 1: tocar de novo desmarca só se for opcional", () => {
    expect(tocarOpcao(grupo(0, 1, "a:0", "b:0"), ["a"], "a")).toEqual([]);
    expect(tocarOpcao(grupo(1, 1, "a:0", "b:0"), ["a"], "a")).toEqual(["a"]);
  });

  it("acima de 1: no limite as outras não entram, e desmarcar abre vaga", () => {
    const g = grupo(1, 2, "a:0", "b:0", "c:0");
    expect(tocarOpcao(g, ["a"], "b")).toEqual(["a", "b"]);
    expect(tocarOpcao(g, ["a", "b"], "c")).toEqual(["a", "b"]);
    expect(tocarOpcao(g, ["a", "b"], "a")).toEqual(["b"]);
  });

  it("esgotada ou de outro grupo não entra", () => {
    const g = grupo(0, 2, "a:0", "b:0:x");
    expect(tocarOpcao(g, ["a"], "b")).toEqual(["a"]);
    expect(tocarOpcao(g, ["a"], "z")).toEqual(["a"]);
  });
});

it("acha o primeiro grupo obrigatório sem escolha", () => {
  const grupos = [grupo(0, 1, "a:0"), grupo(1, 1, "b:0"), grupo(1, 2, "c:0")];
  expect(grupoSemEscolha(grupos, ["a"])).toBe(grupos[1]);
  expect(grupoSemEscolha(grupos, ["b"])).toBe(grupos[2]);
  expect(grupoSemEscolha(grupos, ["c", "b"])).toBeUndefined();
});

it("ao editar, só volta marcado o que ainda vale", () => {
  const grupos = [grupo(0, 2, "a:0", "b:0:x"), grupo(1, 1, "c:0", "d:0")];
  expect(escolhasQueValem(grupos, ["d", "b", "a", "z"])).toEqual(["a", "d"]);
  expect(escolhasQueValem(grupos, ["c", "d"])).toEqual([]);
});

it("confere e soma, na ordem do cardápio", () => {
  const grupos = [grupo(1, 1, "a:0"), grupo(0, 2, "b:400", "c:350")];
  expect(conferirEscolhas(grupos, ["c", "a", "b"])).toEqual({
    adicional: 750,
    validas: true,
    escolhas: [
      { grupo: "Grupo a:0", nome: "A", preco_centavos: 0 },
      { grupo: "Grupo b:400", nome: "B", preco_centavos: 400 },
      { grupo: "Grupo b:400", nome: "C", preco_centavos: 350 },
    ],
  });
  expect(conferirEscolhas(grupos, ["b"]).validas).toBe(false);
  expect(conferirEscolhas([], [])).toEqual({ adicional: 0, validas: true, escolhas: [] });
});

describe("esgotado por falta de opção", () => {
  it.each([
    [true, grupo(1, 1, "a:0:x", "b:0:x")],
    [true, grupo(1, 1)],
    [false, grupo(1, 1, "a:0:x", "b:0")],
    [false, grupo(0, 1, "a:0:x")],
  ])("%s: %#", (esperado, g) => {
    expect(faltaOpcao([grupo(0, 1, "z:0"), g])).toBe(esperado);
  });
});

describe("menor preço possível", () => {
  it.each([
    ["sem grupo", 1000, []],
    ["só opcional pago", 1000, [grupo(0, 1, "a:500")]],
    ["obrigatório com opção grátis", 1000, [grupo(1, 1, "a:0", "b:500")]],
    ["obrigatório pago", 1300, [grupo(1, 2, "a:500", "b:300")]],
    ["a grátis esgotou", 1500, [grupo(1, 1, "a:0:x", "b:500")]],
    ["dois obrigatórios pagos", 1700, [grupo(1, 1, "a:500"), grupo(1, 1, "b:200")]],
    ["tudo esgotado", 1000, [grupo(1, 1, "a:500:x")]],
  ])("%s: %i", (_nome, esperado, grupos) => {
    expect(menorPreco(1000, grupos)).toBe(esperado);
  });
});

it("agrupa as escolhas por grupo", () => {
  expect(
    agruparEscolhas([
      { grupo: "Ponto", nome: "Ao ponto" },
      { grupo: "Adicionais", nome: "Bacon" },
      { grupo: "Adicionais", nome: "Queijo" },
    ]),
  ).toEqual([
    { grupo: "Ponto", nomes: "Ao ponto" },
    { grupo: "Adicionais", nomes: "Bacon, Queijo" },
  ]);
  expect(agruparEscolhas([])).toEqual([]);
});
