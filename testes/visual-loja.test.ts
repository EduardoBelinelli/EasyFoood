import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LojaCliente } from "@/app/loja/[slug]/loja-cliente";
import { mudarCor, salvarImagem } from "@/app/painel/loja/acoes";
import { CORES } from "@/lib/aparencia";
import {
  categoriaMarcada,
  filtrarCardapio,
  filtrarCategorias,
  TODOS,
  type Filtro,
} from "@/lib/busca";
import type { CardapioCliente, ProdutoCliente } from "@/lib/dados-cliente";

const LOJA = "10000000-0000-4000-8000-000000000001";
const OUTRA_LOJA = "20000000-0000-4000-8000-000000000002";
const BANNER_ANTIGO = `${LOJA}/banner-antigo`;
const LOGO_ANTIGO = `${LOJA}/logo-antigo`;

type Resposta = { error?: { code: string; message: string } };

// Supabase de mentira: anota cada pedido em ordem e devolve a próxima resposta.
const { passos, respostas, loja, supabase } = vi.hoisted(() => {
  const passos: [string, ...unknown[]][] = [];
  const respostas: Resposta[] = [];
  function pedido(alvo: string) {
    const corrente: object = new Proxy(
      {},
      {
        get(_alvo, comando: string) {
          if (comando === "then") {
            const resposta = { data: null, error: null, ...respostas.shift() };
            return (pronto: (r: unknown) => void) => pronto(resposta);
          }
          return (...valores: unknown[]) => {
            passos.push([`${alvo}.${comando}`, ...valores]);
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
    loja: {} as Record<string, string | null>,
    supabase: {
      from: (tabela: string) => pedido(tabela),
      storage: { from: (bucket: string) => pedido(`fotos:${bucket}`) },
    },
  };
});
vi.mock("@/lib/supabase/servidor", () => ({
  criarClienteServidor: async () => supabase,
}));
vi.mock("@/lib/acesso", () => ({ exigirDono: async () => loja }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({}),
  unstable_rethrow: () => {},
}));

const enviados = (comando: string) =>
  passos.filter(([nome]) => nome === comando).map(([, valor]) => valor);
const jpeg = () =>
  new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2])], "a.jpg", {
    type: "image/jpeg",
  });
const FALHA = { ok: false, erro: "Não consegui salvar. Tente de novo." };

