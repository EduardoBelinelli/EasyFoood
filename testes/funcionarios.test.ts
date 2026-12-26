import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mudarAberta } from "@/app/painel/acoes";
import PaginaCardapio from "@/app/painel/cardapio/page";
import PaginaDashboard from "@/app/painel/dashboard/page";
import LayoutPainel from "@/app/painel/layout";
import * as acoesLoja from "@/app/painel/loja/acoes";
import * as acoesFuncionario from "@/app/painel/loja/acoes-funcionario";
import { FormularioFuncionario } from "@/app/painel/loja/formulario-funcionario";
import { Funcionarios } from "@/app/painel/loja/funcionarios";
import PaginaLoja from "@/app/painel/loja/page";
import PaginaPedidos from "@/app/painel/page";
import type { BuscaFuncionario } from "@/lib/dados-funcionarios";
import { erroDaSenha, validarFuncionario } from "@/lib/funcionarios";

const LOJA = "10000000-0000-4000-8000-000000000001";
const OUTRA_LOJA = "20000000-0000-4000-8000-000000000002";
const NOVO = "30000000-0000-4000-8000-000000000003";
const ATUAL = "40000000-0000-4000-8000-000000000004";
const SENHA = "senha-bem-secreta";

type Resposta = { data?: unknown; error?: { code?: string; message: string } | null };

// Supabase de mentira: anota os comandos e devolve a resposta combinada. O que passa
// pela chave secreta é anotado com "secreto:".
const { tela, comandos, respostas, getUser, admin, cliente } = vi.hoisted(() => {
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
            // Ler e gravar na mesma tabela podem ter respostas diferentes.
            return respostas[`${alvo}.${comando}`]
              ? corrente(`${alvo}.${comando}`)
              : proxy;
          };
        },
      },
    );
    return proxy;
  }
  return {
    tela: { caminho: "/painel" },
    comandos,
    respostas,
    getUser: vi.fn(),
    admin: { createUser: vi.fn(), updateUserById: vi.fn(), deleteUser: vi.fn() },
    cliente: (prefixo: string) => ({
      from: (tabela: string) => corrente(prefixo + tabela),
      rpc: (funcao: string, valores: unknown) => {
        comandos.push([`${prefixo}rpc:${funcao}`, valores]);
        return corrente(`${prefixo}rpc:${funcao}`);
      },
    }),
  };
});
vi.mock("@/lib/supabase/servidor", () => ({
  criarClienteServidor: async () => ({ auth: { getUser }, ...cliente("") }),
}));
vi.mock("@/lib/supabase/secreta", () => ({
  criarClienteSecreto: () => ({ auth: { admin }, ...cliente("secreto:") }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  usePathname: () => tela.caminho,
  useRouter: () => ({}),
  redirect: (destino: string) => {
    throw new Error(`IR PARA ${destino}`);
  },
}));

const loja = {
  id: LOJA,
  nome: "X-Tudo",
  slug: "x-tudo",
  telefone: "",
  endereco: "",
  aberta: true,
  aceita_entrega: false,
  pedido_minimo_centavos: 0,
  logo_caminho: null,
  banner_caminho: null,
  cor: "laranja",
};

function entrarComo(papel: "dono" | "funcionario", temLoja = true) {
  getUser.mockResolvedValue({
    data: {
      user: {
        id: "u1",
        app_metadata: papel === "funcionario" ? { papel } : { provider: "email" },
      },
    },
    error: null,
  });
  // A tabela lojas é lida pelo dono; o funcionário chega à loja pela própria linha.
  respostas.lojas = { data: papel === "dono" && temLoja ? loja : null };
  respostas.funcionarios = {
    data: papel === "funcionario" && temLoja ? { loja } : null,
  };
}

const gravacoes = () =>
  comandos.filter(([nome]) => /\.(insert|update|upsert|delete)$|rpc:/.test(nome));
const semLogin = () => {
  for (const metodo of Object.values(admin)) expect(metodo).not.toHaveBeenCalled();
};

const pagina = {
  dashboard: () =>
    PaginaDashboard({ params: Promise.resolve({}), searchParams: Promise.resolve({}) }),
  layout: async () =>
    renderToStaticMarkup(
      await LayoutPainel({ children: "conteúdo", params: Promise.resolve({}) }),
    ),
};
const itensDoMenu = (html: string) => {
  const [, menu = ""] = html.match(/<nav[^>]*>(.*?)<\/nav>/) ?? [];
  return [...menu.matchAll(/<a [^>]*>(.*?)<\/a>/g)].map(([, dentro]) =>
    dentro.replace(/<[^>]*>/g, ""),
  );
};

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://supabase.invalid");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "chave-de-teste");
  comandos.length = 0;
  for (const alvo of Object.keys(respostas)) delete respostas[alvo];
  tela.caminho = "/painel";
  admin.createUser.mockReset().mockResolvedValue({
    data: { user: { id: NOVO } },
    error: null,
  });
  admin.updateUserById.mockReset().mockResolvedValue({ data: {}, error: null });
  admin.deleteUser.mockReset().mockResolvedValue({ data: {}, error: null });
  vi.spyOn(console, "error").mockReset().mockImplementation(() => {});
});
afterEach(() => vi.unstubAllEnvs());

