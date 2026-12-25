import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  excluirCategoria,
  excluirProduto,
  moverCategoria,
  mudarDisponivel,
  salvarCategoria,
  salvarProduto,
} from "@/app/painel/cardapio/acoes";
import { validarCategoria, validarProduto } from "@/lib/cardapio";
import { tipoDaFoto } from "@/lib/foto";

const LOJA = "10000000-0000-4000-8000-000000000001";
const OUTRA_LOJA = "20000000-0000-4000-8000-000000000002";
const CATEGORIA = "30000000-0000-4000-8000-000000000003";
const CATEGORIA_2 = "30000000-0000-4000-8000-000000000004";
const PRODUTO = "40000000-0000-4000-8000-000000000005";
const FOTO_ANTIGA = `${LOJA}/antiga`;

type Resposta = { data?: unknown; error?: { code?: string; message: string } };

// Supabase de mentira: anota cada pedido em ordem e devolve a próxima resposta.
const { passos, respostas, supabase } = vi.hoisted(() => {
  const passos: { alvo: string; chamadas: [string, ...unknown[]][] }[] = [];
  const respostas: Resposta[] = [];
  function pedido(alvo: string) {
    const passo = { alvo, chamadas: [] as [string, ...unknown[]][] };
    passos.push(passo);
    const corrente: object = new Proxy(
      {},
      {
        get(_alvo, nome: string) {
          if (nome === "then") {
            const resposta = { data: null, error: null, ...respostas.shift() };
            return (pronto: (r: unknown) => void) => pronto(resposta);
          }
          return (...valores: unknown[]) => {
            passo.chamadas.push([nome, ...valores]);
            return corrente;
          };
        },
      },
    );
    return corrente;
  }
  return {
    passos,
    respostas,
    supabase: {
      from: (tabela: string) => pedido(tabela),
      storage: { from: (bucket: string) => pedido(`fotos:${bucket}`) },
    },
  };
});
vi.mock("@/lib/supabase/servidor", () => ({
  criarClienteServidor: async () => supabase,
}));
vi.mock("@/lib/acesso", () => ({ exigirLoja: async () => ({ id: LOJA }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

/** O que foi passado para um comando, como insert ou upload, na ordem. */
const enviados = (comando: string) =>
  passos.flatMap(({ chamadas }) =>
    chamadas.filter(([nome]) => nome === comando).map(([, valor]) => valor),
  );
const filtros = (passo: number) =>
  passos[passo].chamadas.filter(([nome]) => nome === "eq").map(([, ...eq]) => eq);

const certo = {
  nome: " X-Burger ",
  descricao: "",
  preco: "12,50",
  categoriaId: CATEGORIA,
};
const jpeg = () =>
  new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2])], "a.jpg", {
    type: "image/jpeg",
  });

