import { generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Usa a biblioteca real do Supabase, com respostas de mentira, para contar cada ida.

const LOJA = "10000000-0000-4000-8000-000000000001";
const PEDIDO = "50000000-0000-4000-8000-000000000007";
const ENTREGADOR = "70000000-0000-4000-8000-000000000009";
const loja = {
  id: LOJA,
  nome: "X-Tudo",
  slug: "x-tudo",
  telefone: "",
  endereco: "Av. Central, 1",
  aberta: true,
  aceita_entrega: true,
  pedido_minimo_centavos: 0,
  logo_caminho: null,
  banner_caminho: null,
  cor: "laranja",
};

const { navegador } = vi.hoisted(() => ({ navegador: { projeto: 0, cookie: "" } }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [
      { name: `sb-loja${navegador.projeto}-auth-token`, value: navegador.cookie },
    ],
    set: () => {},
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({}),
  redirect: (destino: string) => {
    throw new Error(`IR PARA ${destino}`);
  },
}));

const certa = generateKeyPairSync("ec", { namedCurve: "P-256" });
const errada = generateKeyPairSync("ec", { namedCurve: "P-256" });
const agora = () => Math.floor(Date.now() / 1000);

type Mudanca = { exp?: number; papel?: string; chave?: KeyObject };
function token({ exp = agora() + 3600, papel, chave = certa.privateKey }: Mudanca = {}) {
  const parte = (dados: object) =>
    Buffer.from(JSON.stringify(dados)).toString("base64url");
  const claims = { sub: "u1", role: "authenticated", exp, app_metadata: { papel } };
  const conteudo = `${parte({ alg: "ES256", kid: "k1", typ: "JWT" })}.${parte(claims)}`;
  const assinatura = sign("sha256", Buffer.from(conteudo), {
    key: chave,
    dsaEncoding: "ieee-p1363",
  });
  return `${conteudo}.${assinatura.toString("base64url")}`;
}
function sessao(mudanca: Mudanca = {}) {
  const access_token = token(mudanca);
  const expires_at = mudanca.exp ?? agora() + 3600;
  return {
    ...{ access_token, expires_at, expires_in: 3600, token_type: "bearer" },
    ...{ refresh_token: "renovar", user: { id: "u1" } },
  };
}
function entrar(mudanca?: Mudanca) {
  const guardada = JSON.stringify(sessao(mudanca));
  navegador.cookie = `base64-${Buffer.from(guardada).toString("base64url")}`;
}

const CHAVES = "GET /auth/v1/.well-known/jwks.json";
let idas: string[];
/** Os endereços completos, para conferir os filtros. */
let enderecos: string[];
let respostas: Record<string, () => Response | Promise<Response>>;
const json = (corpo: unknown, status = 200) => Response.json(corpo, { status });