describe("funcionário", () => {
  beforeEach(() => entrarComo("funcionario"));

  it("a loja vem da linha dele, pelo login", async () => {
    await PaginaPedidos();
    expect(comandos).toContainEqual(["funcionarios.eq", "usuario_id", "u1"]);
    expect(comandos).toContainEqual(["pedidos.eq", "loja_id", LOJA]);
  });

  it("abre Pedidos e Cardápio", async () => {
    await expect(PaginaPedidos()).resolves.toBeTruthy();
    await expect(PaginaCardapio()).resolves.toBeTruthy();
  });

  it("no Dashboard e na Loja, vai para /painel sem ler os dados", async () => {
    await expect(pagina.dashboard()).rejects.toThrow("IR PARA /painel");
    await expect(PaginaLoja()).rejects.toThrow("IR PARA /painel");
    expect(comandos.every(([nome]) => nome.startsWith("funcionarios."))).toBe(true);
  });

  // Todas as ações dos dois arquivos: uma ação nova já nasce conferida aqui.
  it.each(Object.entries({ ...acoesLoja, ...acoesFuncionario }))(
    "%s é recusada sem tocar no banco",
    async (_nome, acao) => {
      const chamar = acao as (...valores: unknown[]) => Promise<unknown>;
      await expect(chamar(null, {}, OUTRA_LOJA)).rejects.toThrow(/^IR PARA \/painel$/);
      expect(comandos).toEqual([]);
      semLogin();
    },
  );

  it("abre e fecha a loja pela função do banco, sem mexer na tabela", async () => {
    respostas["rpc:mudar_aberta"] = { data: true };
    expect(await mudarAberta(false)).toEqual({ ok: true });
    expect(await mudarAberta(true)).toEqual({ ok: true });
    expect(gravacoes()).toEqual([
      ["rpc:mudar_aberta", { p_aberta: false }],
      ["rpc:mudar_aberta", { p_aberta: true }],
    ]);
  });

  it("se nenhuma loja mudou, avisa a falha", async () => {
    respostas["rpc:mudar_aberta"] = { data: null };
    expect(await mudarAberta(false)).toEqual({ ok: false });
  });

  it("vê só Pedidos e Cardápio no menu, com o interruptor e Sair", async () => {
    const html = await pagina.layout();
    expect(itensDoMenu(html)).toEqual(["Pedidos", "Cardápio"]);
    expect(html).toContain("Loja aberta");
    expect(html).toContain("Sair");
  });
});

describe("funcionário sem loja", () => {
  beforeEach(() => entrarComo("funcionario", false));

  it("vê o aviso e Sair, e nunca o formulário de criar loja", async () => {
    const html = renderToStaticMarkup(await PaginaLoja());
    expect(html).toContain("Seu acesso foi encerrado. Fale com o dono da lanchonete.");
    expect(html).not.toContain("Crie sua loja");
    expect(html).not.toContain("<form");
    const moldura = await pagina.layout();
    expect(moldura).toContain("Sair");
    expect(itensDoMenu(moldura)).toEqual([]);
    expect(moldura).not.toContain('role="switch"');
  });

  it("Pedidos e Cardápio levam ao aviso", async () => {
    await expect(PaginaPedidos()).rejects.toThrow("IR PARA /painel/loja");
    await expect(PaginaCardapio()).rejects.toThrow("IR PARA /painel/loja");
  });

  it("não cria loja", async () => {
    const dados = { nome: "Minha", slug: "minha", telefone: "", endereco: "" };
    await expect(acoesLoja.salvarLoja(dados as never)).rejects.toThrow("IR PARA /painel");
    expect(gravacoes()).toEqual([]);
  });
});

