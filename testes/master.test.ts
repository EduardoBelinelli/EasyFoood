import { AuthApiError, AuthRetryableFetchError } from "@supabase/supabase-js";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PaginaEntrar from "@/app/entrar/page";
import * as acoes from "@/app/master/acoes";
import { Contas } from "@/app/master/contas";
import { FormularioConta } from "@/app/master/formulario-conta";
import LayoutMaster from "@/app/master/layout";
import PaginaMaster from "@/app/master/page";
import { vencerCardapio } from "@/lib/cardapio-guardado";
import { validarConta, type DigitadoConta } from "@/lib/contas";
import { config } from "@/proxy";

const MASTER = "10000000-0000-4000-8000-000000000001";
const DONO = "20000000-0000-4000-8000-000000000002";
const NOVO = "30000000-0000-4000-8000-000000000003";
const FUNCIONARIO = "40000000-0000-4000-8000-000000000004";
const SEM_LOJA = "50000000-0000-4000-8000-000000000005";
const LOJA = "60000000-0000-4000-8000-000000000006";
const SESSAO = "70000000-0000-4000-8000-000000000007";
const SENHA = "senha-bem-secreta";

type Resposta = { data?: unknown; error?: { code?: string; message: string } | null };

// Supabase de mentira: anota os comandos da chave secreta e devolve o combinado.
const { comandos, respostas, getClaims, getUser, signOut, admin, corrente, jarra } = vi.hoisted(
  () => {
    const comandos: [string, ...unknown[]][] = [];
    const respostas: Record<string, Resposta> = {};
    function corrente(alvo: string): object {
      const proxy: object = new Proxy(
        {},
        {
          get(_alvo, comando: string) {
            if (comando === "then") {
              return (pronto: (r: unknown) => void) =>
                pronto({ data: null, error: null, ...respostas[alvo] });
            }
            return (...valores: unknown[]) => {
              comandos.push([`${alvo}.${comando}`, ...valores]);
              return respostas[`${alvo}.${comando}`] ? corrente(`${alvo}.${comando}`) : proxy;
            };
          },
        },
      );
      return proxy;
    }
    return {
      comandos,
      respostas,
      corrente,
      getClaims: vi.fn(),
      getUser: vi.fn(),
      signOut: vi.fn(),
      jarra: { getAll: () => [], get: vi.fn(), set: vi.fn(), delete: vi.fn() },
      admin: {
        ...{ createUser: vi.fn(), updateUserById: vi.fn(), deleteUser: vi.fn() },
        ...{ getUserById: vi.fn(), listUsers: vi.fn() },
      },
    };
  },
);
vi.mock("@/lib/supabase/servidor", () => ({
  criarClienteServidor: async () => ({ auth: { getClaims, getUser, signOut } }),
}));
vi.mock("@/lib/supabase/secreta", () => ({
  temChaveSecreta: () => true,
  criarClienteSecreto: () => ({ auth: { admin }, from: corrente }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({
  cookies: async () => jarra,
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  // Os avisos de mentira passam direto, como os de verdade.
  unstable_rethrow: (falha: unknown) => {
    if (falha instanceof Error && /^(IR PARA|404)/.test(falha.message)) throw falha;
  },
  redirect: (destino: string) => {
    throw new Error(`IR PARA ${destino}`);
  },
  notFound: () => {
    throw new Error("404");
  },
}));

type Papel = "master" | "funcionario" | undefined;
/** O que a sessão do navegador diz, e o que o Supabase responde sobre o login. */
function entrarComo(id: string, naSessao: Papel, noSupabase: Papel | "dono" | "apagado" = naSessao) {
  getClaims.mockResolvedValue({
    data: { claims: { sub: id, session_id: SESSAO, app_metadata: { papel: naSessao } } },
    error: null,
  });
  getUser.mockResolvedValue(
    noSupabase === "apagado"
      ? { data: { user: null }, error: new AuthApiError("x", 403, "user_not_found") }
      : {
          data: { user: { id, app_metadata: noSupabase === "dono" ? {} : { papel: noSupabase } } },
          error: null,
        },
  );
}
const login = (id: string, usuario: string, phone: string, papel?: Papel) => ({
  ...{ id, phone, app_metadata: { usuario, ...(papel && { papel }) } },
});
const listar = (...users: object[]) =>
  admin.listUsers.mockImplementation(async ({ page }: { page: number }) => ({
    data: { users: page === 1 ? users : [] },
    error: null,
  }));
const gravacoes = () =>
  comandos.filter(([nome]) => /\.(insert|update|upsert|delete)$/.test(nome));
const nadaMudou = () => {
  expect(gravacoes()).toEqual([]);
  for (const nome of ["createUser", "updateUserById", "deleteUser"] as const) {
    expect(admin[nome]).not.toHaveBeenCalled();
  }
};

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://supabase.invalid");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "chave-de-teste");
  vi.clearAllMocks();
  comandos.length = 0;
  for (const alvo of Object.keys(respostas)) delete respostas[alvo];
  respostas["lojas.select"] = { data: { dono_id: DONO, slug: "x-tudo" } };
  respostas["lojas.update"] = { data: { id: LOJA } };
  admin.createUser.mockResolvedValue({ data: { user: { id: NOVO } }, error: null });
  admin.updateUserById.mockResolvedValue({ data: {}, error: null });
  admin.deleteUser.mockResolvedValue({ data: {}, error: null });
  admin.getUserById.mockResolvedValue({ data: { user: login(DONO, "Zé", "") }, error: null });
  signOut.mockResolvedValue({ error: null });
  listar();
  vi.spyOn(console, "error").mockReset().mockImplementation(() => {});
  entrarComo(MASTER, "master");
});
/** A senha e o telefone não aparecem em log nem em tabela, em teste nenhum. */
afterEach(() => {
  const anotado = JSON.stringify([vi.mocked(console.error).mock.calls, comandos]);
  expect(anotado).not.toContain(SENHA);
  expect(anotado).not.toContain("912345678");
  vi.unstubAllEnvs();
});

const digitado: DigitadoConta = {
  ...{ nome: " Lanchonete do João ", slug: "lanchonete-do-joao" },
  ...{ usuario: "João", telefone: "(11) 91234-5678", senha: SENHA },
};
const FALHA = { ok: false, erros: {}, geral: "Não consegui salvar. Tente de novo." };
const SLUG_EM_USO = {
  ok: false,
  erros: { slug: "Esse endereço já está em uso. Escolha outro." },
};
const repetido = (qual: string) => ({
  error: { code: "23505", message: `duplicate key value violates "${qual}"` },
});

describe("quem entra em /master", () => {
  const layout = () => LayoutMaster({ children: null, params: Promise.resolve({}) });
  const lugares: [string, () => Promise<unknown>][] = [
    ["a página", PaginaMaster],
    ["o layout", layout],
    // Todas as ações: uma ação nova já nasce conferida aqui.
    ...Object.entries(acoes).map(([nome, acao]): [string, () => Promise<unknown>] => [
      nome,
      () => (acao as (...valores: unknown[]) => Promise<unknown>)(LOJA, digitado),
    ]),
  ];
  const casos: [string, () => void, string][] = [
    ["dono", () => entrarComo(DONO, undefined), "404"],
    ["funcionário", () => entrarComo(FUNCIONARIO, "funcionario"), "404"],
    ["papel forjado na sessão", () => entrarComo(DONO, "master", "dono"), "404"],
    ["master apagado", () => entrarComo(MASTER, "master", "apagado"), "IR PARA /entrar"],
    [
      "sem login",
      () => getClaims.mockResolvedValue({ data: null, error: null }),
      "IR PARA /entrar",
    ],
  ];
  it.each(casos.flatMap(([quem, entrar, fim]) => lugares.map((l) => [quem, ...l, entrar, fim] as const)))(
    "%s em %s é barrado sem tocar em nada",
    async (_quem, _nome, abrir, entrar, fim) => {
      entrar();
      await expect(abrir()).rejects.toThrow(fim);
      expect(comandos).toEqual([]);
      expect(jarra.set).not.toHaveBeenCalled();
      for (const metodo of Object.values(admin)) expect(metodo).not.toHaveBeenCalled();
    },
  );

  it("o master abre, e o Supabase fora do ar é erro, não falta de login", async () => {
    await expect(PaginaMaster()).resolves.toBeTruthy();
    await expect(layout()).resolves.toBeTruthy();
    getUser.mockResolvedValue({
      data: { user: null },
      error: new AuthRetryableFetchError("sem rede", 0),
    });
    await expect(PaginaMaster()).rejects.toThrow("Não consegui falar com o Supabase.");
  });

  it("a sessão também é renovada em /master", () => {
    expect(config.matcher).toContain("/master/:path*");
  });

  it("/entrar: quem já entrou vai para o lugar certo, e o master apagado vê a tela", async () => {
    await expect(PaginaEntrar()).rejects.toThrow("IR PARA /master");
    entrarComo(DONO, undefined);
    await expect(PaginaEntrar()).rejects.toThrow("IR PARA /painel");
    entrarComo(MASTER, "master", "apagado");
    expect(renderToStaticMarkup(await PaginaEntrar())).toContain("Nome de usuário");
  });
});

describe("a lista", () => {
  const abrir = async () => renderToStaticMarkup(await PaginaMaster());
  const loja = (id: string, nome: string, dono_id: string, aberta = false) => ({
    ...{ id, nome, slug: nome.toLowerCase(), aberta, dono_id },
  });

  it("vazia", async () => {
    respostas["lojas.select"] = { data: [] };
    listar(login(MASTER, "Eu", "5511900000000", "master"));
    const html = await abrir();
    expect(html).toContain("Nenhuma loja criada.");
    expect(html).toContain("Criar conta</button>");
    expect(html).not.toContain("Logins sem loja");
  });

  it("em ordem alfabética, com o dono certo; master e funcionário ficam de fora", async () => {
    respostas["lojas.select"] = {
      data: [loja(LOJA, "Zebra", DONO, true), loja("2", "Água", SEM_LOJA)],
    };
    listar(
      login(MASTER, "Eu", "5511900000000", "master"),
      login(DONO, "Zeca", "5511911111111"),
      login(SEM_LOJA, "Ana", "5521922222222"),
      login(FUNCIONARIO, "Bia", "5511933333333", "funcionario"),
      login(NOVO, "Novato", "5511944444444"),
    );
    const html = await abrir();
    const nomes = [...html.matchAll(/<h2[^>]*>(.*?)<\/h2>/g)].map(([, nome]) => nome);
    expect(nomes).toEqual(["Água", "Zebra", "Logins sem loja"]);
    const [agua, zebra, semLoja] = html.split(/<h2[^>]*>/).slice(1);
    expect(agua).toMatch(/Fechada.*href="\/loja\/água" target="_blank".*Ana.*\(21\) 92222-2222/);
    expect(zebra).toMatch(/Aberta.*Zeca.*\(11\) 91111-1111/);
    for (const botao of ["Abrir painel", "Mudar endereço", "Trocar senha"]) {
      expect(zebra).toContain(`${botao}</button>`);
    }
    expect(semLoja).toMatch(/Novato.*\(11\) 94444-4444.*Criar loja<\/button>/);
    expect(html).not.toMatch(/Bia|>Eu/);
  });

  it.each([
    ["dos logins", () => admin.listUsers.mockResolvedValue({ data: {}, error: { code: "x" } })],
    ["das lojas", () => (respostas["lojas.select"] = { error: { message: "x" } })],
  ])("se a leitura %s falhar, avisa na página", async (_nome, falhar) => {
    falhar();
    expect(await abrir()).toContain(
      "Não consegui carregar as lojas. Recarregue a página.",
    );
  });
});

describe("criar conta", () => {
  const criar = (mudanca: object = {}) => acoes.criarConta({ ...digitado, ...mudanca });

  it("cria o login sem papel e a loja só com nome, endereço e dono", async () => {
    // O que o navegador mandar a mais é ignorado.
    const forjado = { papel: "master", dono_id: MASTER, aberta: true };
    expect(await criar(forjado)).toEqual({ ok: true });
    expect(admin.createUser.mock.calls).toEqual([
      [
        {
          ...{ phone: "5511912345678", password: SENHA, phone_confirm: true },
          app_metadata: { usuario: "João" },
        },
      ],
    ]);
    expect(gravacoes()).toEqual([
      ["lojas.insert", { nome: "Lanchonete do João", slug: "lanchonete-do-joao", dono_id: NOVO }],
    ]);
    expect(admin.deleteUser).not.toHaveBeenCalled();
    expect(vencerCardapio).toHaveBeenCalledExactlyOnceWith("lanchonete-do-joao");
  });

  it.each([
    [{ nome: " " }, "nome"],
    [{ nome: "a".repeat(81) }, "nome"],
    [{ slug: "Com Espaço" }, "slug"],
    [{ usuario: "a" }, "usuario"],
    [{ telefone: "1234" }, "telefone"],
    [{ senha: "1234567" }, "senha"],
  ])("fora das regras (%j): erro no campo, sem chegar ao Supabase", async (mudanca, campo) => {
    const resposta = await criar(mudanca);
    expect(resposta.ok || Object.keys(resposta.erros)).toEqual([campo]);
    expect(validarConta({ ...digitado, ...mudanca })).toEqual(resposta);
    nadaMudou();
  });

  it("tudo errado: todos os erros de uma vez, e tipo errado não quebra", async () => {
    const todos = ["nome", "senha", "slug", "telefone", "usuario"];
    for (const valor of [null, undefined, "x", { nome: 1, slug: {}, usuario: [], senha: 5 }]) {
      const resposta = await acoes.criarConta(valor as never);
      expect(resposta.ok || Object.keys(resposta.erros).sort()).toEqual(todos);
    }
  });

  it("telefone repetido: no campo, sem tocar no login que já existia", async () => {
    admin.createUser.mockResolvedValue({
      data: { user: null },
      error: { code: "phone_exists", message: "x" },
    });
    expect(await criar()).toEqual({
      ok: false,
      erros: { telefone: "Este telefone já está em uso." },
    });
    expect(gravacoes()).toEqual([]);
    expect(admin.deleteUser).not.toHaveBeenCalled();
  });

  it.each([
    ["endereço repetido", repetido("lojas_slug_key"), SLUG_EM_USO],
    ["o banco falhou", { error: { code: "XX000", message: "x" } }, FALHA],
    ["a resposta se perdeu", { error: { code: "", message: "x" } }, FALHA],
  ])("se a loja não gravar (%s), o login criado agora some", async (_nome, erro, resposta) => {
    respostas["lojas.insert"] = erro;
    expect(await criar()).toEqual(resposta);
    expect(admin.deleteUser.mock.calls).toEqual([[NOVO]]);
    expect(vencerCardapio).not.toHaveBeenCalled();
  });

  it("se nem o login puder ser apagado, avisa, e ele aparece em Logins sem loja", async () => {
    respostas["lojas.insert"] = repetido("lojas_slug_key");
    admin.deleteUser.mockResolvedValue({ data: null, error: { code: "x", message: "x" } });
    expect(await criar()).toEqual({
      ok: false,
      erros: {},
      geral: "Não consegui terminar. Feche esta janela e veja a lista antes de tentar de novo.",
    });
    respostas["lojas.select"] = { data: [] };
    listar(login(NOVO, "João", "5511900000000"));
    expect(renderToStaticMarkup(await PaginaMaster())).toMatch(/Logins sem loja.*João/);
  });
});

describe("mudar endereço", () => {
  it("muda só esta loja e vence o cardápio dos dois endereços", async () => {
    expect(await acoes.mudarEndereco(LOJA, " novo-nome ")).toEqual({ ok: true });
    expect(gravacoes()).toEqual([["lojas.update", { slug: "novo-nome" }]]);
    expect(comandos).toContainEqual(["lojas.update.eq", "id", LOJA]);
    expect(vi.mocked(vencerCardapio).mock.calls).toEqual([["x-tudo"], ["novo-nome"]]);
  });

  it("repetido, fora das regras e loja que não existe", async () => {
    respostas["lojas.update"] = repetido("lojas_slug_key");
    expect(await acoes.mudarEndereco(LOJA, "de-outra")).toEqual(SLUG_EM_USO);
    comandos.length = 0;
    for (const slug of ["ab", "Com Espaço", null as never]) {
      expect(await acoes.mudarEndereco(LOJA, slug)).toMatchObject({ erros: { slug: /./ } });
    }
    respostas["lojas.select"] = { data: null };
    expect(await acoes.mudarEndereco(LOJA, "novo-nome")).toEqual(FALHA);
    expect(await acoes.mudarEndereco("não é um id", "novo-nome")).toEqual(FALHA);
    nadaMudou();
    expect(vencerCardapio).not.toHaveBeenCalled();
  });
});

describe("trocar senha", () => {
  it("acha o dono pela loja e troca só a senha dele", async () => {
    expect(await acoes.trocarSenha(LOJA, SENHA)).toEqual({ ok: true });
    expect(comandos).toContainEqual(["lojas.select.eq", "id", LOJA]);
    expect(admin.updateUserById.mock.calls).toEqual([[DONO, { password: SENHA }]]);
  });

  it.each([
    ["master", login(MASTER, "Eu", "", "master")],
    ["funcionário", login(FUNCIONARIO, "Bia", "", "funcionario")],
    ["login que não existe", null],
  ])("nunca a do %s", async (_nome, user) => {
    admin.getUserById.mockResolvedValue({ data: { user }, error: null });
    expect(await acoes.trocarSenha(LOJA, SENHA)).toEqual(FALHA);
    nadaMudou();
  });

  it("id de login, loja que não existe e senha curta não trocam nada", async () => {
    expect(await acoes.trocarSenha(LOJA, "1234567")).toEqual({
      ok: false,
      erros: { senha: "A senha precisa ter pelo menos 8 caracteres." },
    });
    respostas["lojas.select"] = { data: null };
    expect(await acoes.trocarSenha(DONO, SENHA)).toEqual(FALHA);
    expect(await acoes.trocarSenha("x", SENHA)).toEqual(FALHA);
    nadaMudou();
  });
});

describe("criar loja para um login sem loja", () => {
  const loja = { nome: "Nova", slug: "nova" };

  it("cria só a loja, no nome dele", async () => {
    expect(await acoes.criarLoja(SEM_LOJA, loja)).toEqual({ ok: true });
    expect(admin.getUserById).toHaveBeenCalledExactlyOnceWith(SEM_LOJA);
    expect(gravacoes()).toEqual([["lojas.insert", { ...loja, dono_id: SEM_LOJA }]]);
    expect(admin.createUser).not.toHaveBeenCalled();
  });

  it.each([
    ["é master", login(MASTER, "Eu", "", "master")],
    ["é funcionário", login(FUNCIONARIO, "Bia", "", "funcionario")],
    ["não existe", null],
  ])("recusa se o login %s", async (_nome, user) => {
    admin.getUserById.mockResolvedValue({ data: { user }, error: null });
    expect(await acoes.criarLoja(SEM_LOJA, loja)).toEqual(FALHA);
    expect(await acoes.criarLoja("não é um id", loja)).toEqual(FALHA);
    nadaMudou();
  });

  it("recusa se ele já tem loja, sem apagar o login", async () => {
    respostas["lojas.insert"] = repetido("lojas_dono_id_key");
    const geral = "Este login já tem uma loja.";
    expect(await acoes.criarLoja(DONO, loja)).toEqual({ ok: false, erros: {}, geral });
    respostas["lojas.insert"] = repetido("lojas_slug_key");
    expect(await acoes.criarLoja(DONO, loja)).toEqual(SLUG_EM_USO);
    expect(admin.deleteUser).not.toHaveBeenCalled();
  });
});

describe("abrir o painel e sair", () => {
  it("grava a loja nesta sessão do login e avisa as abas", async () => {
    expect(await acoes.abrirPainel(LOJA)).toEqual({ ok: true });
    expect(gravacoes()).toEqual([
      ["loja_do_master.upsert", { sessao: SESSAO, usuario_id: MASTER, loja_id: LOJA }],
    ]);
    expect(jarra.set.mock.calls[0].slice(0, 2)).toEqual(["loja-do-master", LOJA]);
  });

  it("loja que não existe, ou falha ao gravar: avisa e nada é aberto", async () => {
    const falha = { ok: false, erro: "Não consegui abrir o painel. Tente de novo." };
    respostas["loja_do_master.upsert"] = { error: { code: "XX000", message: "x" } };
    expect(await acoes.abrirPainel(LOJA)).toEqual(falha);
    respostas["lojas.select"] = { data: null };
    comandos.length = 0;
    expect(await acoes.abrirPainel(LOJA)).toEqual(falha);
    expect(await acoes.abrirPainel("x")).toEqual(falha);
    nadaMudou();
    expect(jarra.set).not.toHaveBeenCalled();
  });

  it("sair apaga a loja aberta desta sessão e encerra o login", async () => {
    await expect(acoes.sairDoMaster()).rejects.toThrow("IR PARA /entrar");
    expect(gravacoes()).toEqual([["loja_do_master.delete"]]);
    expect(comandos).toContainEqual(["loja_do_master.eq", "sessao", SESSAO]);
    expect(jarra.delete).toHaveBeenCalledWith("loja-do-master");
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("sem falar com o Supabase, ainda sai deste navegador", async () => {
    getUser.mockResolvedValue({
      data: { user: null },
      error: new AuthRetryableFetchError("sem rede", 0),
    });
    await expect(acoes.sairDoMaster()).rejects.toThrow("IR PARA /entrar");
    expect(jarra.delete).toHaveBeenCalledWith("loja-do-master");
    expect(signOut).toHaveBeenCalled();
  });
});

describe("as janelas", () => {
  const conta = {
    ...{ id: LOJA, nome: "X-Tudo", slug: "x-tudo", aberta: true },
    ...{ usuario: "Zé", telefone: "11911111111" },
  };
  const abrir = (aberta: Parameters<typeof FormularioConta>[0]["aberta"]) =>
    renderToStaticMarkup(
      createElement(FormularioConta, { aberta, aoFechar: () => {}, aoSalvar: () => {} }),
    );
  const rotulos = (html: string) =>
    [...html.matchAll(/<label[^>]*>([^<]*)/g)].map(([, rotulo]) => rotulo);

  it("cada uma pede só o que precisa", () => {
    const criar = abrir({ tipo: "conta" });
    expect(rotulos(criar)).toEqual([
      ...["Nome da lanchonete", "Endereço do cardápio"],
      ...["Nome de usuário", "Telefone com DDD", "Senha"],
    ]);
    expect(criar).toContain('type="password"');
    expect(criar).toContain("Mostrar</button>");
    expect(criar).toContain("/loja/");
    expect(rotulos(abrir({ tipo: "loja", login: conta }))).toEqual([
      ...["Nome da lanchonete", "Endereço do cardápio"],
    ]);
    const endereco = abrir({ tipo: "endereco", conta });
    expect(rotulos(endereco)).toEqual(["Endereço do cardápio"]);
    expect(endereco).toContain('value="x-tudo"');
    expect(endereco).toContain("O link antigo para de funcionar.");
    expect(rotulos(abrir({ tipo: "senha", conta }))).toEqual(["Senha nova"]);
  });

  it("a página mostra as janelas fechadas", () => {
    const html = renderToStaticMarkup(createElement(Contas, { busca: null }));
    expect(html).not.toContain("<dialog");
  });
});
