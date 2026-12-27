import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import PaginaPerfil from "@/app/painel/perfil/page";

const { getClaims, from, resposta } = vi.hoisted(() => {
  const resposta = { data: null as unknown };
  const maybeSingle = async () => ({ ...resposta, error: null });
  return {
    resposta,
    getClaims: vi.fn(),
    from: vi.fn((tabela: string) => (
      void tabela, { select: () => ({ eq: () => ({ maybeSingle }) }) }
    )),
  };
});
vi.mock("@/lib/supabase/servidor", () => ({
  criarClienteServidor: async () => ({ auth: { getClaims }, from }),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  redirect: (destino: string) => {
    throw new Error(`IR PARA ${destino}`);
  },
}));

const loja = { id: "l1", nome: "X-Tudo", telefone: "(11) 3333-3333", endereco: "Rua A, 1" };
const entrar = (mudanca: object = {}) =>
  getClaims.mockResolvedValue({
    data: {
      claims: {
        ...{ sub: "u1", phone: "5511912345678", email: "segredo@exemplo.com" },
        app_metadata: { usuario: "João Silva" },
        // Este a própria pessoa consegue mudar: nunca é usado.
        user_metadata: { usuario: "Forjado", nome: "Forjado" },
        ...mudanca,
      },
    },
    error: null,
  });
const DO_FUNCIONARIO = { app_metadata: { usuario: "Zé", papel: "funcionario" } };

/** O que cada linha mostra, e para onde os botões levam. */
async function abrir() {
  const html = renderToStaticMarkup(await PaginaPerfil());
  const linhas = [...html.matchAll(/<dt[^>]*>(.*?)<\/dt><dd[^>]*>(.*?)<\/dd>/g)];
  return {
    html,
    dados: Object.fromEntries(linhas.map(([, nome, valor]) => [nome, valor])),
    botoes: [...html.matchAll(/<a [^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/g)].map(
      ([, href, nome]) => `${nome} ${href}`,
    ),
  };
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://supabase.invalid");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "chave-de-teste");
  from.mockClear();
  resposta.data = loja;
  entrar();
});
afterEach(() => vi.unstubAllEnvs());

it("dono: usuário e telefone do login, com o botão para os dados da loja", async () => {
  const { html, dados, botoes } = await abrir();
  expect(dados).toEqual({
    ...{ "Nome de usuário": "João Silva", Telefone: "(11) 91234-5678" },
    ...{ Acesso: "Dono", Loja: "X-Tudo" },
  });
  expect(botoes).toEqual(["Abrir dados da loja /painel/loja"]);
  expect(html).not.toMatch(/<input|<button|segredo|Forjado|3333|Rua A/);
  // O nome da loja é a única leitura: usuário e telefone já estão no login.
  expect(new Set(from.mock.calls.flat())).toEqual(new Set(["lojas"]));
});

it("funcionário: os dados dele e só o nome da loja", async () => {
  entrar({ ...DO_FUNCIONARIO, phone: "551133334444" });
  resposta.data = { loja };
  const { dados, botoes } = await abrir();
  expect(dados).toEqual({
    ...{ "Nome de usuário": "Zé", Telefone: "(11) 3333-4444" },
    ...{ Acesso: "Funcionário", Loja: "X-Tudo" },
  });
  expect(botoes).toEqual([]);
});

it("dono sem loja: o aviso e o botão de cadastrar", async () => {
  resposta.data = null;
  const { dados, botoes } = await abrir();
  expect(dados).toMatchObject({ Acesso: "Dono", Loja: "Nenhuma loja cadastrada" });
  expect(botoes).toEqual(["Cadastrar loja /painel/loja"]);
});

it("funcionário sem acesso: o mesmo aviso da página Loja, sem mais nada", async () => {
  entrar(DO_FUNCIONARIO);
  resposta.data = null;
  const { html } = await abrir();
  expect(html).toContain("Seu acesso foi encerrado. Fale com o dono da lanchonete.");
  expect(html).not.toMatch(/Zé|91234|Cadastrar/);
});

it("login antigo, sem usuário nem telefone, não quebra", async () => {
  entrar({ phone: "", app_metadata: {} });
  expect((await abrir()).dados).toMatchObject({
    ...{ "Nome de usuário": "Não informado", Telefone: "Não informado" },
  });
});
