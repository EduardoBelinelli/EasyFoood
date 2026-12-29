import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mudarAberta } from "@/app/painel/acoes";
import * as acoesCardapio from "@/app/painel/cardapio/acoes";
import PaginaCardapio from "@/app/painel/cardapio/page";
import PaginaCupons from "@/app/painel/cupons/page";
import PaginaDashboard from "@/app/painel/dashboard/page";
import LayoutPainel from "@/app/painel/layout";
import * as acoesLoja from "@/app/painel/loja/acoes";
import * as acoesFuncionario from "@/app/painel/loja/acoes-funcionario";
import PaginaLoja from "@/app/painel/loja/page";
import PaginaPedidos from "@/app/painel/page";
import * as acoesPedidos from "@/app/painel/pedidos/acoes";
import { GET } from "@/app/painel/pedidos/dados/route";
import PaginaPerfil from "@/app/painel/perfil/page";
import { vigiarLoja } from "@/lib/loja-do-master";

const A = "10000000-0000-4000-8000-000000000001";
const B = "20000000-0000-4000-8000-000000000002";
const ID = "30000000-0000-4000-8000-000000000003";
const NOVO = "40000000-0000-4000-8000-000000000004";

type Resposta = { data?: unknown; error?: { code?: string; message: string } | null };

// O navegador (cookie e cabeçalhos do pedido) e o banco, que só mostra a loja aberta.
const { navegador, comandos, respostas, admin, corrente } = vi.hoisted(() => {
  const comandos: [string, ...unknown[]][] = [];
  const respostas: Record<string, Resposta> = {};
  function corrente(alvo: string): object {
    const proxy: object = new Proxy(
      {},
      {
        get(_alvo, comando: string) {
          if (comando === "then") {
            return (pronto: (r: unknown) => void) =>
              pronto({ data: [], error: null, ...respostas[alvo] });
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
    navegador: { cookie: "", cabecalhos: {} as Record<string, string> },
    comandos,
    respostas,
    corrente,
    admin: { createUser: vi.fn() },
  };
});
vi.mock("@/lib/supabase/servidor", () => ({
  criarClienteServidor: async () => ({
    auth: {
      getClaims: async () => ({
        data: {
          claims: {
            ...{ sub: "u1", session_id: "s1", phone: "5511912345678" },
            app_metadata: { papel: "master", usuario: "Edu" },
          },
        },
        error: null,
      }),
    },
    storage: { from: () => ({ upload: async () => ({ error: null }) }) },
    from: corrente,
    rpc: (funcao: string, valores: unknown) => {
      comandos.push([`rpc:${funcao}`, valores]);
      return corrente(`rpc:${funcao}`);
    },
  }),
}));
vi.mock("@/lib/supabase/secreta", () => ({
  criarClienteSecreto: () => ({
    auth: { admin },
    from: (tabela: string) => corrente(`secreto:${tabela}`),
  }),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (nome: string) =>
      nome === "loja-do-master" && navegador.cookie ? { value: navegador.cookie } : undefined,
  }),
  headers: async () => new Headers(navegador.cabecalhos),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  usePathname: () => "/painel",
  useRouter: () => ({}),
  unstable_rethrow: (falha: unknown) => {
    if (falha instanceof Error && falha.message.startsWith("IR PARA")) throw falha;
  },
  redirect: (destino: string) => {
    throw new Error(`IR PARA ${destino}`);
  },
}));

const loja = (id: string, nome: string) => ({
  ...{ id, nome, slug: nome.toLowerCase(), telefone: "", endereco: "" },
  ...{ cep: "", endereco_rua: "", endereco_numero: "", endereco_bairro: "" },
  ...{ endereco_cidade: "", endereco_estado: "", aberta: true, aceita_entrega: true },
  ...{ pedido_minimo_centavos: 0, logo_caminho: null, banner_caminho: null, cor: "laranja" },
});
/** Qual loja está aberta no banco, no cookie deste navegador e na tela de onde saiu. */
function abrir(noBanco: string | null, cookie = noBanco ?? "", tela?: string) {
  respostas.lojas = { data: noBanco && loja(noBanco, noBanco === A ? "Loja-A" : "Loja-B") };
  navegador.cookie = cookie;
  navegador.cabecalhos = tela ? { "next-action": "x", "x-loja-do-master": tela } : {};
}
const gravacoes = () =>
  comandos.filter(([nome]) => /\.(insert|update|upsert|delete)$|^rpc:/.test(nome));

const foto = () =>
  new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...Array(20).fill(0)])], "f.jpg");
