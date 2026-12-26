import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enviarPedido } from "@/app/loja/[slug]/acoes";
import { entrar, pedirDeNovo, sair } from "@/app/loja/[slug]/acoes-conta";
import { Carrinho } from "@/app/loja/[slug]/carrinho";
import { deixarParaAbrir } from "@/app/loja/[slug]/carrinho-repetido";
import { LojaCliente } from "@/app/loja/[slug]/loja-cliente";
import { GET } from "@/app/loja/[slug]/pedidos/dados/route";
import { Lista, MeusPedidos } from "@/app/loja/[slug]/pedidos/meus-pedidos";
import PaginaMeusPedidos, { metadata } from "@/app/loja/[slug]/pedidos/page";
import { Acompanhamento } from "@/app/pedido/[codigo]/acompanhamento";
import { montarCarrinho, type ItemCarrinho } from "@/lib/carrinho";
import { buscarConta } from "@/lib/conta-cliente";
import type { CardapioCliente, PedidoCliente } from "@/lib/dados-cliente";
import { situacaoDoPedido } from "@/lib/etapas";
import { dataEHora } from "@/lib/horario";
import {
  codigosGuardados,
  esquecerPedidos,
  guardarPedido,
  pedidosQueValem,
} from "@/lib/pedidos-navegador";
import { repetirPedido, type ItemDoPedido } from "@/lib/pedir-de-novo";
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
  function tabela(nome: string) {
    const filtros: ((linha: Linha) => boolean)[] = [];
    let mudanca: Linha | null = null;
    let nova: Linha | null = null;
    let conflito: string[] = [];
    let limite = Infinity;
    let recente = false;
    let uma = false;

    function executar() {
      if (falhas.has(nome)) return { data: null, error: { message: "segredo interno" } };
      const linhas = (banco[nome] ??= []);
      if (nova) {
        const { ...valores } = nova;
        let linha = linhas.find((l) => conflito.every((c) => l[c] === valores[c]));
        if (!linha) linhas.push((linha = { id: crypto.randomUUID(), ...valores }));
        return { data: linha, error: null };
      }
      let achadas = linhas.filter((linha) => filtros.every((passa) => passa(linha)));
      if (mudanca) achadas.forEach((linha) => Object.assign(linha, mudanca));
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
      in: (c: string, vs: unknown[]) => (filtros.push((l) => vs.includes(l[c])), corrente),
      order: (c: string, o?: { ascending?: boolean }) => {
        if (c === "criado_em" && o?.ascending === false) recente = true;
        return corrente;
      },
      limit: (n: number) => ((limite = n), corrente),
      update: (v: Linha) => ((mudanca = v), corrente),
      upsert: (v: Linha, o: { onConflict: string }) => {
        nova = v;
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

// Tudo o que uma tela aberta com o telefone não pode mostrar.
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
const contaDe = (slug: string) => cookies.get(`cliente-${slug}`)?.value;

beforeEach(() => {
  for (const nome of Object.keys(banco)) delete banco[nome];
  banco.lojas = [
    { id: LOJA, slug: "x-tudo", nome: "X-Tudo", cor: "azul", aberta: true },
    { id: OUTRA, slug: "outra", nome: "Outra", cor: "verde", aberta: true },
  ];
  falhas.clear();
  cookies.clear();
  refresh.mockClear();
  rpc.mockReset().mockResolvedValue({
    data: { codigo: CHAVE, na_conta: false },
    error: null,
  });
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

describe("entrar", () => {
  it("cria na primeira vez e abre a mesma depois, com resposta igual", async () => {
    const primeira = await entrar("x-tudo", "(11) 91234-5678", []);
    const conta = contaDe("x-tudo");
    cookies.clear();
    const segunda = await entrar("x-tudo", "+55 11 91234-5678", []);
    expect(primeira).toEqual({ ok: true, passados: [] });
    expect(segunda).toEqual(primeira);
    expect(contaDe("x-tudo")).toBe(conta);
    expect(banco.clientes).toEqual([{ id: conta, loja_id: LOJA, telefone: FONE }]);
  });

  it("dois toques juntos dão uma conta só e nenhum erro", async () => {
    const respostas = await Promise.all([
      entrar("x-tudo", FONE, []),
      entrar("x-tudo", FONE, []),
    ]);
    expect(respostas.map(({ ok }) => ok)).toEqual([true, true]);
    expect(banco.clientes).toHaveLength(1);
  });

  it("o mesmo telefone em duas lojas são duas contas, com cookies separados", async () => {
    await entrar("x-tudo", FONE, []);
    await entrar("outra", FONE, []);
    expect(banco.clientes.map(({ loja_id }) => loja_id)).toEqual([LOJA, OUTRA]);
    expect(contaDe("x-tudo")).not.toBe(contaDe("outra"));
    await sair("outra");
    expect([...cookies.keys()]).toEqual(["cliente-x-tudo"]);
  });

  it.each([
    ["production", true],
    ["development", false],
  ])("o cookie guarda só o id; em %s, secure é %s", async (ambiente, secure) => {
    vi.stubEnv("NODE_ENV", ambiente);
    await entrar("x-tudo", FONE, []);
    expect(cookies.get("cliente-x-tudo")).toEqual({
      value: banco.clientes[0].id,
      opcoes: {
        httpOnly: true,
        sameSite: "lax",
        secure,
        maxAge: 180 * 24 * 60 * 60,
        path: "/",
      },
    });
  });

  it("telefone inválido não chega ao banco", async () => {
    expect(await entrar("x-tudo", "1234", [])).toEqual({
      ok: false,
      erro: "Escreva o telefone com DDD, como (11) 91234-5678.",
    });
    expect(banco.clientes).toBeUndefined();
  });

  it.each(["lojas", "clientes"])("falha em %s vira aviso, sem abrir sessão", async (onde) => {
    falhas.add(onde);
    expect(await entrar("x-tudo", FONE, [])).toEqual({
      ok: false,
      erro: "Não consegui entrar. Tente de novo.",
    });
    expect(cookies.size).toBe(0);
  });

  it("loja que não existe não cria conta", async () => {
    expect((await entrar("nao-existe", FONE, [])).ok).toBe(false);
    expect((await entrar(["x-tudo"] as never, FONE, [])).ok).toBe(false);
    expect(banco.clientes).toBeUndefined();
  });
});

describe("sessão", () => {
  const conta = { id: id(50), loja_id: LOJA, telefone: FONE };
  beforeEach(() => {
    banco.clientes = [conta, { id: id(51), loja_id: OUTRA, telefone: FONE }];
  });

  it("cookie da própria loja vale", async () => {
    cookies.set("cliente-x-tudo", { value: conta.id });
    expect(await buscarConta("x-tudo")).toEqual({
      id: conta.id,
      lojaId: LOJA,
      telefone: FONE,
    });
  });

  it.each([
    ["sem cookie", undefined],
    ["com lixo", "abc' or 1=1"],
    ["de outra loja", id(51)],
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
    complemento: "",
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
    await entrar("x-tudo", FONE, []);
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
    await entrar("outra", FONE, []);
    await enviarPedido("x-tudo", CHAVE, digitado, itens, 1000);
    expect(rpc.mock.lastCall?.[1].p_cliente_id).toBeNull();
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
    const resposta = await entrar("x-tudo", FONE, [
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
  });

  it("se falhar, entra assim mesmo e a lista do navegador continua", async () => {
    falhas.add("pedidos");
    expect(await entrar("x-tudo", FONE, [codigo(1)])).toEqual({
      ok: true,
      passados: [],
    });
    expect(contaDe("x-tudo")).toBeTruthy();
  });

  it("lista que não é lista não quebra", async () => {
    expect(await entrar("x-tudo", FONE, null as never)).toEqual({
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
    await entrar("x-tudo", FONE, []);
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
    expect(html).toContain("(11) 91234-5678");
    expect(html).toContain(">Sair<");
    expect(html).toContain(">Pedir de novo<");
    expect(html).toContain(`href="/pedido/${codigo(32)}"`);
    expect(html).toContain("2× X-Burger");
    expect(html).toContain("Adicionais: Bacon<");
    expect(html).toContain("16,90");
    expect(html).toContain("Pedido recebido");
    expect(html).not.toMatch(PROIBIDO);
  });

  it("conta sem pedidos", async () => {
    await entrar("x-tudo", FONE, []);
    const html = await pagina();
    expect(html).toContain("Você ainda não fez pedidos aqui.");
    expect(html).toContain('href="/loja/x-tudo"');
    expect(html).toContain("Ver cardápio");
  });

  it("sem conta: não mostra pedido no HTML, só o botão de entrar", async () => {
    banco.pedidos = [pedido(1)];
    const html = await pagina();
    expect(html).toContain(">Entrar<");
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
    await entrar("x-tudo", FONE, []);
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
      { produtoId: PRODUTO, quantidade: 2, observacao: "", opcoes: [BACON] },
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
      await entrar("x-tudo", FONE, []);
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
        itens: [{ produtoId: PRODUTO, quantidade: 2, observacao: "", opcoes: [BACON] }],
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
  const loja = (telefoneDaConta?: string) =>
    renderToStaticMarkup(createElement(LojaCliente, { cardapio, telefoneDaConta }));

  it("topo: Entrar só sem conta; Meus pedidos fica no menu", () => {
    expect(loja()).not.toContain("Meus pedidos");
    expect(loja()).toContain(">Entrar<");
    expect(loja(FONE)).not.toContain(">Entrar<");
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
        conta: { telefone: FONE, pedidos: [] },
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
