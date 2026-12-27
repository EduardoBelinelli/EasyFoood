import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enviarPedido } from "@/app/loja/[slug]/acoes";
import {
  criar,
  entrar,
  pedirDeNovo,
  removerEndereco,
  sair,
  salvarNome,
} from "@/app/loja/[slug]/acoes-conta";
import { Carrinho } from "@/app/loja/[slug]/carrinho";
import { deixarParaAbrir } from "@/app/loja/[slug]/carrinho-repetido";
import { LojaCliente } from "@/app/loja/[slug]/loja-cliente";
import { GET } from "@/app/loja/[slug]/pedidos/dados/route";
import { Lista, MeusPedidos } from "@/app/loja/[slug]/pedidos/meus-pedidos";
import PaginaLoja from "@/app/loja/[slug]/page";
import PaginaPerfil from "@/app/loja/[slug]/perfil/page";
import PaginaMeusPedidos, { metadata } from "@/app/loja/[slug]/pedidos/page";
import { Acompanhamento } from "@/app/pedido/[codigo]/acompanhamento";
import { montarCarrinho, type ItemCarrinho } from "@/lib/carrinho";
import { buscarConta } from "@/lib/conta-cliente";
import type { CardapioCliente, PedidoCliente } from "@/lib/dados-cliente";
import { situacaoDoPedido } from "@/lib/etapas";
import { dataEHora } from "@/lib/horario";
import { mesmoUsuario, validarLogin } from "@/lib/login-cliente";
import {
  codigosGuardados,
  esquecerPedidos,
  guardarPedido,
  pedidosQueValem,
} from "@/lib/pedidos-navegador";
import { repetirPedido, type ItemDoPedido } from "@/lib/pedir-de-novo";
import { protegerSenha, senhaConfere } from "@/lib/senha-cliente";
import { mostrarTelefone, normalizarTelefone } from "@/lib/telefone";

const id = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const LOJA = id(1);
const OUTRA = id(2);
const PRODUTO = id(3);
const PRODUTO_2 = id(4);
const BACON = id(5);
const QUEIJO = id(6);
const CHAVE = id(7);
const FONE = "11912345678";
const SENHA = "Minha senha 1";
const LOGIN = { usuario: "João Silva", telefone: "(11) 91234-5678", senha: SENHA };

type Linha = Record<string, unknown>;

// Um banco pequeno na memória, com os filtros valendo de verdade, para conferir quem
// enxerga o quê. As linhas saem inteiras: cada tela é que precisa escolher os campos.
const { banco, falhas, cookies, rpc, refresh } = vi.hoisted(() => ({
  banco: {} as Record<string, Record<string, unknown>[]>,
  falhas: new Set<string>(),
  cookies: new Map<string, { value: string; opcoes?: object }>(),
  rpc: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("@/lib/supabase/secreta", () => {
  /** A conta com os favoritos dela, do último usado ao mais antigo, e o bairro de cada um. */
  const comEnderecos = (conta: Linha): Linha => ({
    nome: null,
    ...conta,
    enderecos_favoritos: (banco.enderecos_favoritos ?? [])
      .filter((e) => e.cliente_id === conta.id && e.loja_id === conta.loja_id)
      .toSorted((a, b) => Number(b.usado_em) - Number(a.usado_em))
      .map((e) => ({
        ...e,
        bairro: banco.bairros_entrega.find(({ id }) => id === e.bairro_id),
      })),
  });
  function tabela(nome: string) {
    const filtros: ((linha: Linha) => boolean)[] = [];
    let mudanca: Linha | null = null;
    let apagar = false;
    let nova: Linha | null = null;
    let conflito: string[] = [];
    let soNova = false;
    let limite = Infinity;
    let recente = false;
    let uma = false;

    function executar() {
      if (falhas.has(nome)) return { data: null, error: { message: "segredo interno" } };
      const linhas = (banco[nome] ??= []);
      if (nova) {
        const { ...valores } = nova;
        let linha = linhas.find((l) => conflito.every((c) => l[c] === valores[c]));
        if (linha && soNova) return { data: null, error: null };
        if (!linha) linhas.push((linha = { id: crypto.randomUUID(), ...valores }));
        return { data: linha, error: null };
      }
      let achadas = linhas.filter((linha) => filtros.every((passa) => passa(linha)));
      if (mudanca) achadas.forEach((linha) => Object.assign(linha, mudanca));
      if (apagar) banco[nome] = linhas.filter((linha) => !achadas.includes(linha));
      if (nome === "clientes") achadas = achadas.map(comEnderecos);
      if (recente) {
        achadas = achadas.toSorted((a, b) =>
          String(b.criado_em).localeCompare(String(a.criado_em)),
        );
      }
      achadas = achadas.slice(0, limite);
      return { data: uma ? (achadas[0] ?? null) : achadas, error: null };
    }

    const corrente = {
      select: () => corrente,
      overrideTypes: () => corrente,
      eq: (c: string, v: unknown) => (filtros.push((l) => l[c] === v), corrente),
      is: (c: string, v: unknown) => (filtros.push((l) => (l[c] ?? null) === v), corrente),
      not: (c: string, _is: string, v: unknown) => (
        filtros.push((l) => (l[c] ?? null) !== v), corrente
      ),
      in: (c: string, vs: unknown[]) => (filtros.push((l) => vs.includes(l[c])), corrente),
      order: (c: string, o?: { ascending?: boolean }) => {
        if (c === "criado_em" && o?.ascending === false) recente = true;
        return corrente;
      },
      limit: (n: number) => ((limite = n), corrente),
      update: (v: Linha) => ((mudanca = v), corrente),
      delete: () => ((apagar = true), corrente),
      upsert: (v: Linha, o: { onConflict: string; ignoreDuplicates?: boolean }) => {
        nova = v;
        soNova = o.ignoreDuplicates === true;
        conflito = o.onConflict.split(",");
        return corrente;
      },
      maybeSingle: () => ((uma = true), corrente),
      single: () => ((uma = true), corrente),
      then: (pronto: (r: unknown) => void) => pronto(executar()),
    };
    return corrente;
  }
  return {
    criarClienteSecreto: () => ({ from: tabela, rpc }),
    temChaveSecreta: () => true,
  };
});
// O cálculo de verdade, mas barato: aqui não importa que ele demore.
vi.mock("node:crypto", async (original) => {
  const crypto = await original<typeof import("node:crypto")>();
  return {
    ...crypto,
    scrypt: (
      senha: string,
      sal: Buffer,
      tamanho: number,
      _custo: object,
      fim: (erro: Error | null, hash: Buffer) => void,
    ) => crypto.scrypt(senha, sal, tamanho, { N: 2 }, fim),
  };
});
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (nome: string) => cookies.get(nome),
    set: (nome: string, value: string, opcoes: object) =>
      cookies.set(nome, { value, opcoes }),
    delete: (nome: string) => cookies.delete(nome),
  }),
}));
vi.mock("next/cache", () => ({ refresh }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({}),
  unstable_rethrow: () => {},
  notFound: () => {
    throw new Error("404");
  },
}));

// Tudo o que as telas da conta não podem mostrar.
const PESSOAIS = {
  cliente_nome: "Ana Segredo",
  endereco_entrega: "Rua Secreta, 10",
  entrega_bairro: "Bairro Secreto",
  entrega_referencia: "perto do segredo",
  observacao: "obs secreta do pedido",
  cliente_email: "segredo@exemplo.com",
};
const PROIBIDO =
  /segred|secret|cliente_|clienteId|endereco|bairro|referencia|observa|e-?mail/i;

