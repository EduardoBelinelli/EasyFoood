import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GrupoOpcoes } from "@/app/loja/[slug]/grupo-opcoes";
import {
  excluirGrupo,
  salvarFotoOpcao,
  salvarGrupo,
} from "@/app/painel/cardapio/acoes";
import { validarGrupo } from "@/lib/cardapio";
import type { OpcaoCliente } from "@/lib/opcoes";

const LOJA = "10000000-0000-4000-8000-000000000001";
const OUTRA_LOJA = "20000000-0000-4000-8000-000000000002";
const GRUPO = "70000000-0000-4000-8000-000000000009";
const OPCAO = "80000000-0000-4000-8000-000000000011";
const OPCAO_2 = "80000000-0000-4000-8000-000000000012";
const OPCAO_3 = "80000000-0000-4000-8000-000000000013";
const ANTIGA = `${LOJA}/antiga`;

type Resposta = { data?: unknown; error?: { code: string; message: string } };

// Supabase de mentira: anota cada comando em ordem e devolve a próxima resposta.
const { passos, respostas, supabase } = vi.hoisted(() => {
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
    supabase: {
      from: (tabela: string) => pedido(tabela),
      rpc: (funcao: string, valores: unknown) => {
        passos.push([funcao, valores]);
        return pedido(funcao);
      },
      storage: { from: (bucket: string) => pedido(`fotos:${bucket}`) },
    },
  };
});
vi.mock("@/lib/supabase/servidor", () => ({
  criarClienteServidor: async () => supabase,
}));
vi.mock("@/lib/acesso", () => ({ exigirLoja: async () => ({ id: LOJA }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const enviados = (comando: string) =>
  passos.filter(([nome]) => nome === comando).map(([, valor]) => valor);
const apagadas = () => enviados("fotos:produtos.remove");
const jpeg = () =>
  new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2])], "a.jpg", {
    type: "image/jpeg",
  });
const FALHA = { ok: false, erro: "Não consegui salvar. Tente de novo." };
/** "": a resposta se perdeu; com código, o banco recusou. */
const ERROS = ["XX000", ""];
const erro = (code: string) => ({ error: { code, message: "falhou" } });