describe("dono", () => {
  beforeEach(() => entrarComo("dono"));

  it("continua com os quatro itens no menu", async () => {
    expect(itensDoMenu(await pagina.layout())).toEqual([
      "Pedidos",
      "Dashboard",
      "Cardápio",
      "Loja",
    ]);
  });

  it("abre e fecha a loja como antes, sem depender do SQL 011", async () => {
    expect(await mudarAberta(false)).toEqual({ ok: true });
    expect(gravacoes()).toEqual([["lojas.update", { aberta: false }]]);
    expect(comandos).toContainEqual(["lojas.eq", "id", LOJA]);
    expect(comandos.some(([nome]) => nome.startsWith("funcionarios"))).toBe(false);
  });

  it("sem o SQL 011, a página Loja abre, e só a seção mostra o erro", async () => {
    respostas.funcionarios = { data: null, error: { code: "PGRST205", message: "x" } };
    const html = renderToStaticMarkup(await PaginaLoja());
    expect(html).toContain("Dados da loja");
    expect(html).toContain("Aparência do cardápio");
    expect(html).toContain("Não consegui carregar os funcionários.");
    expect(html).not.toContain("Adicionar funcionário");
  });

  it("sem loja ainda, vê Crie sua loja e não vê a seção", async () => {
    entrarComo("dono", false);
    const html = renderToStaticMarkup(await PaginaLoja());
    expect(html).toContain("Crie sua loja");
    expect(html).not.toContain("Funcionários");
  });
});

describe("validação", () => {
  const certo = { nome: " Bia ", email: " Bia@Exemplo.com ", senha: "12345678" };

  it("limpa o nome e o e-mail, mas não a senha", () => {
    expect(validarFuncionario({ ...certo, senha: " 123456 " })).toEqual({
      ok: true,
      dados: { nome: "Bia", email: "bia@exemplo.com", senha: " 123456 " },
    });
  });

  it.each([
    [{ nome: " " }, { nome: "Escreva o nome do funcionário." }],
    [{ nome: "a".repeat(61) }, { nome: "Use no máximo 60 letras." }],
    [{ email: "bia" }, { email: "Escreva um e-mail válido." }],
    [{ email: "bia@casa" }, { email: "Escreva um e-mail válido." }],
    [{ email: "bia@casa..com" }, { email: "Escreva um e-mail válido." }],
    [{ senha: "1234567" }, { senha: "A senha precisa ter pelo menos 8 caracteres." }],
    [{ senha: "a".repeat(73) }, { senha: "Use uma senha menor." }],
    [{ senha: "ã".repeat(37) }, { senha: "Use uma senha menor." }],
  ])("%j", (mudanca, erros) => {
    expect(validarFuncionario({ ...certo, ...mudanca })).toEqual({ ok: false, erros });
  });

  it("não quebra com tipo errado", () => {
    expect(validarFuncionario(null).ok).toBe(false);
    expect(validarFuncionario({ nome: 1, email: {}, senha: [] } as never).ok).toBe(false);
    expect(erroDaSenha({ length: 9 })).toBeTruthy();
  });
});