function pedido(n: number, mudanca: Linha = {}): Linha {
  return {
    ...PESSOAIS,
    id: id(n + 1000),
    codigo: id(n + 2000),
    loja_id: LOJA,
    cliente_id: null,
    cliente_telefone: "(11) 91234-5678",
    numero: n,
    criado_em: new Date(Date.UTC(2026, 11, 1, 0, n)).toISOString(),
    status: "novo",
    pagamento_status: "pago",
    tipo: "entrega",
    total_centavos: 1690,
    pedido_itens: [
      {
        produto_id: PRODUTO,
        nome: "X-Burger",
        quantidade: 2,
        observacao: "obs secreta do item",
        opcoes: [{ id: BACON, grupo: "Adicionais", nome: "Bacon", preco_centavos: 400 }],
      },
    ],
    ...mudanca,
  };
}
const codigo = (n: number) => id(n + 2000);
const sessaoDe = (slug: string) => cookies.get(`cliente-${slug}`)?.value;
const contaDe = (slug: string) =>
  banco.clientes?.find(({ sessao }) => sessao === sessaoDe(slug))?.id;

/** O mesmo que a função do sql/012, que é testada à parte num banco de verdade. */
function tentarEntrar({ p_loja_id, p_telefone }: Linha) {
  if (falhas.has("tentar_entrar")) return { data: null, error: { message: "segredo" } };
  const conta = banco.clientes?.find(
    (c) => c.loja_id === p_loja_id && c.telefone === p_telefone && c.senha_hash,
  );
  if (!conta) return { data: null, error: null };
  const ate = conta.bloqueado_ate as number | null | undefined;
  if (ate && ate > Date.now()) return { data: { bloqueada: true }, error: null };
  conta.tentativas = ate ? 1 : Number(conta.tentativas ?? 0) + 1;
  conta.bloqueado_ate = Number(conta.tentativas) >= 5 ? Date.now() + 900_000 : null;
  const { id, usuario, senha_hash, sessao } = conta;
  return { data: { id, usuario, senha_hash, sessao }, error: null };
}

let ultimoUso = 0;
/** O mesmo que a função do sql/016, que é testada à parte num banco de verdade. */
function usarEndereco(p: Linha) {
  if (falhas.has("usar_endereco")) {
    return { data: null, error: { code: "XX000", message: "fora do ar" } };
  }
  const igual = (um: unknown, outro: unknown) =>
    String(um).trim().toLowerCase() === String(outro).trim().toLowerCase();
  const todos = (banco.enderecos_favoritos ??= []);
  const meus = todos.filter(
    (e) => e.loja_id === p.p_loja_id && e.cliente_id === p.p_cliente_id,
  );
  // Nunca repete: dois usos podem cair no mesmo milissegundo.
  const usado_em = (ultimoUso = Math.max(ultimoUso + 1, Date.now()));
  const achado = meus.find(
    (e) =>
      e.bairro_id === p.p_bairro_id && igual(e.rua, p.p_rua) && igual(e.numero, p.p_numero),
  );
  if (achado) Object.assign(achado, { usado_em });
  else if (p.p_favoritar && meus.length < 5) {
    todos.push({
      ...{ id: crypto.randomUUID(), loja_id: p.p_loja_id, cliente_id: p.p_cliente_id },
      ...{ bairro_id: p.p_bairro_id, rua: p.p_rua, numero: p.p_numero },
      ...{ referencia: p.p_referencia, usado_em },
    });
  }
  return { data: true, error: null };
}