beforeEach(() => {
  passos.length = 0;
  respostas.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const digitado = (...opcoes: object[]) => ({
  nome: "Adicionais",
  obrigatorio: false,
  maximo: "3",
  opcoes: opcoes.map((opcao) => ({ id: null, nome: "Bacon", preco: "", ...opcao })),
});

describe("descrição da opção", () => {
  it("vai até 200 letras, sem contar os espaços das pontas", () => {
    const letras = "a".repeat(200);
    expect(validarGrupo(digitado({ descricao: ` ${letras} ` }))).toMatchObject({
      ok: true,
      dados: { opcoes: [{ descricao: letras }] },
    });
    expect(validarGrupo(digitado({}, { descricao: `${letras}a` }))).toEqual({
      ok: false,
      erros: { opcoes: [{}, { descricao: "Use no máximo 200 letras." }] },
    });
  });

  it("vazia apaga a gravada; sem ela, o banco nem recebe o campo", () => {
    const resultado = validarGrupo(digitado({ descricao: " " }, {}));
    expect(resultado.ok && resultado.dados.opcoes).toStrictEqual([
      { id: null, nome: "Bacon", preco_centavos: 0, descricao: "" },
      { id: null, nome: "Bacon", preco_centavos: 0 },
    ]);
  });
});

describe("foto da opção", () => {
  it("trocar envia a nova, grava e só então apaga a antiga", async () => {
    respostas.push({ data: { foto_caminho: ANTIGA } });
    expect(await salvarFotoOpcao(OPCAO, jpeg())).toEqual({ ok: true });
    const [caminho] = enviados("fotos:produtos.upload");
    expect(caminho).toMatch(new RegExp(`^${LOJA}/[0-9a-f-]{36}$`));
    expect(passos).toEqual([
      ["opcoes.select", "foto_caminho"],
      ["opcoes.eq", "id", OPCAO],
      ["opcoes.eq", "loja_id", LOJA],
      ["opcoes.single"],
      ["fotos:produtos.upload", caminho, expect.any(Uint8Array), expect.anything()],
      ["opcoes.update", { foto_caminho: caminho }],
      ["opcoes.eq", "id", OPCAO],
      ["opcoes.eq", "loja_id", LOJA],
      ["opcoes.select", "id"],
      ["opcoes.single"],
      ["fotos:produtos.remove", [ANTIGA]],
    ]);
  });

  it("a primeira foto não apaga nada", async () => {
    respostas.push({ data: { foto_caminho: null } });
    expect(await salvarFotoOpcao(OPCAO, jpeg())).toEqual({ ok: true });
    expect(apagadas()).toEqual([]);
  });

  it("remover grava vazio e só depois apaga", async () => {
    respostas.push({ data: { foto_caminho: ANTIGA } });
    expect(await salvarFotoOpcao(OPCAO, null)).toEqual({ ok: true });
    expect(enviados("opcoes.update")).toEqual([{ foto_caminho: null }]);
    expect(passos.at(-1)).toEqual(["fotos:produtos.remove", [ANTIGA]]);
  });

  it.each([
    ["formato falso", new File(["GIF89a"], "a.jpg", { type: "image/jpeg" }), "Use uma foto JPG, PNG ou WebP."],
    ["acima de 2 MB", new File([new Uint8Array(2 * 1024 * 1024 + 1)], "a.jpg"), "Não consegui enviar a foto. Tente de novo."],
    ["foto que não veio", undefined, "Não consegui enviar a foto. Tente de novo."],
  ])("recusa sem tocar em nada: %s", async (_nome, foto, aviso) => {
    expect(await salvarFotoOpcao(OPCAO, foto as never)).toEqual({ ok: false, erro: aviso });
    expect(passos).toEqual([]);
  });

  it("id mal formado nem chega ao banco", async () => {
    expect(await salvarFotoOpcao("abc", jpeg())).toEqual(FALHA);
    expect(passos).toEqual([]);
  });

  it("opção de outra loja: nada é enviado, gravado nem apagado", async () => {
    respostas.push(erro("PGRST116"));
    const comLojaId = salvarFotoOpcao as (...valores: unknown[]) => Promise<unknown>;
    expect(await comLojaId(OPCAO, jpeg(), OUTRA_LOJA)).toEqual(FALHA);
    expect(passos.map(([nome]) => nome)).toEqual([
      "opcoes.select",
      "opcoes.eq",
      "opcoes.eq",
      "opcoes.single",
    ]);
    expect(passos).toContainEqual(["opcoes.eq", "loja_id", LOJA]);
    expect(JSON.stringify(passos)).not.toContain(OUTRA_LOJA);
  });

  it("se o envio falhar, não mexe no banco nem na antiga", async () => {
    respostas.push({ data: { foto_caminho: ANTIGA } }, erro(""));
    expect(await salvarFotoOpcao(OPCAO, jpeg())).toEqual({
      ok: false,
      erro: "Não consegui enviar a foto. Tente de novo.",
    });
    expect(enviados("opcoes.update")).toEqual([]);
    expect(apagadas()).toEqual([]);
  });

  it("se o banco recusar, apaga só a nova", async () => {
    respostas.push({ data: { foto_caminho: ANTIGA } }, {}, erro("PGRST116"));
    expect(await salvarFotoOpcao(OPCAO, jpeg())).toEqual(FALHA);
    expect(apagadas()).toEqual([enviados("fotos:produtos.upload")]);
  });

  it("se a resposta do banco se perder, não apaga nenhuma", async () => {
    respostas.push({ data: { foto_caminho: ANTIGA } }, {}, erro(""));
    expect(await salvarFotoOpcao(OPCAO, jpeg())).toEqual(FALHA);
    expect(apagadas()).toEqual([]);
  });

  it.each(ERROS)("remover com erro %j não apaga", async (code) => {
    respostas.push({ data: { foto_caminho: ANTIGA } }, erro(code));
    expect(await salvarFotoOpcao(OPCAO, null)).toEqual(FALHA);
    expect(apagadas()).toEqual([]);
  });

  it("se apagar a antiga falhar, a troca continua valendo", async () => {
    respostas.push({ data: { foto_caminho: ANTIGA } }, {}, {}, erro("500"));
    expect(await salvarFotoOpcao(OPCAO, jpeg())).toEqual({ ok: true });
    expect(apagadas()).toEqual([[ANTIGA]]);
  });
});

describe("fotos ao salvar e excluir o grupo", () => {
  const gravadas = {
    data: [
      { id: OPCAO, foto_caminho: `${LOJA}/fica` },
      { id: OPCAO_2, foto_caminho: `${LOJA}/sai` },
      { id: OPCAO_3, foto_caminho: null },
    ],
  };

  it("apaga só as fotos das opções removidas, depois do banco", async () => {
    respostas.push(gravadas);
    expect(await salvarGrupo(GRUPO, digitado({ id: OPCAO }))).toEqual({ ok: true });
    // A foto nunca vai para o banco por aqui.
    expect(enviados("salvar_grupo")).toEqual([
      expect.objectContaining({
        p_opcoes: [{ id: OPCAO, nome: "Bacon", preco_centavos: 0 }],
      }),
    ]);
    expect(passos.at(-1)).toEqual(["fotos:produtos.remove", [`${LOJA}/sai`]]);
  });

  it("sem opção removida, ou em grupo novo, não apaga nada", async () => {
    respostas.push(gravadas);
    const todas = digitado({ id: OPCAO }, { id: OPCAO_2 }, { id: OPCAO_3 }, {});
    expect(await salvarGrupo(GRUPO, todas)).toEqual({ ok: true });
    expect(await salvarGrupo(null, digitado({}))).toEqual({ ok: true });
    expect(enviados("salvar_grupo")).toHaveLength(2);
    expect(apagadas()).toEqual([]);
  });

  it.each(ERROS)("salvar com erro %j não apaga", async (code) => {
    respostas.push(gravadas, erro(code));
    expect((await salvarGrupo(GRUPO, digitado({ id: OPCAO }))).ok).toBe(false);
    expect(enviados("salvar_grupo")).toHaveLength(1);
    expect(apagadas()).toEqual([]);
  });

  it("excluir o grupo apaga as fotos dele, depois do banco", async () => {
    respostas.push({ data: { opcoes: gravadas.data } });
    expect(await excluirGrupo(GRUPO)).toEqual({ ok: true });
    expect(passos).toEqual([
      ["grupos_opcoes.select", "opcoes(foto_caminho)"],
      ["grupos_opcoes.eq", "id", GRUPO],
      ["grupos_opcoes.eq", "loja_id", LOJA],
      ["grupos_opcoes.maybeSingle"],
      ["grupos_opcoes.delete"],
      ["grupos_opcoes.eq", "id", GRUPO],
      ["grupos_opcoes.eq", "loja_id", LOJA],
      ["fotos:produtos.remove", [`${LOJA}/fica`, `${LOJA}/sai`]],
    ]);
  });

  it.each(ERROS)("excluir com erro %j não apaga", async (code) => {
    respostas.push({ data: { opcoes: gravadas.data } }, erro(code));
    expect(await excluirGrupo(GRUPO)).toEqual(FALHA);
    expect(enviados("grupos_opcoes.delete")).toHaveLength(1);
    expect(apagadas()).toEqual([]);
  });

  it("se não conseguir ler as fotos, não salva nem exclui", async () => {
    respostas.push(erro("XX000"), erro("XX000"));
    expect((await salvarGrupo(GRUPO, digitado({ id: OPCAO }))).ok).toBe(false);
    expect(await excluirGrupo(GRUPO)).toEqual(FALHA);
    expect(enviados("salvar_grupo")).toEqual([]);
    expect(passos.map(([nome]) => nome)).not.toContain("grupos_opcoes.delete");
  });

  it("se apagar a foto falhar, a ação continua valendo", async () => {
    respostas.push(gravadas, {}, erro("500"));
    expect(await salvarGrupo(GRUPO, digitado({ id: OPCAO }))).toEqual({ ok: true });
    respostas.push({ data: { opcoes: gravadas.data } }, {}, erro("500"));
    expect(await excluirGrupo(GRUPO)).toEqual({ ok: true });
  });
});

describe("grupo na janela do produto", () => {
  const opcao = (id: string, foto: string | null, descricao = ""): OpcaoCliente => ({
    id,
    nome: id,
    descricao,
    preco_centavos: 400,
    foto,
    disponivel: true,
  });
  const tela = (...opcoes: OpcaoCliente[]) => {
    const html = renderToStaticMarkup(
      createElement(GrupoOpcoes, {
        grupo: { id: GRUPO, nome: "Adicionais", minimo: 0, maximo: 3, opcoes },
        escolhidas: [],
        faltando: false,
        aoTocar: () => {},
      }),
    );
    return {
      html,
      fotos: html.match(/<img/g)?.length ?? 0,
      espacos: html.match(/<div aria-hidden="true" style="width:64px;height:64px"/g)?.length ?? 0,
    };
  };

  it("sem nenhuma foto, não reserva espaço", () => {
    expect(tela(opcao("a", null), opcao("b", null))).toMatchObject({ fotos: 0, espacos: 0 });
  });

  it("com algumas, as outras ganham um espaço", () => {
    expect(tela(opcao("a", "http://x.invalid/a"), opcao("b", null))).toMatchObject({
      fotos: 1,
      espacos: 1,
    });
  });

  it("com todas, só fotos, com tamanho fixo e carregadas aos poucos", () => {
    const { html, ...resto } = tela(
      opcao("a", "http://x.invalid/a"),
      opcao("b", "http://x.invalid/b"),
    );
    expect(resto).toEqual({ fotos: 2, espacos: 0 });
    expect(html.match(/<img[^>]*loading="lazy"[^>]*width="64" height="64"/g)).toHaveLength(2);
  });

  it("a descrição só aparece quando existe", () => {
    expect(tela(opcao("a", null)).html).not.toContain("whitespace-pre-line");
    expect(tela(opcao("a", null, "Bem crocante")).html).toContain("Bem crocante");
  });
});