const digitadoLoja = {
  ...{ nome: "X", telefone: "", cep: "", numero: "", rua: "", bairro: "" },
  ...{ aceitaEntrega: false, pedidoMinimo: "" },
};
const produto = { nome: "X", descricao: "", preco: "10,00", categoriaId: ID };
const login = { usuario: "Bia", telefone: "(11) 91234-5678", senha: "12345678" };
const paginas = {
  Pedidos: PaginaPedidos,
  Dashboard: () =>
    PaginaDashboard({ params: Promise.resolve({}), searchParams: Promise.resolve({}) }),
  Cardápio: PaginaCardapio,
  Cupons: PaginaCupons,
  Loja: PaginaLoja,
  Perfil: PaginaPerfil,
  layout: () => LayoutPainel({ children: null, params: Promise.resolve({}) }),
};
/** As que gravam na loja a partir do que está na tela. */
const acoes: Record<string, () => Promise<{ ok: boolean }>> = {
  mudarAberta: () => mudarAberta(false),
  salvarLoja: () => acoesLoja.salvarLoja(digitadoLoja),
  mudarCor: () => acoesLoja.mudarCor("azul"),
  salvarImagem: () => acoesLoja.salvarImagem("banner", foto()),
  salvarBairro: () => acoesLoja.salvarBairro(null, { nome: "Centro", taxa: "5,00" }),
  mudarBairroAtivo: () => acoesLoja.mudarBairroAtivo(ID, true),
  excluirBairro: () => acoesLoja.excluirBairro(ID),
  salvarEntregador: () =>
    acoesLoja.salvarEntregador(null, { nome: "Zé", whatsapp: "(11) 91234-5678" }),
  excluirEntregador: () => acoesLoja.excluirEntregador(ID),
  mudarCupomAtivo: () => acoesLoja.mudarCupomAtivo(ID, true),
  excluirCupom: () => acoesLoja.excluirCupom(ID),
  salvarCategoria: () => acoesCardapio.salvarCategoria(null, "Lanches"),
  salvarProduto: () => acoesCardapio.salvarProduto(null, produto, foto()),
  mudarDisponivel: () => acoesCardapio.mudarDisponivel(ID, true),
  excluirProduto: () => acoesCardapio.excluirProduto(ID),
  excluirGrupo: () => {
    respostas.grupos_opcoes = { data: { opcoes: [] } };
    return acoesCardapio.excluirGrupo(ID);
  },
  cadastrarFuncionario: () => acoesFuncionario.cadastrarFuncionario(login),
};

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://supabase.invalid");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "chave-de-teste");
  comandos.length = 0;
  for (const alvo of Object.keys(respostas)) delete respostas[alvo];
  respostas["secreto:funcionarios"] = { data: null };
  admin.createUser
    .mockReset()
    .mockResolvedValue({ data: { user: { id: NOVO } }, error: null });
  vi.spyOn(console, "error").mockReset().mockImplementation(() => {});
  abrir(A);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("sem loja aberta", () => {
  it.each(Object.entries(paginas))("%s leva a /master", async (_nome, pagina) => {
    abrir(null);
    await expect(pagina()).rejects.toThrow("IR PARA /master");
    // O cookie sozinho não abre nada: quem manda é o banco.
    abrir(null, A);
    await expect(pagina()).rejects.toThrow("IR PARA /master");
  });
});