beforeEach(() => {
  for (const nome of Object.keys(banco)) delete banco[nome];
  banco.lojas = [
    { id: LOJA, slug: "x-tudo", nome: "X-Tudo", cor: "azul", aberta: true },
    { id: OUTRA, slug: "outra", nome: "Outra", cor: "verde", aberta: true },
  ];
  falhas.clear();
  cookies.clear();
  refresh.mockClear();
  rpc.mockReset().mockImplementation(async (funcao: string, dados: Linha) =>
    funcao === "tentar_entrar"
      ? tentarEntrar(dados)
      : funcao === "usar_endereco"
        ? usarEndereco(dados)
        : { data: { codigo: CHAVE, na_conta: false }, error: null },
  );
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("telefone", () => {
  it.each([
    ["(11) 91234-5678", FONE],
    ["11912345678", FONE],
    ["+55 11 91234-5678", FONE],
    ["5511912345678", FONE],
    [" 11 91234 5678 ", FONE],
    ["(11) 3333-4444", "1133334444"],
    ["551133334444", "1133334444"],
    // 55 também é DDD.
    ["(55) 91234-5678", "55912345678"],
    ["5533334444", "5533334444"],
    ["+55 55 91234-5678", "55912345678"],
  ])("%s vira %s", (digitado, numeros) => {
    expect(normalizarTelefone(digitado)).toBe(numeros);
  });

  it.each([
    "", "abc", "91234-5678", "1234567", "+1 212 555 1234", "119123456789",
    "+55 91234-5678", "11 91234-5678 ramal 2", "(01) 91234-5678", null, 5, ["11912345678"],
  ])("inválido: %j", (digitado) => {
    expect(normalizarTelefone(digitado)).toBeNull();
  });

  it("aparece com DDD e hífen", () => {
    expect(mostrarTelefone(FONE)).toBe("(11) 91234-5678");
    expect(mostrarTelefone("1133334444")).toBe("(11) 3333-4444");
    expect(mostrarTelefone("")).toBe("");
  });
});

describe("os três dados", () => {
  it.each(["Ana", "João Silva", "ana.b-c_1", "123", "a".repeat(30), " Zé 1 "])(
    "usuário aceito: %j",
    (usuario) => {
      expect(validarLogin({ ...LOGIN, usuario })).toEqual({
        ok: true,
        dados: { usuario: usuario.trim(), telefone: FONE, senha: SENHA },
      });
    },
  );

  it.each(["", "ab", " ab ", "a".repeat(31), "ana@b", "<b>ana", "ana\nbia", 5, null])(
    "usuário recusado: %j",
    (usuario) => {
      expect(validarLogin({ ...LOGIN, usuario: usuario as never })).toEqual({
        ok: false,
        erros: { usuario: "Use de 3 a 30 letras ou números." },
      });
    },
  );

  it("cada campo com o seu erro; a senha não perde os espaços", () => {
    expect(validarLogin({ usuario: "", telefone: "1", senha: "1234567" })).toEqual({
      ok: false,
      erros: {
        usuario: "Use de 3 a 30 letras ou números.",
        telefone: "Escreva o telefone com DDD, como (11) 91234-5678.",
        senha: "A senha precisa ter pelo menos 8 caracteres.",
      },
    });
    expect(validarLogin({ ...LOGIN, senha: "ã".repeat(37) })).toMatchObject({
      erros: { senha: "Use uma senha menor." },
    });
    expect(validarLogin({ ...LOGIN, senha: " 123456 " })).toMatchObject({
      dados: { senha: " 123456 " },
    });
    expect(validarLogin(null).ok).toBe(false);
  });

  it("compara o usuário sem maiúscula, acento e espaço sobrando", () => {
    for (const igual of ["joao silva", "JOÃO  SILVA", " João Silva "]) {
      expect(mesmoUsuario(igual, "João Silva")).toBe(true);
    }
    expect(mesmoUsuario("joaosilva", "João Silva")).toBe(false);
  });

  it("a senha guardada não mostra a digitada e muda a cada conta", async () => {
    const [uma, outra] = await Promise.all([protegerSenha(SENHA), protegerSenha(SENHA)]);
    expect(uma).not.toBe(outra);
    expect(uma).not.toContain(SENHA);
    expect(await senhaConfere(SENHA, uma)).toBe(true);
    expect(await senhaConfere(SENHA, outra)).toBe(true);
    expect(await senhaConfere(SENHA.toLowerCase(), uma)).toBe(false);
    expect(await senhaConfere(`${SENHA} `, uma)).toBe(false);
    expect(await senhaConfere(SENHA, null)).toBe(false);
  });
});

const antiga = (mudanca: Linha = {}): Linha => ({
  id: id(50),
  loja_id: LOJA,
  telefone: FONE,
  usuario: null,
  senha_hash: null,
  sessao: id(60),
  ...mudanca,
});

describe("criar conta", () => {
  it("guarda o usuário como foi escrito, a senha protegida e já abre a conta", async () => {
    expect(await criar("x-tudo", LOGIN, [])).toEqual({ ok: true, passados: [] });
    const [conta] = banco.clientes;
    expect(conta).toMatchObject({ loja_id: LOJA, telefone: FONE, usuario: "João Silva" });
    expect(JSON.stringify(conta)).not.toContain(SENHA);
    expect(await senhaConfere(SENHA, conta.senha_hash as string)).toBe(true);
    expect(contaDe("x-tudo")).toBe(conta.id);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("telefone que já tem senha: avisa e não muda nada", async () => {
    await criar("x-tudo", LOGIN, []);
    cookies.clear();
    const antes = structuredClone(banco.clientes);
    expect(
      await criar("x-tudo", { ...LOGIN, usuario: "Outro", senha: "outra senha" }, []),
    ).toEqual({
      ok: false,
      geral: "Este telefone já tem conta nesta loja. Toque em Entrar.",
    });
    expect(banco.clientes).toEqual(antes);
    expect(cookies.size).toBe(0);
  });

  it("conta antiga é completada, com outra sessão e os mesmos pedidos", async () => {
    banco.clientes = [antiga()];
    banco.pedidos = [pedido(1, { cliente_id: id(50) })];
    expect(await criar("x-tudo", LOGIN, [])).toEqual({ ok: true, passados: [] });
    expect(banco.clientes).toHaveLength(1);
    expect(banco.clientes[0]).toMatchObject({ id: id(50), usuario: "João Silva" });
    expect(banco.clientes[0].sessao).not.toBe(id(60));
    expect(contaDe("x-tudo")).toBe(id(50));
    expect(banco.pedidos[0].cliente_id).toBe(id(50));
  });

  it.each([
    ["conta nova", []],
    ["conta antiga", [antiga()]],
  ])("dois toques ao mesmo tempo, %s: uma conta só e uma senha só", async (_nome, contas) => {
    banco.clientes = structuredClone(contas);
    const senhas = ["primeira senha", "segunda senha"];
    const respostas = await Promise.all(
      senhas.map((senha) => criar("x-tudo", { ...LOGIN, senha }, [])),
    );
    expect(respostas.map(({ ok }) => ok).toSorted()).toEqual([false, true]);
    expect(banco.clientes).toHaveLength(1);
    const venceu = senhas[respostas.findIndex(({ ok }) => ok)];
    expect(await senhaConfere(venceu, banco.clientes[0].senha_hash as string)).toBe(true);
  });

  it("dados inválidos não chegam ao banco", async () => {
    const ruim = { usuario: "a", telefone: "1234", senha: "curta" };
    for (const acao of [criar, entrar]) {
      expect(await acao("x-tudo", ruim, [])).toEqual({
        ok: false,
        erros: {
          usuario: "Use de 3 a 30 letras ou números.",
          telefone: "Escreva o telefone com DDD, como (11) 91234-5678.",
          senha: "A senha precisa ter pelo menos 8 caracteres.",
        },
      });
    }
    expect(banco.clientes).toBeUndefined();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("loja que não existe não cria conta", async () => {
    expect((await criar("nao-existe", LOGIN, [])).ok).toBe(false);
    expect((await criar(["x-tudo"] as never, LOGIN, [])).ok).toBe(false);
    expect(banco.clientes).toBeUndefined();
  });
});

describe("entrar", () => {
  const ERRADO = { ok: false, geral: "Usuário, telefone ou senha incorretos." };
  const BLOQUEADA = {
    ok: false,
    geral: "Muitas tentativas. Tente de novo em 15 minutos.",
  };
  const errar = () => entrar("x-tudo", { ...LOGIN, senha: "senha errada" }, []);

  beforeEach(async () => {
    await criar("x-tudo", LOGIN, []);
    cookies.clear();
  });

  it.each([
    LOGIN,
    { ...LOGIN, usuario: "  joao SILVA " },
    { ...LOGIN, telefone: "+55 11 91234-5678" },
  ])("com os três certos: %j", async (digitado) => {
    expect(await entrar("x-tudo", digitado, [])).toEqual({ ok: true, passados: [] });
    expect(contaDe("x-tudo")).toBe(banco.clientes[0].id);
  });

  it.each([
    ["usuário", "x-tudo", { usuario: "Maria" }],
    ["telefone, sem conta", "x-tudo", { telefone: "11988887777" }],
    ["senha", "x-tudo", { senha: "outra senha" }],
    ["senha com maiúscula trocada", "x-tudo", { senha: SENHA.toUpperCase() }],
    ["senha com espaço a mais", "x-tudo", { senha: `${SENHA} ` }],
    ["loja", "outra", {}],
  ])("%s: o mesmo erro, sem abrir nem criar conta", async (_nome, slug, mudanca) => {
    expect(await entrar(slug, { ...LOGIN, ...mudanca }, [])).toEqual(ERRADO);
    expect(cookies.size).toBe(0);
    expect(banco.clientes).toHaveLength(1);
  });

  it("conta antiga, sem senha: o mesmo erro, e ela continua sem senha", async () => {
    banco.clientes = [antiga()];
    expect(await entrar("x-tudo", LOGIN, [])).toEqual(ERRADO);
    expect(banco.clientes).toEqual([antiga()]);
    expect(cookies.size).toBe(0);
  });

  it("5 erros bloqueiam até os dados certos; insistir não aumenta o prazo", async () => {
    for (let vez = 0; vez < 5; vez++) expect(await errar()).toEqual(ERRADO);
    const { bloqueado_ate } = banco.clientes[0];
    expect(await entrar("x-tudo", LOGIN, [])).toEqual(BLOQUEADA);
    expect(await errar()).toEqual(BLOQUEADA);
    expect(banco.clientes[0].bloqueado_ate).toBe(bloqueado_ate);
    expect(cookies.size).toBe(0);

    // Passado o prazo, a contagem recomeça do zero.
    banco.clientes[0].bloqueado_ate = Date.now() - 1;
    expect(await errar()).toEqual(ERRADO);
    expect(banco.clientes[0].tentativas).toBe(1);
    expect((await entrar("x-tudo", LOGIN, [])).ok).toBe(true);
  });

  it("4 erros e um acerto zeram a contagem", async () => {
    for (let vez = 0; vez < 4; vez++) await errar();
    expect((await entrar("x-tudo", LOGIN, [])).ok).toBe(true);
    expect(banco.clientes[0]).toMatchObject({ tentativas: 0, bloqueado_ate: null });
  });

  it("tentativas ao mesmo tempo não passam do limite", async () => {
    const respostas = await Promise.all(Array.from({ length: 12 }, errar));
    const geral = respostas.map((resposta) => !resposta.ok && resposta.geral);
    expect(geral.filter((texto) => texto === ERRADO.geral)).toHaveLength(5);
    expect(geral.filter((texto) => texto === BLOQUEADA.geral)).toHaveLength(7);
  });

  it("o mesmo telefone em duas lojas são duas contas, com cookies separados", async () => {
    await entrar("x-tudo", LOGIN, []);
    await criar("outra", LOGIN, []);
    expect(banco.clientes.map(({ loja_id }) => loja_id)).toEqual([LOJA, OUTRA]);
    expect(contaDe("x-tudo")).not.toBe(contaDe("outra"));
    await sair("outra");
    expect([...cookies.keys()]).toEqual(["cliente-x-tudo"]);
    expect(await buscarConta("x-tudo")).not.toBeNull();
    expect(await buscarConta("outra")).toBeNull();
  });

  it.each([
    ["production", true],
    ["development", false],
  ])("o cookie guarda só a sessão; em %s, secure é %s", async (ambiente, secure) => {
    vi.stubEnv("NODE_ENV", ambiente);
    await entrar("x-tudo", LOGIN, []);
    expect(banco.clientes[0].sessao).not.toBe(banco.clientes[0].id);
    expect(cookies.get("cliente-x-tudo")).toEqual({
      value: banco.clientes[0].sessao,
      opcoes: {
        httpOnly: true,
        sameSite: "lax",
        secure,
        maxAge: 180 * 24 * 60 * 60,
        path: "/",
      },
    });
  });

  it.each(["lojas", "clientes", "tentar_entrar"])(
    "falha em %s vira o aviso geral, sem abrir sessão nem mostrar a senha no log",
    async (onde) => {
      falhas.add(onde);
      const geral = "Não consegui entrar. Tente de novo.";
      expect(await entrar("x-tudo", LOGIN, [])).toEqual({ ok: false, geral });
      if (onde !== "tentar_entrar") {
        expect(await criar("x-tudo", LOGIN, [])).toEqual({ ok: false, geral });
      }
      expect(cookies.size).toBe(0);
      const log = vi.mocked(console.error).mock.calls.flat().map(String).join();
      expect(log).toContain("Falha ao");
      expect(log).not.toContain(SENHA);
    },
  );
});

describe("sessão", () => {
  const conta = antiga({ usuario: "João", senha_hash: "x.y" });
  beforeEach(() => {
    banco.clientes = [
      conta,
      { ...conta, id: id(51), loja_id: OUTRA, sessao: id(61) },
      antiga({ id: id(52), telefone: "1133334444", sessao: id(62) }),
    ];
  });

  it("cookie da própria loja vale", async () => {
    cookies.set("cliente-x-tudo", { value: id(60) });
    expect(await buscarConta("x-tudo")).toEqual({
      id: id(50),
      lojaId: LOJA,
      usuario: "João",
      telefone: FONE,
      nome: null,
      enderecos: [],
    });
  });

  it.each([
    ["sem cookie", undefined],
    ["com lixo", "abc' or 1=1"],
    ["antigo, com o id da conta", id(50)],
    ["de outra loja", id(61)],
    ["de conta sem senha", id(62)],
    ["de conta excluída", id(99)],
  ])("%s é como não ter conta", async (_nome, value) => {
    if (value) cookies.set("cliente-x-tudo", { value });
    expect(await buscarConta("x-tudo")).toBeNull();
    expect((await pedirDeNovo("x-tudo", codigo(1))).ok).toBe(false);
  });
});

describe("pedido com e sem conta", () => {
  const digitado = {
    nome: "Ana",
    telefone: "(11) 98888-7777",
    tipo: "retirada" as const,
    bairroId: "",
    rua: "",
    numero: "",
    referencia: "",
    observacao: "",
  };
  const itens = [{ produtoId: PRODUTO, quantidade: 1, observacao: "", opcoes: [] }];

  it("sem conta, não manda conta nenhuma, mesmo que o navegador invente uma", async () => {
    const extra = { ...digitado, cliente_id: id(50), clienteId: id(50), p_cliente_id: id(50) };
    expect(await enviarPedido("x-tudo", CHAVE, extra, itens, 1000)).toEqual({
      ok: true,
      codigo: CHAVE,
      naConta: false,
    });
    expect(rpc.mock.lastCall?.[1].p_cliente_id).toBeNull();
    expect(JSON.stringify(rpc.mock.lastCall)).not.toContain(id(50));
  });

  it("com conta, manda a da sessão e o telefone digitado só para este pedido", async () => {
    await criar("x-tudo", LOGIN, []);
    rpc.mockResolvedValue({ data: { codigo: CHAVE, na_conta: true }, error: null });
    const extra = { ...digitado, cliente_id: id(50) };
    expect(await enviarPedido("x-tudo", CHAVE, extra, itens, 1000)).toMatchObject({
      naConta: true,
    });
    expect(rpc.mock.lastCall?.[1]).toMatchObject({
      p_cliente_id: contaDe("x-tudo"),
      p_telefone: "(11) 98888-7777",
    });
    expect(banco.clientes[0].telefone).toBe(FONE);
  });

  it("a conta de uma loja não vai no pedido de outra", async () => {
    await criar("outra", LOGIN, []);
    await enviarPedido("x-tudo", CHAVE, digitado, itens, 1000);
    expect(rpc.mock.lastCall?.[1].p_cliente_id).toBeNull();
  });

  it.each(["id da conta", "sessão de outra loja"])(
    "cookie com %s: o pedido segue sem conta",
    async (qual) => {
      await criar("x-tudo", LOGIN, []);
      await criar("outra", LOGIN, []);
      const value = qual === "id da conta" ? contaDe("x-tudo") : sessaoDe("outra");
      cookies.set("cliente-x-tudo", { value: String(value) });
      expect((await enviarPedido("x-tudo", CHAVE, digitado, itens, 1000)).ok).toBe(true);
      expect(rpc.mock.lastCall?.[1].p_cliente_id).toBeNull();
    },
  );

  it("se não der para conferir a conta, avisa em vez de perder a ligação", async () => {
    await criar("x-tudo", LOGIN, []);
    falhas.add("clientes");
    rpc.mockClear();
    expect(await enviarPedido("x-tudo", CHAVE, digitado, itens, 1000)).toMatchObject({
      ok: false,
      geral: expect.any(String),
    });
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("nome e endereços da conta", () => {
  const CENTRO = id(80);
  const JARDIM = id(81);
  const LONGE = id(82);
  const FALHA = { ok: false, erro: "Não consegui salvar. Tente de novo." };
  const digitado = {
    ...{ nome: "Ana", telefone: "(11) 98888-7777", tipo: "entrega" as const },
    ...{ bairroId: CENTRO, rua: "Rua das Flores", numero: "12" },
    ...{ referencia: "portão azul", observacao: "" },
  };
  const itens = [{ produtoId: PRODUTO, quantidade: 1, observacao: "", opcoes: [] }];
  const enviar = (
    uso?: Parameters<typeof enviarPedido>[5],
    mudanca: object = {},
    slug = "x-tudo",
  ) => enviarPedido(slug, CHAVE, { ...digitado, ...mudanca }, itens, 1000, uso);
  const favorito = (n: number, mudanca: Linha = {}): Linha => ({
    ...{ id: id(n + 3000), loja_id: LOJA, cliente_id: contaDe("x-tudo") },
    ...{ bairro_id: CENTRO, rua: `Rua ${n}`, numero: "1", referencia: "", usado_em: n },
    ...mudanca,
  });
  const chamadas = () => rpc.mock.calls.map(([funcao]) => funcao);
  const perfil = async () =>
    renderToStaticMarkup(
      await PaginaPerfil({
        params: Promise.resolve({ slug: "x-tudo" }),
        searchParams: Promise.resolve({}),
      }),
    );

  beforeEach(async () => {
    banco.bairros_entrega = [
      { id: CENTRO, loja_id: LOJA, nome: "Centro" },
      { id: JARDIM, loja_id: LOJA, nome: "Jardim" },
      { id: LONGE, loja_id: OUTRA, nome: "Longe" },
    ];
    await criar("x-tudo", LOGIN, []);
    rpc.mockClear();
    refresh.mockClear();
  });

  it("nome: vazio e 81 letras são recusados; 80 entram, sem os espaços em volta", async () => {
    for (const vazio of ["", "   ", null as never, 5 as never]) {
      expect(await salvarNome("x-tudo", vazio)).toEqual({
        ok: false,
        erro: "Escreva seu nome.",
      });
    }
    expect(await salvarNome("x-tudo", "a".repeat(81))).toEqual({
      ok: false,
      erro: "Use no máximo 80 letras.",
    });
    expect(banco.clientes[0].nome).toBeUndefined();
    expect(await salvarNome("x-tudo", ` ${"a".repeat(80)} `)).toEqual({ ok: true });
    expect(banco.clientes[0].nome).toBe("a".repeat(80));
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("nome: muda só a conta aberta, naquela loja", async () => {
    await criar("outra", LOGIN, []);
    await salvarNome("x-tudo", "Ana");
    expect(banco.clientes.map(({ nome }) => nome)).toEqual(["Ana", undefined]);
    const html = await perfil();
    expect(html).toContain("Olá, Ana!");
    expect(html).not.toMatch(/Editar|Adicionar nome/);
  });

  it("nome: só é salvo uma vez, mesmo por chamada direta ou com duas abas juntas", async () => {
    await Promise.all([salvarNome("x-tudo", "Ana"), salvarNome("x-tudo", "Bia")]);
    expect(banco.clientes[0].nome).toBe("Ana");
    refresh.mockClear();
    await salvarNome("x-tudo", "Outra");
    expect(banco.clientes[0].nome).toBe("Ana");
    expect(refresh).toHaveBeenCalledOnce(); // a segunda aba passa a mostrar o que valeu
    expect(await perfil()).toContain("Olá, Ana!");
  });

  it("pedido: vale o nome da conta, e não o que o navegador mandou", async () => {
    const nomeNoPedido = async (nome: string) => {
      await enviar(undefined, { nome });
      return rpc.mock.lastCall?.[1].p_nome;
    };
    // Sem nome na conta, vale o digitado, e ele não vira o nome da conta.
    expect(await nomeNoPedido("Digitado")).toBe("Digitado");
    expect(banco.clientes[0].nome).toBeUndefined();
    await salvarNome("x-tudo", "Ana");
    expect(await nomeNoPedido("Forjado")).toBe("Ana");
    await sair("x-tudo");
    expect(await nomeNoPedido("Sem conta")).toBe("Sem conta");
    expect(banco.clientes[0].nome).toBe("Ana");
  });

  it("criar a conta de novo não troca o nome de usuário", async () => {
    const outro = { ...LOGIN, usuario: "Outro Nome", senha: "outra senha 1" };
    expect((await criar("x-tudo", outro, [])).ok).toBe(false);
    expect(banco.clientes[0].usuario).toBe(LOGIN.usuario);
  });

  it("nunca aproveita nome nem endereço de um pedido antigo", async () => {
    banco.pedidos = [pedido(1, { cliente_id: contaDe("x-tudo") })];
    const html = await perfil();
    expect(html).toContain(">Adicionar nome<");
    expect(html).not.toContain("Olá");
    expect(html).toContain(
      "Nenhum endereço salvo. Ao finalizar um pedido, marque Favoritar este endereço.",
    );
    expect(html).not.toMatch(/segred|secret/i);
  });

  it("salva o endereço só depois de o pedido ser criado", async () => {
    expect((await enviar("favoritar")).ok).toBe(true);
    expect(chamadas()).toEqual(["criar_pedido", "usar_endereco"]);
    expect((await buscarConta("x-tudo"))?.enderecos).toEqual([
      {
        ...{ id: expect.any(String), bairroId: CENTRO, bairro: "Centro" },
        ...{ rua: "Rua das Flores", numero: "12", referencia: "portão azul" },
      },
    ]);
    expect(await perfil()).toContain("Rua das Flores, 12 - Centro");
  });

  it.each([
    ["recusado", { data: { erro: "bairro_indisponivel" }, error: null }],
    ["com falha do banco", { data: null, error: { code: "XX000", message: "caiu" } }],
  ])("pedido %s não salva endereço", async (_nome, resposta) => {
    rpc.mockResolvedValue(resposta);
    expect((await enviar("favoritar")).ok).toBe(false);
    expect(chamadas()).toEqual(["criar_pedido"]);
  });

  it("sem marcar a caixa, na retirada e sem conta: nenhuma ida a mais", async () => {
    await enviar();
    await enviar("favoritar", { tipo: "retirada" });
    await sair("x-tudo");
    await enviar("favoritar");
    expect(chamadas()).toEqual(["criar_pedido", "criar_pedido", "criar_pedido"]);
  });

  it("repetido não duplica e vira o último usado", async () => {
    banco.enderecos_favoritos = [
      favorito(1, { rua: "Rua das Flores", numero: "12" }),
      favorito(2),
    ];
    await enviar("favoritar", { rua: " RUA das flores " });
    expect(banco.enderecos_favoritos).toHaveLength(2);
    const ruas = async () =>
      (await buscarConta("x-tudo"))?.enderecos.map(({ rua }) => rua);
    expect(await ruas()).toEqual(["Rua das Flores", "Rua 2"]);
    // Pedir com um favorito já escolhido também muda a data, mas não cria nenhum.
    await enviar("ja-favorito", { rua: "Rua 2", numero: "1" });
    expect(await ruas()).toEqual(["Rua 2", "Rua das Flores"]);
    await enviar("ja-favorito", { rua: "Rua removida" });
    expect(banco.enderecos_favoritos).toHaveLength(2);
  });

  it("com 5, o pedido segue e o sexto não entra", async () => {
    banco.enderecos_favoritos = [1, 2, 3, 4, 5].map((n) => favorito(n));
    expect((await enviar("favoritar")).ok).toBe(true);
    expect(banco.enderecos_favoritos).toHaveLength(5);
  });

  it("se salvar falhar, o pedido segue e o registro não mostra o endereço", async () => {
    falhas.add("usar_endereco");
    expect(await enviar("favoritar")).toEqual({
      ok: true,
      codigo: CHAVE,
      naConta: false,
    });
    const log = vi.mocked(console.error).mock.calls.flat().map(String).join();
    expect(log).toContain("Falha ao salvar o endereço favorito");
    expect(log).not.toMatch(/Flores|portão|Ana/);
  });

  it("a conta que salva é a da sessão, mesmo que o navegador mande outra", async () => {
    const extra = { cliente_id: id(50), clienteId: id(50), loja_id: OUTRA };
    await enviar("favoritar", extra);
    expect(rpc.mock.lastCall).toEqual([
      "usar_endereco",
      expect.objectContaining({
        p_cliente_id: contaDe("x-tudo"),
        p_loja_id: LOJA,
        p_favoritar: true,
      }),
    ]);
    // A conta desta loja não vale na outra.
    rpc.mockClear();
    await enviar("favoritar", { bairroId: LONGE }, "outra");
    expect(chamadas()).toEqual(["criar_pedido"]);
  });

  it("não lê nem remove endereço de outra conta ou de outra loja, mesmo com o id", async () => {
    await criar("outra", LOGIN, []);
    banco.enderecos_favoritos = [
      favorito(1),
      favorito(2, { cliente_id: id(77), rua: "Rua alheia" }),
      favorito(3, {
        ...{ loja_id: OUTRA, cliente_id: contaDe("outra") },
        ...{ bairro_id: LONGE, rua: "Rua longe" },
      }),
    ];
    const ruas = async (slug: string) =>
      (await buscarConta(slug))?.enderecos.map(({ rua }) => rua);
    expect(await ruas("x-tudo")).toEqual(["Rua 1"]);
    expect(await ruas("outra")).toEqual(["Rua longe"]);
    await removerEndereco("x-tudo", id(3002));
    await removerEndereco("x-tudo", id(3003));
    expect(banco.enderecos_favoritos).toHaveLength(3);
    expect(await removerEndereco("x-tudo", "lixo")).toEqual(FALHA);
    expect(await removerEndereco("x-tudo", id(3001))).toEqual({ ok: true });
    expect(await ruas("x-tudo")).toEqual([]);
    expect(banco.enderecos_favoritos).toHaveLength(2);
  });

  it("sem sessão, nada é devolvido nem mudado", async () => {
    await salvarNome("x-tudo", "Ana");
    banco.enderecos_favoritos = [favorito(1)];
    await sair("x-tudo");
    expect(await buscarConta("x-tudo")).toBeNull();
    expect(await salvarNome("x-tudo", "Outra")).toEqual(FALHA);
    expect(await removerEndereco("x-tudo", id(3001))).toEqual(FALHA);
    expect(banco.clientes[0].nome).toBe("Ana");
    expect(banco.enderecos_favoritos).toHaveLength(1);
    expect(await perfil()).not.toMatch(/Ana|Rua 1/);
  });

  it("falha do banco vira aviso", async () => {
    falhas.add("clientes");
    expect(await salvarNome("x-tudo", "Ana")).toEqual(FALHA);
    expect(await removerEndereco("x-tudo", id(3001))).toEqual(FALHA);
  });

  it("o cardápio recebe só nome, telefone e endereços, e só com a conta aberta", async () => {
    await salvarNome("x-tudo", "Ana");
    banco.enderecos_favoritos = [favorito(1)];
    const recebido = async () => {
      const pagina = await PaginaLoja({
        params: Promise.resolve({ slug: "x-tudo" }),
        searchParams: Promise.resolve({}),
      });
      return pagina.props as { conta: unknown; cardapio: unknown };
    };
    const { conta, cardapio } = await recebido();
    expect(conta).toEqual({
      nome: "Ana",
      telefone: FONE,
      enderecos: [
        {
          ...{ id: id(3001), bairroId: CENTRO, bairro: "Centro" },
          ...{ rua: "Rua 1", numero: "1", referencia: "" },
        },
      ],
    });
    // O que fica guardado no servidor para todos.
    expect(JSON.stringify(cardapio)).not.toMatch(/Ana|Rua 1/);
    await sair("x-tudo");
    expect((await recebido()).conta).toBeNull();
  });
});

describe("passar pedidos para a conta", () => {
  it("só os da loja, sem conta e com o mesmo telefone", async () => {
    banco.pedidos = [
      pedido(1),
      pedido(2, { cliente_telefone: "+55 11 91234-5678" }),
      pedido(3, { cliente_telefone: "(11) 98888-7777" }),
      pedido(4, { loja_id: OUTRA }),
      pedido(5, { cliente_id: id(77) }),
      pedido(6), // não está neste navegador
    ];
    const resposta = await criar("x-tudo", LOGIN, [
      ...[1, 2, 3, 4, 5].map(codigo),
      "lixo",
    ]);
    expect(resposta).toEqual({ ok: true, passados: [codigo(1), codigo(2)] });
    const conta = contaDe("x-tudo");
    expect(banco.pedidos.map(({ cliente_id }) => cliente_id)).toEqual([
      conta,
      conta,
      null,
      null,
      id(77),
      null,
    ]);
    // Entrar também passa os que faltam.
    expect(await entrar("x-tudo", LOGIN, [codigo(6)])).toEqual({
      ok: true,
      passados: [codigo(6)],
    });
  });

  it("se falhar, entra assim mesmo e a lista do navegador continua", async () => {
    falhas.add("pedidos");
    expect(await criar("x-tudo", LOGIN, [codigo(1)])).toEqual({
      ok: true,
      passados: [],
    });
    expect(contaDe("x-tudo")).toBeTruthy();
  });

  it("lista que não é lista não quebra", async () => {
    expect(await criar("x-tudo", LOGIN, null as never)).toEqual({
      ok: true,
      passados: [],
    });
  });
});

describe("meus pedidos", () => {
  const pagina = async (slug = "x-tudo") =>
    renderToStaticMarkup(
      await PaginaMeusPedidos({
        params: Promise.resolve({ slug }),
        searchParams: Promise.resolve({}),
      }),
    );
  const consultar = async (slug: string, ...codigos: string[]) => {
    const resposta = await GET(
      new Request(`http://x/?codigos=${codigos.join(",")}`) as never,
      { params: Promise.resolve({ slug }) },
    );
    return { status: resposta.status, texto: await resposta.text() };
  };

  it("com conta: só os dela naquela loja, do mais novo ao mais antigo, até 30", async () => {
    await criar("x-tudo", LOGIN, []);
    const cliente_id = contaDe("x-tudo");
    banco.pedidos = [
      ...Array.from({ length: 32 }, (_, n) => pedido(n + 1, { cliente_id })),
      pedido(40, { cliente_id: id(77) }),
      pedido(41, { loja_id: OUTRA, cliente_id }),
      pedido(42), // mesmo telefone, mas sem conta: não é mostrado
    ];
    const html = await pagina();
    const numeros = [...html.matchAll(/Pedido nº (\d+)/g)].map(([, n]) => Number(n));
    expect(numeros).toEqual(Array.from({ length: 30 }, (_, n) => 32 - n));
    // O telefone e o "Sair" ficam em Perfil.
    expect(html).not.toContain("91234-5678");
    expect(html).not.toContain(">Sair<");
    expect(html).toContain(">Pedir de novo<");
    expect(html).toContain(`href="/pedido/${codigo(32)}"`);
    expect(html).toContain("2× X-Burger");
    expect(html).toContain("Adicionais: Bacon<");
    expect(html).toContain("16,90");
    expect(html).toContain("Pedido recebido");
    expect(html).not.toMatch(PROIBIDO);
  });

  it("conta sem pedidos", async () => {
    await criar("x-tudo", LOGIN, []);
    const html = await pagina();
    expect(html).toContain("Você ainda não fez pedidos aqui.");
    expect(html).toContain('href="/loja/x-tudo"');
    expect(html).toContain("Ver cardápio");
  });

  it("sem conta: não mostra pedido no HTML, só o link para Perfil", async () => {
    banco.pedidos = [pedido(1)];
    const html = await pagina();
    expect(html).toMatch(/<a [^>]*href="\/loja\/x-tudo\/perfil"[^>]*>Entrar</);
    expect(html).not.toContain("Pedir de novo");
    expect(html).not.toContain("Pedido nº");
  });

  it("sem conta: vem só o que foi pedido pelo código, da loja certa", async () => {
    banco.pedidos = [pedido(1), pedido(2), pedido(3, { loja_id: OUTRA })];
    const { status, texto } = await consultar("x-tudo", codigo(1), codigo(3), "lixo");
    expect(status).toBe(200);
    expect(JSON.parse(texto)).toEqual([
      {
        codigo: codigo(1),
        numero: 1,
        criadoEm: "2026-12-01T00:01:00.000Z",
        status: "novo",
        pagamento: "pago",
        tipo: "entrega",
        totalCentavos: 1690,
        itens: [
          {
            nome: "X-Burger",
            quantidade: 2,
            opcoes: [{ grupo: "Adicionais", nome: "Bacon" }],
          },
        ],
      },
    ]);
    expect(texto).not.toMatch(PROIBIDO);
    expect((await consultar("x-tudo")).texto).toBe("[]");
    expect((await consultar("nao-existe", codigo(1))).status).toBe(404);
  });

  it("falha do banco não mostra detalhe interno", async () => {
    falhas.add("pedidos");
    expect(await consultar("x-tudo", codigo(1))).toEqual({ status: 500, texto: "null" });
  });

  it("não aparece em buscadores e dá 404 em loja que não existe", async () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
    await expect(pagina("nao-existe")).rejects.toThrow("404");
  });

  it.each([
    ["retirada", "novo", "pendente", "Aguardando pagamento"],
    ["retirada", "novo", "pago", "Pedido recebido"],
    ["retirada", "em_preparo", "pago", "Em preparo"],
    ["retirada", "pronto", "pago", "Pronto"],
    ["retirada", "concluido", "pago", "Entregue"],
    ["entrega", "novo", "pendente", "Aguardando pagamento"],
    ["entrega", "novo", "pago", "Pedido recebido"],
    ["entrega", "em_preparo", "pago", "Em preparo"],
    ["entrega", "pronto", "pago", "Pronto"],
    ["entrega", "saiu_para_entrega", "pago", "A caminho"],
    ["entrega", "concluido", "pago", "Entregue"],
    ["retirada", "cancelado", "pendente", "Pedido cancelado"],
    ["retirada", "cancelado", "estornado", "Pedido cancelado"],
  ] as const)("situação de %s, %s e %s: %s", (tipo, status, pagamento, texto) => {
    expect(situacaoDoPedido({ tipo, status, pagamento })).toBe(texto);
  });

  // Com conta, a lista vem da página; sem conta, dos dados que o navegador busca.
  const comConta = async () => {
    await criar("x-tudo", LOGIN, []);
    banco.pedidos[0].cliente_id = contaDe("x-tudo");
    return pagina();
  };
  const semConta = async () => {
    const pedidos = JSON.parse((await consultar("x-tudo", codigo(1))).texto);
    return renderToStaticMarkup(createElement(Lista, { slug: "x-tudo", pedidos }));
  };
  const LINK = `href="/pedido/${codigo(1)}"`;

  it.each(["retirada", "entrega"])(
    "%s concluída: Entregue uma vez só, sem Acompanhar",
    async (tipo) => {
      banco.pedidos = [pedido(1, { tipo, status: "concluido" })];
      const [com, sem] = [await comConta(), await semConta()];
      for (const html of [com, sem]) {
        expect(html).toContain("Pedido nº 1<");
        expect(html.match(/Entregue/g)).toHaveLength(1);
        expect(html).toMatch(/<p class="[^"]*text-green-800[^"]*"><svg [^>]*>.*?<\/svg>Entregue<\/p>/);
        expect(html).not.toContain("Acompanhar");
        expect(html).not.toContain(LINK);
      }
      expect(com).toContain(">Pedir de novo<");
      expect(sem).not.toContain("Pedir de novo");
    },
  );

  it.each([
    ["novo", "pendente", "Aguardando pagamento"],
    ["novo", "pago", "Pedido recebido"],
    ["em_preparo", "pago", "Em preparo"],
    ["pronto", "pago", "Pronto"],
    ["saiu_para_entrega", "pago", "A caminho"],
    ["cancelado", "pendente", "Pedido cancelado"],
    ["cancelado", "estornado", "Pedido cancelado"],
  ])("%s e %s: %s, com Acompanhar", async (status, pagamento_status, texto) => {
    banco.pedidos = [pedido(1, { tipo: "entrega", status, pagamento_status })];
    for (const html of [await comConta(), await semConta()]) {
      expect(html).toContain(`<p class="font-semibold">${texto}</p>`);
      expect(html).toContain(LINK);
      expect(html).toContain("Acompanhar");
      expect(html).not.toContain("Entregue");
    }
  });

  it("data e hora no horário de Brasília", () => {
    expect(dataEHora("2026-12-26T01:30:00Z")).toBe("25/12/2026, 22:30");
  });
});

describe("perfil", () => {
  const pagina = (slug = "x-tudo") =>
    PaginaPerfil({
      params: Promise.resolve({ slug }),
      searchParams: Promise.resolve({}),
    });

  it("sem conta: o formulário de entrar, que nunca vai para o endereço", async () => {
    const html = renderToStaticMarkup(await pagina());
    expect(html).toContain("X-Tudo</p>");
    expect(html).toContain(">Perfil</h1>");
    expect(html).toContain("--color-destaque:#1D4ED8");
    expect(html).toContain("Entre para guardar seus pedidos e pedir de novo quando quiser.");
    expect(html).toMatch(/<form [^>]*method="post"/);
    for (const nome of ["Nome de usuário", "Telefone com DDD", "Senha"]) {
      expect(html).toContain(`>${nome}</label>`);
    }
    expect(html).toMatch(/<input[^>]*type="password"[^>]*autocomplete="current-password"/i);
    expect(html).toMatch(/<button type="submit"[^>]*>Entrar</);
    expect(html).toContain("Ainda não tem conta?");
    expect(html).toContain(">Criar conta<");
    expect(html).not.toContain(">Sair<");
  });

  it("com conta: usuário, telefone e Sair, e mais nada da conta", async () => {
    await criar("x-tudo", LOGIN, []);
    const elemento = await pagina();
    const html = renderToStaticMarkup(elemento);
    expect(html).toContain("João Silva");
    expect(html).toContain("(11) 91234-5678");
    expect(html).toContain(">Sair<");
    expect(html).not.toContain("<input");
    const { id: conta, senha_hash, sessao } = banco.clientes[0];
    // O que a página manda para o navegador, além do que aparece.
    const enviado = html + JSON.stringify(elemento.props);
    for (const segredo of [SENHA, conta, senha_hash, sessao]) {
      expect(enviado).not.toContain(segredo);
    }
    await sair("x-tudo");
    expect(renderToStaticMarkup(await pagina())).toContain("Ainda não tem conta?");
  });

  it("nenhuma resposta leva senha, hash, sessão ou id da conta", async () => {
    banco.pedidos = [pedido(1)];
    const respostas = [
      await criar("x-tudo", LOGIN, [codigo(1)]),
      await criar("x-tudo", LOGIN, []),
      await entrar("x-tudo", LOGIN, []),
      await entrar("x-tudo", { ...LOGIN, usuario: "Maria" }, []),
    ];
    const { id: conta, senha_hash, sessao } = banco.clientes[0];
    for (const segredo of [SENHA, conta, senha_hash, sessao]) {
      expect(JSON.stringify(respostas)).not.toContain(segredo);
    }
  });

  it("loja que não existe dá 404", async () => {
    await expect(pagina("nao-existe")).rejects.toThrow("404");
  });
});

describe("lista do navegador", () => {
  const AGORA = Date.UTC(2026, 11, 25, 22);
  const MINUTO = 60_000;
  const lista = (...horas: number[]) =>
    JSON.stringify(horas.map((hora, n) => ({ codigo: codigo(n), hora })));

  function navegador(gravar = true) {
    const dados = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (chave: string) => dados.get(chave) ?? null,
      setItem(chave: string, valor: string) {
        if (!gravar) throw new Error("QuotaExceededError");
        dados.set(chave, valor);
      },
    });
    return dados;
  }

  it("com 11h59 fica; com 12h01 sai", () => {
    const guardado = lista(AGORA - 719 * MINUTO, AGORA - 721 * MINUTO);
    expect(pedidosQueValem(guardado, AGORA)).toEqual([
      { codigo: codigo(0), hora: AGORA - 719 * MINUTO },
    ]);
  });

  it.each([null, "", "{", "5", "{}", "[null, 1, []]", '[{"codigo":"x","hora":1}]'])(
    "guardado inválido vira lista vazia: %j",
    (guardado) => {
      expect(pedidosQueValem(guardado, AGORA)).toEqual([]);
    },
  );

  it("guarda só código e hora, por loja, e apaga o que venceu", () => {
    const dados = navegador();
    vi.useFakeTimers({ now: AGORA });
    guardarPedido("loja-a", codigo(1));
    guardarPedido("loja-b", codigo(2));
    expect(JSON.parse(dados.get("pedidos:loja-a") ?? "")).toEqual([
      { codigo: codigo(1), hora: AGORA },
    ]);
    vi.setSystemTime(AGORA + 719 * MINUTO);
    guardarPedido("loja-a", codigo(3));
    expect(codigosGuardados("loja-a")).toEqual([codigo(3), codigo(1)]);
    vi.setSystemTime(AGORA + 721 * MINUTO);
    expect(codigosGuardados("loja-a")).toEqual([codigo(3)]);
    expect(dados.get("pedidos:loja-a")).not.toContain(codigo(1));
    esquecerPedidos("loja-a", [codigo(3)]);
    expect(dados.get("pedidos:loja-a")).toBe("[]");
  });

  it("navegador que não deixa gravar não quebra e lembra nesta aba", () => {
    navegador(false);
    expect(() => guardarPedido("sem-gravar", codigo(1))).not.toThrow();
    expect(codigosGuardados("sem-gravar")).toEqual([codigo(1)]);
  });

  it("navegador que nem deixa ler também não quebra", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(codigosGuardados("sem-ler")).toEqual([]);
    expect(() => guardarPedido("sem-ler", codigo(1))).not.toThrow();
  });
});

describe("pedir de novo", () => {
  const opcao = (id: string, nome: string, mudanca: object = {}) => ({
    id,
    nome,
    preco_centavos: 400,
    disponivel: true,
    ...mudanca,
  });
  const produto = (opcoes = [opcao(BACON, "Bacon"), opcao(QUEIJO, "Queijo")]) => ({
    id: PRODUTO,
    preco_centavos: 9900, // o preço de hoje
    grupos: [{ id: id(60), nome: "Adicionais", minimo: 0, maximo: 3, opcoes }],
  });
  const antigo = (mudanca: Partial<ItemDoPedido> = {}): ItemDoPedido => ({
    produto_id: PRODUTO,
    nome: "X-Burger",
    quantidade: 2,
    opcoes: [{ id: BACON, grupo: "Adicionais", nome: "Bacon" }],
    ...mudanca,
  });
  const carrinhoDe = (itens: ItemCarrinho[], atual = produto()) =>
    montarCarrinho(itens, [atual]);

  it("mesmos produtos, escolhas e quantidades, com o preço de hoje", () => {
    const { itens, fora } = repetirPedido([antigo()], [produto()]);
    expect(itens).toEqual([
      { produtoId: PRODUTO, quantidade: 2, opcoes: [BACON] },
    ]);
    expect(fora).toEqual([]);
    expect(carrinhoDe(itens)).toMatchObject({ quantidade: 2, subtotal: 20600 });
  });

  it("produto excluído ou de fora do cardápio fica de fora, com o nome uma vez só", () => {
    const antigos = [
      antigo(),
      antigo({ produto_id: null, nome: "Suco" }),
      antigo({ produto_id: null, nome: "Suco", opcoes: [] }),
      antigo({ produto_id: PRODUTO_2, nome: "Pastel" }),
    ];
    const { itens, fora } = repetirPedido(antigos, [produto()]);
    expect(itens).toHaveLength(1);
    expect(fora).toEqual(["Suco", "Pastel"]);
    expect(repetirPedido(antigos.slice(1), [produto()]).itens).toEqual([]);
  });

  it.each([
    ["esgotou", [opcao(BACON, "Bacon", { disponivel: false })]],
    ["foi excluída", [opcao(QUEIJO, "Queijo")]],
    ["mudou de nome", [opcao(BACON, "Calabresa")]],
  ])("a escolha %s: o item entra e o carrinho pede para refazer", (_nome, opcoes) => {
    const atual = produto(opcoes);
    const { itens, fora } = repetirPedido([antigo()], [atual]);
    expect(fora).toEqual([]);
    expect(carrinhoDe(itens, atual).linhas[0].refazer).toBe(true);
  });

  it("pedido antigo, sem o id da opção, procura pelo grupo e pelo nome", () => {
    const semId = (nome: string, grupo = "Adicionais") =>
      repetirPedido([antigo({ opcoes: [{ grupo, nome }] })], [produto()]).itens;
    expect(semId("Queijo")[0].opcoes).toEqual([QUEIJO]);
    expect(carrinhoDe(semId("Queijo")).linhas[0].refazer).toBe(false);
    for (const perdida of [semId("Ovo"), semId("Bacon", "Molhos")]) {
      expect(perdida[0].opcoes).toHaveLength(1);
      expect(carrinhoDe(perdida).linhas[0].refazer).toBe(true);
    }
  });

  it("linhas que só mudavam na observação se juntam, sem perder quantidade", () => {
    const juntar = (...quantidades: number[]) =>
      repetirPedido(
        quantidades.map((quantidade) => antigo({ quantidade })),
        [produto()],
      ).itens.map(({ quantidade }) => quantidade);
    expect(juntar(2, 3)).toEqual([5]);
    expect(juntar(30, 30)).toEqual([30, 30]);
  });

  describe("no servidor", () => {
    beforeEach(async () => {
      await criar("x-tudo", LOGIN, []);
      const cliente_id = contaDe("x-tudo");
      banco.pedidos = [
        pedido(1, { cliente_id }),
        pedido(2, { cliente_id: id(77) }),
        pedido(3),
      ];
      banco.categorias = [{ id: id(70), loja_id: LOJA, nome: "Lanches" }];
      banco.produtos = [
        {
          id: PRODUTO,
          loja_id: LOJA,
          categoria_id: id(70),
          nome: "X-Burger",
          preco_centavos: 9900,
          disponivel: true,
        },
      ];
      banco.grupos_opcoes = [
        {
          ...produto().grupos[0],
          loja_id: LOJA,
          produto_grupos: [{ produto_id: PRODUTO }],
        },
      ];
    });

    it("devolve só o que vai para o carrinho, sem preço nem dado pessoal", async () => {
      const resposta = await pedirDeNovo("x-tudo", codigo(1));
      expect(resposta).toEqual({
        ok: true,
        itens: [{ produtoId: PRODUTO, quantidade: 2, opcoes: [BACON] }],
        fora: [],
      });
      expect(JSON.stringify(resposta)).not.toMatch(/segred|secret|preco/i);
    });

    it("recusa pedido de outra conta, sem conta, inválido ou sem sessão", async () => {
      const recusa = {
        ok: false,
        erro: "Não consegui repetir este pedido. Tente de novo.",
      };
      expect(await pedirDeNovo("x-tudo", codigo(2))).toEqual(recusa);
      expect(await pedirDeNovo("x-tudo", codigo(3))).toEqual(recusa);
      expect(await pedirDeNovo("x-tudo", "abc")).toEqual(recusa);
      expect(await pedirDeNovo("outra", codigo(1))).toEqual(recusa);
      await sair("x-tudo");
      expect(await pedirDeNovo("x-tudo", codigo(1))).toEqual(recusa);
    });

    it("falha do banco vira aviso", async () => {
      falhas.add("pedidos");
      expect((await pedirDeNovo("x-tudo", codigo(1))).ok).toBe(false);
    });
  });

  it("o carrinho mostra o que ficou de fora", () => {
    const html = renderToStaticMarkup(
      createElement(Carrinho, {
        carrinho: { linhas: [], itens: [], subtotal: 0, quantidade: 0, mudar() {} },
        cupom: { codigo: null, desconto: 0, recusa: null } as never,
        fora: ["Suco"],
        aoEditar() {},
        aoContinuar() {},
      }),
    );
    expect(html).toContain("“Suco” não está mais no cardápio.");
  });
});

describe("na tela", () => {
  const cardapio: CardapioCliente = {
    nome: "X-Tudo",
    slug: "x-tudo",
    telefone: "",
    endereco: "",
    logo: null,
    banner: null,
    cor: "azul",
    aberta: true,
    aceitaEntrega: false,
    pedidoMinimoCentavos: 0,
    bairros: [],
    categorias: [],
  };
  const loja = (telefone?: string) =>
    renderToStaticMarkup(
      createElement(LojaCliente, {
        cardapio,
        conta: telefone ? { nome: "Ana", telefone, enderecos: [] } : null,
      }),
    );

  it("topo sem Entrar e sem Meus pedidos: os dois ficam no menu", () => {
    for (const html of [loja(), loja(FONE)]) {
      expect(html).not.toContain("Meus pedidos");
      expect(html).not.toContain(">Entrar<");
    }
  });

  it("quem vem de Pedir de novo encontra o carrinho aberto", () => {
    deixarParaAbrir("x-tudo", []);
    expect(loja()).toMatch(/<dialog[^>]*>.*Seu carrinho/);
  });

  it("Meus pedidos usa a cor da loja", () => {
    const html = renderToStaticMarkup(
      createElement(MeusPedidos, {
        slug: "x-tudo",
        loja: { nome: "X-Tudo", cor: "azul" },
        conta: { pedidos: [] },
      }),
    );
    expect(html).toContain("--color-destaque:#1D4ED8");
  });

  it.each([
    ["novo", "pendente", "botao-leve"],
    ["novo", "pago", "botao"],
    ["concluido", "pago", "botao"],
    ["cancelado", "pendente", "botao-leve"],
    ["cancelado", "estornado", "botao-leve"],
  ] as const)("pedido %s e %s: volta para a loja como %s", (status, pagamento, classe) => {
    const inicial: PedidoCliente = {
      numero: 1,
      status,
      pagamento,
      tipo: "retirada",
      ...{ cupomCodigo: null, descontoCentavos: 0 },
      taxaEntregaCentavos: 0,
      totalCentavos: 1000,
      itens: [],
      loja: { nome: "X-Tudo", slug: "x-tudo", telefone: null },
    };
    const html = renderToStaticMarkup(
      createElement(Acompanhamento, { codigo: CHAVE, inicial, pagamento: null }),
    );
    const [, tag] = html.match(/<a ([^>]*)>Voltar para a loja</) ?? [];
    expect(tag).toContain('href="/loja/x-tudo"');
    expect(tag).toMatch(new RegExp(`class="${classe}[ "]`));
    expect(html).not.toContain("<nav");
  });
});