beforeEach(() => {
  passos.length = 0;
  respostas.length = 0;
  Object.assign(loja, {
    id: LOJA,
    banner_caminho: BANNER_ANTIGO,
    logo_caminho: LOGO_ANTIGO,
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("imagem da loja", () => {
  it.each([
    ["banner", BANNER_ANTIGO],
    ["logo", LOGO_ANTIGO],
  ] as const)("trocar o %s apaga só o antigo, e por último", async (qual, antiga) => {
    expect(await salvarImagem(qual, jpeg())).toEqual({ ok: true });
    const [caminho] = enviados("fotos:produtos.upload");
    expect(caminho).toMatch(new RegExp(`^${LOJA}/[0-9a-f-]{36}$`));
    expect(passos).toEqual([
      ["fotos:produtos.upload", caminho, expect.any(Uint8Array), expect.anything()],
      ["lojas.update", { [`${qual}_caminho`]: caminho }],
      ["lojas.eq", "id", LOJA],
      ["lojas.select", "id"],
      ["lojas.single"],
      ["fotos:produtos.remove", [antiga]],
    ]);
  });

  it("a primeira imagem não apaga nada", async () => {
    loja.banner_caminho = null;
    expect(await salvarImagem("banner", jpeg())).toEqual({ ok: true });
    expect(enviados("fotos:produtos.remove")).toEqual([]);
  });

  it("recusa outro formato mesmo com o tipo trocado", async () => {
    const gif = new File(["GIF89a"], "a.jpg", { type: "image/jpeg" });
    expect(await salvarImagem("logo", gif)).toEqual({
      ok: false,
      erro: "Use uma foto JPG, PNG ou WebP.",
    });
    expect(passos).toEqual([]);
  });

  it("recusa mais de 2 MB", async () => {
    const grande = new File([new Uint8Array(2 * 1024 * 1024 + 1)], "a.jpg");
    expect(await salvarImagem("banner", grande)).toEqual({
      ok: false,
      erro: "Não consegui enviar a foto. Tente de novo.",
    });
    expect(passos).toEqual([]);
  });

  it("ignora o loja_id mandado de fora", async () => {
    const foto = Object.assign(jpeg(), { loja_id: OUTRA_LOJA });
    const comLojaId = salvarImagem as (...valores: unknown[]) => Promise<unknown>;
    expect(await comLojaId("logo", foto, OUTRA_LOJA)).toEqual({ ok: true });
    expect(JSON.stringify(passos)).not.toContain(OUTRA_LOJA);
    expect(passos).toContainEqual(["lojas.eq", "id", LOJA]);
  });

  it.each(["cor", "dono_id", "", null, {}])(
    "só mexe no banner e no logo: %j",
    async (qual) => {
      expect(await salvarImagem(qual as never, null)).toEqual(FALHA);
      expect(passos).toEqual([]);
    },
  );

  it("foto que não veio não é o mesmo que remover", async () => {
    expect((await salvarImagem("logo", undefined as never)).ok).toBe(false);
    expect(passos).toEqual([]);
  });

  it("se o envio falhar, não mexe no banco nem na antiga", async () => {
    respostas.push({ error: { code: "", message: "sem rede" } });
    expect(await salvarImagem("banner", jpeg())).toEqual({
      ok: false,
      erro: "Não consegui enviar a foto. Tente de novo.",
    });
    expect(passos.map(([nome]) => nome)).toEqual(["fotos:produtos.upload"]);
  });

  it("se o banco recusar, apaga só a nova", async () => {
    respostas.push({}, { error: { code: "PGRST116", message: "nenhuma linha" } });
    expect(await salvarImagem("banner", jpeg())).toEqual(FALHA);
    expect(enviados("fotos:produtos.remove")).toEqual([
      enviados("fotos:produtos.upload"),
    ]);
  });

  it("se a resposta do banco se perder, não apaga nenhuma", async () => {
    respostas.push({}, { error: { code: "", message: "fetch failed" } });
    expect(await salvarImagem("banner", jpeg())).toEqual(FALHA);
    expect(enviados("fotos:produtos.remove")).toEqual([]);
  });

  it("remover grava vazio e só depois apaga", async () => {
    expect(await salvarImagem("logo", null)).toEqual({ ok: true });
    expect(passos).toEqual([
      ["lojas.update", { logo_caminho: null }],
      ["lojas.eq", "id", LOJA],
      ["lojas.select", "id"],
      ["lojas.single"],
      ["fotos:produtos.remove", [LOGO_ANTIGO]],
    ]);
  });

  it.each(["XX000", ""])("remover com erro %j não apaga", async (code) => {
    respostas.push({ error: { code, message: "falhou" } });
    expect(await salvarImagem("logo", null)).toEqual(FALHA);
    expect(enviados("fotos:produtos.remove")).toEqual([]);
  });
});

describe("cor da loja", () => {
  it("grava só na loja do login", async () => {
    expect(await mudarCor("azul")).toEqual({ ok: true });
    expect(enviados("lojas.update")).toEqual([{ cor: "azul" }]);
    expect(passos).toContainEqual(["lojas.eq", "id", LOJA]);
  });

  it.each(["dourado", "#C81E1E", "Azul", "", "toString", null, ["azul"]])(
    "recusa a cor fora da lista: %j",
    async (cor) => {
      expect(await mudarCor(cor as never)).toEqual(FALHA);
      expect(passos).toEqual([]);
    },
  );

  it("recusa do banco vira aviso", async () => {
    respostas.push({ error: { code: "23514", message: "segredo" } });
    expect(await mudarCor("azul")).toEqual(FALHA);
  });
});

const produto = (nome: string, descricao = ""): ProdutoCliente => ({
  id: nome,
  nome,
  descricao,
  preco_centavos: 1000,
  disponivel: true,
  foto: null,
  grupos: [],
});
const categorias = [
  {
    id: "1",
    nome: "Lanches",
    produtos: [
      produto("X-Salada"),
      produto("Pão na Chapa", "Manteiga e requeijão"),
    ],
  },
  { id: "2", nome: "Bebidas", produtos: [produto("Açaí")] },
];

describe("busca", () => {
  const achados = (busca: string) =>
    filtrarCategorias(categorias, busca).map(({ nome, produtos }) => [
      nome,
      ...produtos.map((achado) => achado.nome),
    ]);

  it.each(["PAO", "pão", " Pão na ", "REQUEIJAO", "requeijão"])(
    "não diferencia acento nem maiúscula, no nome e na descrição: %j",
    (busca) => {
      expect(achados(busca)).toEqual([["Lanches", "Pão na Chapa"]]);
    },
  );

  it("esconde a categoria sem resultado", () => {
    expect(achados("acai")).toEqual([["Bebidas", "Açaí"]]);
    // O nome da categoria não conta.
    expect(achados("bebidas")).toEqual([]);
  });

  it("vazia mostra tudo; sem resultado, nada", () => {
    expect(filtrarCategorias(categorias, "  ")).toBe(categorias);
    expect(achados("pizza")).toEqual([]);
  });
});

describe("filtro de categorias", () => {
  // Nome repetido: só o id diferencia.
  const cardapio = [
    ...categorias,
    { id: "3", nome: "Lanches", produtos: [produto("Misto")] },
  ];
  const ver = (filtro: Filtro) => ({
    marcada: categoriaMarcada(cardapio, filtro),
    ids: filtrarCardapio(cardapio, filtro).map(({ id }) => id),
  });

  it("Todos mostra o cardápio inteiro", () => {
    expect(ver(TODOS)).toEqual({ marcada: null, ids: ["1", "2", "3"] });
  });

  it("uma categoria mostra só ela, com todos os produtos; trocar vale na hora", () => {
    expect(ver({ categoria: "1" })).toEqual({ marcada: "1", ids: ["1"] });
    expect(filtrarCardapio(cardapio, { categoria: "1" })[0]).toBe(cardapio[0]);
    expect(ver({ categoria: "3" })).toEqual({ marcada: "3", ids: ["3"] });
  });

  it("a busca volta para Todos e procura no cardápio inteiro", () => {
    expect(ver({ busca: "acai" })).toEqual({ marcada: null, ids: ["2"] });
    expect(ver({ busca: "pizza" })).toEqual({ marcada: null, ids: [] });
  });

  it("categoria que saiu do cardápio volta para Todos", () => {
    expect(ver({ categoria: "9" })).toEqual(ver(TODOS));
  });
});

describe("cardápio na tela", () => {
  const tela = (mudanca: Partial<CardapioCliente> = {}) =>
    renderToStaticMarkup(
      createElement(LojaCliente, {
        cardapio: {
          nome: "água na Boca",
          slug: "agua-na-boca",
          telefone: "",
          endereco: "",
          logo: null,
          banner: null,
          cor: "laranja",
          aberta: true,
          aceitaEntrega: false,
          pedidoMinimoCentavos: 0,
          bairros: [],
          categorias,
          ...mudanca,
        },
      }),
    );

  it("abre em Todos, com um botão por categoria e nenhum link de rolagem", () => {
    const html = tela();
    const botoes = html.matchAll(
      /<button type="button" aria-pressed="(\w+)"[^>]*><span[^>]*>([^<]*)</g,
    );
    expect([...botoes].map(([, marcado, nome]) => [nome, marcado])).toEqual([
      ["Todos", "true"],
      ["Lanches", "false"],
      ["Bebidas", "false"],
    ]);
    expect(html).not.toContain("#categoria");
    for (const texto of [">Lanches</h2>", ">Bebidas</h2>", "X-Salada", "Açaí"]) {
      expect(html).toContain(texto);
    }
  });

  it("sem banner e sem logo, mostra a primeira letra e nenhuma imagem", () => {
    const html = tela();
    expect(html).not.toContain("<img");
    expect(html).toMatch(/<div aria-hidden="true"[^>]*>Á<\/div>/);
    expect(html).toContain("Aberta");
    expect(html).not.toContain("Mais informações");
  });

  it("com banner e logo, usa as duas imagens", () => {
    const html = tela({
      banner: "http://x.invalid/banner",
      logo: "http://x.invalid/logo",
      endereco: "Rua A, 10",
    });
    expect(html).toMatch(/<img[^>]*src="http:\/\/x\.invalid\/banner"/);
    expect(html).toMatch(/<img[^>]*src="http:\/\/x\.invalid\/logo"/);
    expect(html).not.toMatch(/>Á<\/div>/);
    expect(html).toContain("Rua A, 10");
    expect(html).toContain("Mais informações");
  });

  it.each(Object.entries(CORES))("a cor %s vale para a página toda", (cor, hexa) => {
    expect(tela({ cor: cor as never })).toMatch(
      new RegExp(`^(<link[^>]*>)*<div style="--color-destaque:${hexa}"`),
    );
  });

  it("carrinho ao lado começa vazio; loja fechada avisa", () => {
    expect(tela()).toContain("Seu carrinho está vazio.");
    const fechada = tela({ aberta: false });
    expect(fechada).toContain("Fechada");
    expect(fechada).toContain("Estamos fechados agora.");
  });
});