describe("cadastro pelo dono", () => {
  // O que o navegador mandar a mais é ignorado.
  const digitado = {
    nome: "Bia",
    email: "bia@exemplo.com",
    senha: SENHA,
    loja_id: OUTRA_LOJA,
    usuario_id: ATUAL,
    papel: "dono",
  };
  const cadastrar = () => acoesFuncionario.cadastrarFuncionario(digitado);
  const LIMITE = {
    ok: false,
    erros: {},
    geral: "Sua lanchonete já tem um funcionário.",
  };
  const FALHA = { ok: false, erros: {}, geral: "Não consegui salvar. Tente de novo." };

  beforeEach(() => {
    entrarComo("dono");
    respostas["secreto:funcionarios"] = { data: null };
  });
  /** A senha não pode aparecer em log nem em tabela. */
  afterEach(() => {
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(SENHA);
    expect(JSON.stringify(comandos)).not.toContain(SENHA);
  });

  it("cria o login confirmado, com o papel, e grava na loja do login", async () => {
    expect(await cadastrar()).toEqual({ ok: true });
    expect(admin.createUser.mock.calls).toEqual([
      [
        {
          email: "bia@exemplo.com",
          password: SENHA,
          email_confirm: true,
          app_metadata: { papel: "funcionario" },
        },
      ],
    ]);
    expect(gravacoes()).toEqual([
      [
        "secreto:funcionarios.insert",
        { loja_id: LOJA, usuario_id: NOVO, nome: "Bia", email: "bia@exemplo.com" },
      ],
    ]);
    expect(admin.deleteUser).not.toHaveBeenCalled();
  });

  it("limite de um: nem chega a criar o login", async () => {
    respostas["secreto:funcionarios"] = { data: { usuario_id: ATUAL } };
    expect(await cadastrar()).toEqual(LIMITE);
    semLogin();
    expect(gravacoes()).toEqual([]);
  });

  it("e-mail em uso é recusado sem mexer no login que já existia", async () => {
    admin.createUser.mockResolvedValue({
      data: { user: null },
      error: { code: "email_exists", message: "x" },
    });
    expect(await cadastrar()).toEqual({
      ok: false,
      erros: { email: "Este e-mail já está em uso." },
    });
    expect(gravacoes()).toEqual([]);
    expect(admin.updateUserById).not.toHaveBeenCalled();
    expect(admin.deleteUser).not.toHaveBeenCalled();
  });

  it("senha curta não chega ao Supabase", async () => {
    const curta = await acoesFuncionario.cadastrarFuncionario({
      ...digitado,
      senha: "1234567",
    });
    const erros = { senha: "A senha precisa ter pelo menos 8 caracteres." };
    expect(curta).toEqual({ ok: false, erros });
    expect(await acoesFuncionario.trocarSenha("1234567")).toEqual({ ok: false, erros });
    semLogin();
  });

  it.each([
    ["outro cadastro chegou antes", "23505", LIMITE],
    ["o banco falhou", "XX000", FALHA],
    ["a resposta se perdeu", "", FALHA],
  ])("se a linha falhar (%s), apaga só o login novo", async (_nome, code, resposta) => {
    respostas["secreto:funcionarios.insert"] = { error: { code, message: "x" } };
    expect(await cadastrar()).toEqual(resposta);
    expect(admin.deleteUser.mock.calls).toEqual([[NOVO]]);
  });

  it("se não der para conferir o limite, não cria nada", async () => {
    respostas["secreto:funcionarios"] = { data: null, error: { message: "sem rede" } };
    expect(await cadastrar()).toEqual(FALHA);
    semLogin();
  });

  it("trocar senha muda só a do funcionário desta loja", async () => {
    respostas["secreto:funcionarios"] = { data: { usuario_id: ATUAL } };
    expect(await acoesFuncionario.trocarSenha(SENHA)).toEqual({ ok: true });
    expect(admin.updateUserById.mock.calls).toEqual([[ATUAL, { password: SENHA }]]);
    expect(comandos).toContainEqual(["secreto:funcionarios.eq", "loja_id", LOJA]);
  });

  it("trocar senha sem funcionário não mexe em login nenhum", async () => {
    expect(await acoesFuncionario.trocarSenha(SENHA)).toEqual(FALHA);
    semLogin();
  });

  it("excluir apaga só o login do funcionário desta loja", async () => {
    respostas["secreto:funcionarios"] = { data: { usuario_id: ATUAL } };
    expect(await acoesFuncionario.excluirFuncionario()).toEqual({ ok: true });
    expect(admin.deleteUser.mock.calls).toEqual([[ATUAL]]);
    expect(comandos).toContainEqual(["secreto:funcionarios.eq", "loja_id", LOJA]);
    expect(gravacoes()).toEqual([]);
  });

  it("se excluir falhar, avisa e nada muda", async () => {
    respostas["secreto:funcionarios"] = { data: { usuario_id: ATUAL } };
    admin.deleteUser.mockResolvedValue({ data: null, error: { message: "x" } });
    expect(await acoesFuncionario.excluirFuncionario()).toEqual({
      ok: false,
      erro: "Não consegui excluir. Tente de novo.",
    });
    expect(gravacoes()).toEqual([]);
  });
});

describe("seção Funcionários", () => {
  const secao = (busca: BuscaFuncionario) =>
    renderToStaticMarkup(createElement(Funcionarios, { busca }));

  it("sem ninguém, oferece o cadastro", () => {
    const html = secao({ ok: true, funcionario: null });
    expect(html).toContain("Você pode cadastrar 1 funcionário.");
    expect(html).toContain("Nenhum funcionário cadastrado.");
    expect(html).toContain("Adicionar funcionário");
    expect(html).not.toContain("Limite de 1");
  });

  it("com um, mostra quem é e esconde o cadastro", () => {
    const funcionario = { nome: "Bia", email: "bia@exemplo.com" };
    const html = secao({ ok: true, funcionario });
    expect(html).toContain("Bia</span>");
    expect(html).toContain("bia@exemplo.com</span>");
    expect(html).toContain("Trocar senha</button>");
    expect(html).toContain("Excluir</button>");
    expect(html).toContain("Limite de 1 funcionário atingido.");
    expect(html).not.toContain("Adicionar funcionário");
  });

  it("a janela de cadastro pede tudo; a de trocar senha, só a senha", () => {
    const rotulos = (soSenha: boolean) => {
      const html = renderToStaticMarkup(
        createElement(FormularioFuncionario, { soSenha, aoFechar: () => {} }),
      );
      expect(html).toContain('type="password"');
      expect(html).toContain("Mostrar</button>");
      expect(html).toContain("Passe o e-mail e a senha ao funcionário.");
      return [...html.matchAll(/<label[^>]*>([^<]*)/g)].map(([, rotulo]) => rotulo);
    };
    expect(rotulos(false)).toEqual(["Nome", "E-mail", "Senha"]);
    expect(rotulos(true)).toEqual(["Senha"]);
  });
});