beforeEach(() => {
  passos.length = 0;
  respostas.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("validarCategoria", () => {
  it("tira os espaços das pontas", () => {
    expect(validarCategoria(" Lanches ")).toEqual({ ok: true, nome: "Lanches" });
  });
  it.each([["   "], ["a".repeat(81)], [null], [5]])("recusa %j", (nome) => {
    expect(validarCategoria(nome).ok).toBe(false);
  });
});

describe("validarProduto", () => {
  it("devolve os dados prontos para o banco", () => {
    expect(validarProduto(certo)).toEqual({
      ok: true,
      dados: {
        nome: "X-Burger",
        descricao: "",
        preco_centavos: 1250,
        categoria_id: CATEGORIA,
      },
    });
  });

  it("aceita os tamanhos máximos", () => {
    const limite = { nome: "a".repeat(80), descricao: "a".repeat(300) };
    expect(validarProduto({ ...certo, ...limite }).ok).toBe(true);
  });

  it.each([
    ["nome", { nome: "  " }],
    ["nome", { nome: "a".repeat(81) }],
    ["descricao", { descricao: "a".repeat(301) }],
    ["categoriaId", { categoriaId: "" }],
    ["categoriaId", { categoriaId: "abc" }],
  ])("aponta erro em %s: %j", (campo, mudanca) => {
    const resultado = validarProduto({ ...certo, ...mudanca });
    expect(resultado.ok ? [] : Object.keys(resultado.erros)).toEqual([campo]);
  });

  it.each(["", "0", "0,00", "-5", "abc"])("recusa o preço %j", (preco) => {
    expect(validarProduto({ ...certo, preco })).toEqual({
      ok: false,
      erros: { preco: "Digite um preço válido, como 12,50." },
    });
  });

  it("não quebra com dados de tipo errado", () => {
    expect(validarProduto(null).ok).toBe(false);
    expect(validarProduto({ nome: 5, categoriaId: {} } as never).ok).toBe(false);
  });
});

it("tipoDaFoto olha o conteúdo do arquivo", () => {
  const bytes = (texto: string) =>
    Uint8Array.from(texto, (letra) => letra.charCodeAt(0));
  expect(tipoDaFoto(bytes("\xff\xd8\xff\xe0"))).toBe("image/jpeg");
  expect(tipoDaFoto(bytes("\x89PNG\r\n\x1a\n"))).toBe("image/png");
  expect(tipoDaFoto(bytes("RIFF1234WEBPVP8 "))).toBe("image/webp");
  expect(tipoDaFoto(bytes("GIF89a"))).toBeNull();
  expect(tipoDaFoto(bytes(""))).toBeNull();
});

describe("loja_id vem do login", () => {
  it("ignora o loja_id mandado junto com o produto", async () => {
    const digitado = { ...certo, loja_id: OUTRA_LOJA, lojaId: OUTRA_LOJA };
    expect(await salvarProduto(null, digitado, null)).toEqual({ ok: true });
    expect(enviados("insert")).toEqual([
      {
        nome: "X-Burger",
        descricao: "",
        preco_centavos: 1250,
        categoria_id: CATEGORIA,
        loja_id: LOJA,
      },
    ]);
  });

  it("categoria nova entra na loja do login, no fim da lista", async () => {
    respostas.push({ data: { ordem: 4 } });
    expect(await salvarCategoria(null, "Bebidas")).toEqual({ ok: true });
    expect(enviados("insert")).toEqual([
      { nome: "Bebidas", ordem: 5, loja_id: LOJA },
    ]);
  });

  it.each([
    ["salvarProduto", () => salvarProduto(PRODUTO, certo, null), PRODUTO],
    ["mudarDisponivel", () => mudarDisponivel(PRODUTO, false), PRODUTO],
    ["excluirProduto", () => excluirProduto(PRODUTO), PRODUTO],
    ["salvarCategoria", () => salvarCategoria(CATEGORIA, "Doces"), CATEGORIA],
    ["excluirCategoria", () => excluirCategoria(CATEGORIA), CATEGORIA],
  ])("%s só alcança a loja do login", async (_nome, acao, id) => {
    expect(await acao()).toEqual({ ok: true });
    expect(filtros(0)).toEqual([
      ["id", id],
      ["loja_id", LOJA],
    ]);
  });
});

describe("categorias", () => {
  it.each(["23503", "23001"])("com produtos não é excluída (%s)", async (code) => {
    respostas.push({ error: { code, message: "produtos_categoria_fkey" } });
    expect(await excluirCategoria(CATEGORIA)).toEqual({
      ok: false,
      erro: "Mova ou exclua os produtos desta categoria primeiro.",
    });
  });

  it("subir troca de lugar com a de cima", async () => {
    respostas.push({
      data: [
        { id: CATEGORIA, ordem: 0 },
        { id: CATEGORIA_2, ordem: 1 },
      ],
    });
    expect(await moverCategoria(CATEGORIA_2, "subir")).toEqual({ ok: true });
    expect(enviados("update")).toEqual([{ ordem: 0 }, { ordem: 1 }]);
    expect(filtros(1)).toEqual([["id", CATEGORIA_2], ["loja_id", LOJA]]);
    expect(filtros(2)).toEqual([["id", CATEGORIA], ["loja_id", LOJA]]);
  });

  it("a primeira não sobe", async () => {
    respostas.push({ data: [{ id: CATEGORIA, ordem: 0 }] });
    expect(await moverCategoria(CATEGORIA, "subir")).toEqual({ ok: true });
    expect(enviados("update")).toEqual([]);
  });
});

describe("foto", () => {
  it("se o envio falhar, avisa no campo e não mexe no banco nem na foto antiga", async () => {
    respostas.push(
      { data: { foto_caminho: FOTO_ANTIGA } },
      { error: { message: "sem rede" } },
    );
    expect(await salvarProduto(PRODUTO, certo, jpeg())).toEqual({
      ok: false,
      erros: { foto: "Não consegui enviar a foto. Tente de novo." },
    });
    expect(enviados("update")).toEqual([]);
    expect(enviados("remove")).toEqual([]);
  });

  it("recusa outro formato mesmo com o tipo trocado", async () => {
    const gif = new File(["GIF89a"], "a.jpg", { type: "image/jpeg" });
    expect(await salvarProduto(null, certo, gif)).toEqual({
      ok: false,
      erros: { foto: "Use uma foto JPG, PNG ou WebP." },
    });
    expect(passos).toEqual([]);
  });

  it("recusa mais de 2 MB", async () => {
    const grande = new File([new Uint8Array(2 * 1024 * 1024 + 1)], "a.jpg");
    expect((await salvarProduto(null, certo, grande)).ok).toBe(false);
    expect(passos).toEqual([]);
  });

  it("ao trocar, grava só o caminho e apaga a antiga por último", async () => {
    respostas.push({ data: { foto_caminho: FOTO_ANTIGA } });
    expect(await salvarProduto(PRODUTO, certo, jpeg())).toEqual({ ok: true });

    const [caminho] = enviados("upload");
    expect(caminho).toMatch(new RegExp(`^${LOJA}/[0-9a-f-]{36}$`));
    expect(enviados("update")).toEqual([
      expect.objectContaining({ foto_caminho: caminho }),
    ]);
    expect(passos.map(({ alvo }) => alvo)).toEqual([
      "produtos",
      "fotos:produtos",
      "produtos",
      "fotos:produtos",
    ]);
    expect(enviados("remove")).toEqual([[FOTO_ANTIGA]]);
  });

  it("se o banco recusar, apaga só a foto nova", async () => {
    respostas.push(
      { data: { foto_caminho: FOTO_ANTIGA } },
      {},
      { error: { code: "PGRST116", message: "nenhuma linha" } },
    );
    expect((await salvarProduto(PRODUTO, certo, jpeg())).ok).toBe(false);
    expect(enviados("remove")).toEqual([enviados("upload")]);
  });

  it("se a resposta do banco se perder, não apaga nenhuma foto", async () => {
    respostas.push(
      { data: { foto_caminho: FOTO_ANTIGA } },
      {},
      { error: { code: "", message: "fetch failed" } },
    );
    expect((await salvarProduto(PRODUTO, certo, jpeg())).ok).toBe(false);
    expect(enviados("remove")).toEqual([]);
  });

  it("ao excluir o produto, só apaga a foto se o banco confirmar", async () => {
    respostas.push({ error: { code: "XX000", message: "falhou" } });
    expect((await excluirProduto(PRODUTO)).ok).toBe(false);
    expect(enviados("remove")).toEqual([]);

    respostas.push({ data: { foto_caminho: FOTO_ANTIGA } });
    expect(await excluirProduto(PRODUTO)).toEqual({ ok: true });
    expect(enviados("remove")).toEqual([[FOTO_ANTIGA]]);
  });
});