describe("com uma loja aberta, o master passa como dono", () => {
  it.each(Object.entries(paginas))("%s abre", async (_nome, pagina) => {
    await expect(pagina()).resolves.toBeTruthy();
  });

  it.each(Object.entries(acoes))("%s grava só na loja aberta", async (_nome, acao) => {
    abrir(A, A, A);
    expect((await acao()).ok).toBe(true);
    const gravado = gravacoes();
    expect(gravado.length).toBeGreaterThan(0);
    // O id da loja vai no que é gravado ou no filtro.
    expect(JSON.stringify(comandos)).toContain(A);
    expect(JSON.stringify(comandos)).not.toContain(B);
  });

  it("a loja vem do banco sem filtro de dono, e os pedidos saem filtrados por ela", async () => {
    expect((await GET()).status).toBe(200);
    expect(comandos).toContainEqual(["pedidos.eq", "loja_id", A]);
    expect(comandos.some(([nome, coluna]) => nome === "lojas.eq" && coluna === "dono_id")).toBe(
      false,
    );
  });

  it("mudar a etapa e chamar o entregador", async () => {
    abrir(A, A, A);
    respostas.pedidos = { data: [{ id: ID }] };
    expect(await acoesPedidos.mudarEtapa(ID, "novo", "em_preparo")).toEqual({ ok: true });
    respostas.entregadores = { data: [] };
    const chamar = await acoesPedidos.buscarParaChamar();
    expect(chamar).toMatchObject({ ok: true, dados: { podeCadastrar: true } });
    expect(comandos).toContainEqual(["entregadores.eq", "loja_id", A]);
  });

  it("no topo: o acesso, a loja e o botão de trocar, com o menu inteiro do dono", async () => {
    const html = renderToStaticMarkup(await paginas.layout());
    expect(html).toContain("Acesso master");
    expect(html).toMatch(/<a [^>]*href="\/master"[^>]*>Trocar de loja<\/a>/);
    expect(html).toContain("Loja-A");
    expect(html.match(/<li/g)).toHaveLength(6);
  });

  it("em Perfil: usuário, telefone, Master e a loja aberta", async () => {
    const html = renderToStaticMarkup(await PaginaPerfil());
    for (const texto of ["Edu", "(11) 91234-5678", "Master", "Loja-A"]) {
      expect(html).toContain(`>${texto}</dd>`);
    }
  });

  it("na página Loja, o endereço também é só para leitura", async () => {
    const html = renderToStaticMarkup(await PaginaLoja());
    expect(html).toContain('href="/loja/loja-a"');
    expect(html).not.toContain('value="loja-a"');
  });
});

describe("nunca na loja errada", () => {
  it.each(Object.entries(acoes))(
    "%s de uma aba da loja A, com a B aberta, não grava nada",
    async (_nome, acao) => {
      const situacoes: [string, string, string | undefined][] = [
        [B, B, A], // a aba antiga
        [B, A, A], // o navegador ainda não recebeu o aviso da troca
        [B, A, B],
      ];
      for (const [noBanco, cookie, tela] of situacoes) {
        abrir(noBanco, cookie, tela);
        await expect(acao()).rejects.toThrow("IR PARA /master");
      }
      // Uma ação que não diz de qual loja é a tela também não passa.
      abrir(B);
      navegador.cabecalhos = { "next-action": "x" };
      await expect(acao()).rejects.toThrow("IR PARA /master");
      expect(gravacoes()).toEqual([]);
      expect(admin.createUser).not.toHaveBeenCalled();
    },
  );

  it("a lista de pedidos também é recusada para a aba antiga", async () => {
    abrir(B, B);
    navegador.cabecalhos = { "x-loja-do-master": A };
    await expect(GET()).rejects.toThrow("IR PARA /master");
  });
});