beforeEach(() => {
  vi.resetModules();
  // A biblioteca guarda a chave por projeto: um projeto por teste começa sem ela.
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", `http://loja${++navegador.projeto}.invalid`);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "chave-de-teste");
  vi.spyOn(console, "error").mockImplementation(() => {});
  idas = [];
  enderecos = [];
  const { publicKey } = certa;
  const jwk = { ...publicKey.export({ format: "jwk" }), alg: "ES256", kid: "k1" };
  respostas = {
    [CHAVES]: () => json({ keys: [jwk] }),
    "GET /rest/v1/lojas": () => json([loja]),
    "GET /rest/v1/funcionarios": () => json([]),
    "GET /rest/v1/entregadores": () => json([{ id: ENTREGADOR, nome: "Zé", whatsapp: "" }]),
    "GET /rest/v1/bairros_entrega": () => json([]),
    "GET /rest/v1/cupons": () => json([]),
    "GET /rest/v1/pedidos": () => json([]),
    "PATCH /rest/v1/pedidos": () => json([{ id: PEDIDO }]),
  };
  vi.stubGlobal("fetch", async (alvo: string | URL, init: RequestInit = {}) => {
    const url = new URL(alvo);
    const ida = `${init.method ?? "GET"} ${url.pathname}`;
    idas.push(ida);
    enderecos.push(decodeURIComponent(url.search));
    if (!respostas[ida]) throw new Error(`Ida inesperada: ${ida}`);
    return respostas[ida]();
  });
  entrar();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const acesso = () => import("@/lib/acesso");
/** Deixa a chave pública já lida e zera a conta. */
async function comChaveLida() {
  await (await acesso()).conferirUsuario();
  idas.length = 0;
  enderecos.length = 0;
}

describe("conferir o login", () => {
  it("válido: a primeira vez busca a chave; depois, nenhuma ida", async () => {
    const { conferirUsuario } = await acesso();
    const logado = { tipo: "logado", usuario: { id: "u1", app_metadata: {} } };
    expect(await conferirUsuario()).toEqual(logado);
    expect(idas).toEqual([CHAVES]);
    expect(await conferirUsuario()).toEqual(logado);
    expect(await conferirUsuario()).toEqual(logado);
    expect(idas).toEqual([CHAVES]);
  });

  it("sem cookie: sem login, sem ida nenhuma", async () => {
    navegador.cookie = "";
    expect(await (await acesso()).conferirUsuario()).toEqual({ tipo: "sem-login" });
    expect(idas).toEqual([]);
  });

  it("vencido: renova; se o Supabase recusar, é falta de login", async () => {
    const { conferirUsuario } = await acesso();
    entrar({ exp: agora() - 60 });
    respostas["POST /auth/v1/token"] = () => json(sessao());
    expect((await conferirUsuario()).tipo).toBe("logado");

    respostas["POST /auth/v1/token"] = () =>
      json({ code: "refresh_token_not_found", message: "x" }, 400);
    expect(await conferirUsuario()).toEqual({ tipo: "sem-login" });
  });

  it("assinatura errada: sem login, e nada é lido do banco", async () => {
    entrar({ chave: errada.privateKey });
    expect(await (await acesso()).conferirUsuario()).toEqual({ tipo: "sem-login" });
    const { mudarEtapa } = await import("@/app/painel/pedidos/acoes");
    await expect(mudarEtapa(PEDIDO, "novo", "em_preparo")).rejects.toThrow("/entrar");
    expect(idas.filter((ida) => ida.includes("/rest/"))).toEqual([]);
  });

  it.each([
    ["sem rede", () => Promise.reject(new TypeError("fetch failed"))],
    ["erro 500", () => json({ message: "x" }, 500)],
    ["erro 503", () => json({ message: "x" }, 503)],
    ["limite de pedidos", () => json({ message: "x" }, 429)],
  ])("Supabase fora do ar (%s) não é falta de login", async (_nome, resposta) => {
    respostas[CHAVES] = resposta;
    const { conferirUsuario, exigirUsuario } = await acesso();
    expect(await conferirUsuario()).toEqual({ tipo: "indisponivel" });
    await expect(exigirUsuario()).rejects.toThrow("Não consegui falar com o Supabase.");
  });

  it("funcionário excluído, com o login ainda no prazo, perde o acesso na hora", async () => {
    entrar({ papel: "funcionario" });
    const { default: PaginaPedidos } = await import("@/app/painel/page");
    respostas["GET /rest/v1/funcionarios"] = () => json([{ loja }]);
    await expect(PaginaPedidos()).resolves.toBeTruthy();

    // A linha dele sumiu, e as regras do banco não mostram nem deixam gravar mais nada.
    respostas["GET /rest/v1/funcionarios"] = () => json([]);
    respostas["PATCH /rest/v1/pedidos"] = () => json([]);
    await expect(PaginaPedidos()).rejects.toThrow("IR PARA /painel/loja");
    const { default: PaginaLoja } = await import("@/app/painel/loja/page");
    expect(renderToStaticMarkup(await PaginaLoja())).toContain(
      "Seu acesso foi encerrado.",
    );
    const acoes = await import("@/app/painel/pedidos/acoes");
    expect((await acoes.mudarEtapa(PEDIDO, "novo", "em_preparo")).ok).toBe(false);
    const { salvarCategoria } = await import("@/app/painel/cardapio/acoes");
    await expect(salvarCategoria(null, "Lanches")).rejects.toThrow("/painel/loja");
  });
});

describe("quantas idas cada coisa faz", () => {
  beforeEach(comChaveLida);

  it("mudarEtapa: 1, com todas as condições na gravação", async () => {
    const { mudarEtapa } = await import("@/app/painel/pedidos/acoes");
    expect(await mudarEtapa(PEDIDO, "pronto", "saiu_para_entrega")).toEqual({ ok: true });
    expect(idas).toEqual(["PATCH /rest/v1/pedidos"]);
    expect(enderecos[0]).toBe(
      `?id=eq.${PEDIDO}&status=eq.pronto&pagamento_status=eq.pago&tipo=eq.entrega&select=id`,
    );
  });

  it("mudarEtapa: só lê a etapa se a gravação não achou o pedido na esperada", async () => {
    const { mudarEtapa } = await import("@/app/painel/pedidos/acoes");
    const mudar = async (atual: () => Response) => {
      idas.length = 0;
      enderecos.length = 0;
      respostas["PATCH /rest/v1/pedidos"] = () => json([]);
      respostas["GET /rest/v1/pedidos"] = atual;
      return mudarEtapa(PEDIDO, "novo", "em_preparo");
    };
    const salvar = { ok: false, erro: "Não consegui salvar. Tente de novo." };
    expect(await mudar(() => json([{ status: "em_preparo" }]))).toEqual({ ok: true });
    expect(idas).toEqual(["PATCH /rest/v1/pedidos", "GET /rest/v1/pedidos"]);
    expect(enderecos[1]).toBe(`?select=status&id=eq.${PEDIDO}`);
    expect(await mudar(() => json([{ status: "cancelado" }]))).toEqual({
      ok: false,
      etapa: "cancelado",
    });
    // Continua onde estava, não existe para esta loja, ou a leitura falhou.
    expect(await mudar(() => json([{ status: "novo" }]))).toEqual(salvar);
    expect(await mudar(() => json([]))).toEqual(salvar);
    expect(await mudar(() => json({ code: "XX000", message: "x" }, 500))).toEqual(salvar);
  });

  it("mudarEtapa: falha do banco avisa, sem ler mais nada", async () => {
    const { mudarEtapa } = await import("@/app/painel/pedidos/acoes");
    respostas["PATCH /rest/v1/pedidos"] = () => json({ code: "XX000", message: "x" }, 500);
    expect(await mudarEtapa(PEDIDO, "novo", "em_preparo")).toEqual({
      ok: false,
      erro: "Não consegui salvar. Tente de novo.",
    });
    expect(idas).toEqual(["PATCH /rest/v1/pedidos"]);
  });

  it("escolherEntregador: 2; para tirar, 1", async () => {
    const { escolherEntregador } = await import("@/app/painel/pedidos/acoes");
    expect(await escolherEntregador(PEDIDO, ENTREGADOR)).toEqual({ ok: true });
    expect(idas).toEqual(["GET /rest/v1/entregadores", "PATCH /rest/v1/pedidos"]);
    idas.length = 0;
    expect(await escolherEntregador(PEDIDO, null)).toEqual({ ok: true });
    expect(idas).toEqual(["PATCH /rest/v1/pedidos"]);
  });
});

describe("idas ao mesmo tempo", () => {
  beforeEach(comChaveLida);

  /** Segura a resposta de tudo o que não estiver na lista. */
  function segurar(...livres: string[]) {
    const soltar: (() => void)[] = [];
    for (const [ida, responder] of Object.entries(respostas)) {
      if (livres.includes(ida)) continue;
      respostas[ida] = () =>
        new Promise((pronto) => soltar.push(() => pronto(responder())));
    }
    return () => soltar.forEach((solta) => solta());
  }

  it("a lista de pedidos dispara loja e pedidos juntos", async () => {
    const soltar = segurar();
    const { GET } = await import("@/app/painel/pedidos/dados/route");
    const resposta = GET();
    const juntas = ["GET /rest/v1/lojas", "GET /rest/v1/pedidos"];
    await vi.waitFor(() => expect([...idas].sort()).toEqual(juntas));
    soltar();
    expect((await resposta).status).toBe(200);
    expect(idas).toHaveLength(2);
  });

  it("a janela do entregador dispara loja e entregadores juntos", async () => {
    const soltar = segurar();
    const { buscarParaChamar } = await import("@/app/painel/pedidos/acoes");
    const resposta = buscarParaChamar();
    const juntas = ["GET /rest/v1/entregadores", "GET /rest/v1/lojas"];
    await vi.waitFor(() => expect([...idas].sort()).toEqual(juntas));
    soltar();
    expect(await resposta).toMatchObject({ ok: true, dados: { podeCadastrar: true } });
  });

  it("a página Loja busca bairros, entregadores, cupons e funcionário juntos", async () => {
    const soltar = segurar("GET /rest/v1/lojas");
    const { default: PaginaLoja } = await import("@/app/painel/loja/page");
    const pagina = PaginaLoja();
    await vi.waitFor(() =>
      expect(idas.filter((ida) => !ida.endsWith("/lojas")).sort()).toEqual([
        "GET /rest/v1/bairros_entrega",
        "GET /rest/v1/cupons",
        "GET /rest/v1/entregadores",
        "GET /rest/v1/funcionarios",
      ]),
    );
    soltar();
    await expect(pagina).resolves.toBeTruthy();
  });

  it("mover grava todas as posições juntas, e a falha de uma é avisada", async () => {
    const linhas = [3, 4, 5].map((n) => ({ id: `${n}${LOJA.slice(1)}`, ordem: 9 }));
    respostas["GET /rest/v1/categorias"] = () => json(linhas);
    let vez = 0;
    respostas["PATCH /rest/v1/categorias"] = () =>
      ++vez === 2 ? json({ code: "XX000", message: "x" }, 500) : json(null, 200);
    const soltar = segurar("GET /rest/v1/lojas", "GET /rest/v1/categorias");
    const { moverCategoria } = await import("@/app/painel/cardapio/acoes");
    const resposta = moverCategoria(linhas[0].id, "descer");
    await vi.waitFor(() =>
      expect(idas.filter((ida) => ida.startsWith("PATCH"))).toHaveLength(3),
    );
    soltar();
    expect((await resposta).ok).toBe(false);
  });
});