describe("a guarda, no navegador", () => {
  /** Uma janela de mentira, com o que a guarda usa. */
  function janela(cookie: string) {
    const ouvintes = new Map<string, (evento: Event) => void>();
    const fetch = vi.fn(async (...pedido: unknown[]) => (void pedido, new Response("ok")));
    const window = {
      ...{ fetch, location: { href: "http://x.test/painel/loja", origin: "http://x.test" } },
      addEventListener: (nome: string, f: (evento: Event) => void) => ouvintes.set(nome, f),
      removeEventListener: (nome: string) => ouvintes.delete(nome),
    };
    const reload = vi.fn();
    Object.assign(window.location, { reload });
    const document = { cookie, documentElement: { hidden: false } };
    vi.stubGlobal("window", window);
    vi.stubGlobal("document", document);
    vi.useFakeTimers();
    const evento = () => ({ preventDefault: vi.fn(), stopImmediatePropagation: vi.fn() });
    return { ouvintes, fetch, window, reload, document, evento };
  }
  const trocar = (document: { cookie: string }) =>
    (document.cookie = `outro=1; loja-do-master=${B}`);

  it("em dia: deixa tudo passar e diz a loja da tela em cada pedido", async () => {
    const { ouvintes, fetch, window, reload, evento } = janela(`loja-do-master=${A}; outro=1`);
    vigiarLoja(A);
    const toque = evento();
    ouvintes.get("click")!(toque as never);
    expect(toque.preventDefault).not.toHaveBeenCalled();
    await window.fetch("/painel/loja", { method: "POST", headers: { "next-action": "x" } });
    const [, opcoes] = fetch.mock.calls[0] as [string, { method: string; headers: Headers }];
    expect(opcoes.method).toBe("POST");
    expect(Object.fromEntries(opcoes.headers)).toEqual({
      ...{ "next-action": "x", "x-loja-do-master": A },
    });
    // O Supabase é outro endereço: recusaria um cabeçalho que não conhece.
    await window.fetch("http://supabase.invalid/x", { headers: { a: "1" } });
    expect(fetch.mock.calls[1]).toEqual(["http://supabase.invalid/x", { headers: { a: "1" } }]);
    vi.advanceTimersByTime(5000);
    expect(reload).not.toHaveBeenCalled();
  });

  it.each(["pointerdown", "click", "keydown", "submit"])(
    "outra aba trocou de loja: o %s é barrado, a tela some e recarrega uma vez só",
    (nome) => {
      const { ouvintes, reload, document, evento } = janela(`loja-do-master=${A}`);
      vigiarLoja(A);
      trocar(document);
      const toque = evento();
      ouvintes.get(nome)!(toque as never);
      ouvintes.get(nome)!(toque as never);
      expect(toque.preventDefault).toHaveBeenCalledTimes(2);
      expect(toque.stopImmediatePropagation).toHaveBeenCalledTimes(2);
      expect(document.documentElement.hidden).toBe(true);
      expect(reload).toHaveBeenCalledTimes(1);
    },
  );

  it.each(["pageshow", "focus", "visibilitychange"])("ao voltar (%s), recarrega", (nome) => {
    const { ouvintes, reload, document, evento } = janela(`loja-do-master=${A}`);
    vigiarLoja(A);
    trocar(document);
    ouvintes.get(nome)!(evento() as never);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("parada na tela, em até 1 segundo; e uma tela guardada nem chega a aparecer", () => {
    const { reload, document } = janela(`loja-do-master=${A}`);
    vigiarLoja(A);
    trocar(document);
    vi.advanceTimersByTime(1000);
    expect(reload).toHaveBeenCalledTimes(1);
    const guardada = janela(`loja-do-master=${B}`);
    vigiarLoja(A);
    expect(guardada.document.documentElement.hidden).toBe(true);
    expect(guardada.reload).toHaveBeenCalledTimes(1);
  });

  it("um envio que já estava a caminho não sai, e sair do painel desliga tudo", async () => {
    const { ouvintes, fetch, window, reload, document } = janela(`loja-do-master=${A}`);
    const parar = vigiarLoja(A);
    trocar(document);
    void window.fetch("/painel/loja", { method: "POST" });
    await Promise.resolve();
    expect(fetch).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledTimes(1);
    parar();
    expect(window.fetch).toBe(fetch);
    expect(ouvintes.size).toBe(0);
  });
});
