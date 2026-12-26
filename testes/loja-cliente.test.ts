import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { enviarPedido } from "@/app/loja/[slug]/acoes";
import { GET } from "@/app/pedido/[codigo]/dados/route";
import {
  adicionarItem,
  lerCarrinho,
  montarCarrinho,
  substituirItem,
  type ItemCarrinho,
} from "@/lib/carrinho";
import { idValido } from "@/lib/cardapio";
import { buscarCardapio, buscarPedido } from "@/lib/dados-cliente";
import { simularPagamento } from "@/lib/pagamento/acoes";
import { novaChaveEnvio, traduzirRecusa, validarPedido } from "@/lib/pedido";

const LOJA = "10000000-0000-4000-8000-000000000001";
const CATEGORIA = "30000000-0000-4000-8000-000000000003";
const PRODUTO = "40000000-0000-4000-8000-000000000005";
const PRODUTO_2 = "40000000-0000-4000-8000-000000000006";
const CODIGO = "50000000-0000-4000-8000-000000000007";
const BACON = "80000000-0000-4000-8000-000000000011";
const QUEIJO = "80000000-0000-4000-8000-000000000012";
const BAIRRO = "90000000-0000-4000-8000-000000000013";
const BAIRRO_2 = "90000000-0000-4000-8000-000000000014";
const CHAVE = "60000000-0000-4000-8000-000000000008";

type Resposta = { data?: unknown; error?: { code?: string; message: string } };

// Supabase de mentira: anota os comandos e devolve a próxima resposta da tabela.
const { comandos, respostas, rpc, supabase } = vi.hoisted(() => {
  const comandos: [string, ...unknown[]][] = [];
  const respostas: Record<string, Resposta> = {};
  function tabela(nome: string) {
    const corrente: object = new Proxy(
      {},
      {
        get(_alvo, comando: string) {
          if (comando === "then") {
            return (pronto: (r: unknown) => void) =>
              pronto({ data: null, error: null, ...respostas[nome] });
          }
          return (...valores: unknown[]) => {
            comandos.push([`${nome}.${comando}`, ...valores]);
            return corrente;
          };
        },
      },
    );
    return corrente;
  }
  const rpc = vi.fn();
  return { comandos, respostas, rpc, supabase: { from: tabela, rpc } };
});
vi.mock("@/lib/supabase/secreta", () => ({ criarClienteSecreto: () => supabase }));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => new Map() }));

const item = (mudanca: Partial<ItemCarrinho> = {}): ItemCarrinho => ({
  produtoId: PRODUTO,
  quantidade: 1,
  observacao: "",
  opcoes: [],
  ...mudanca,
});
const digitado = {
  nome: " Ana ",
  telefone: "(11) 91234-5678",
  tipo: "retirada" as const,
  bairroId: "",
  rua: "",
  numero: "",
  complemento: "",
  referencia: "",
  observacao: "",
};
const entrega = {
  ...digitado,
  tipo: "entrega" as const,
  bairroId: BAIRRO,
  rua: " Rua das Flores ",
  numero: " s/n ",
  complemento: "apto 4",
  referencia: "",
};

beforeEach(() => {
  comandos.length = 0;
  for (const nome of Object.keys(respostas)) delete respostas[nome];
  rpc.mockReset().mockResolvedValue({ data: { codigo: CODIGO }, error: null });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.unstubAllEnvs());

describe("carrinho", () => {
  const produtos = [
    { id: PRODUTO, preco_centavos: 1290 },
    { id: PRODUTO_2, preco_centavos: 35 },
  ];

  it("soma com o preço do cardápio atual", () => {
    const itens = [item({ quantidade: 3 }), item({ produtoId: PRODUTO_2, quantidade: 2 })];
    expect(montarCarrinho(itens, produtos)).toMatchObject({
      quantidade: 5,
      subtotal: 3940,
    });
  });

  it("produto que saiu do cardápio fica de fora", () => {
    const itens = [item(), item({ produtoId: PRODUTO_2 })];
    const carrinho = montarCarrinho(itens, produtos.slice(0, 1));
    expect(carrinho.linhas).toHaveLength(1);
    expect(carrinho.subtotal).toBe(1290);
  });

  it("junta só produto igual com observação igual, até 50", () => {
    let itens = adicionarItem([], item({ quantidade: 30, observacao: " sem sal " }));
    itens = adicionarItem(itens, item({ quantidade: 30, observacao: "sem sal" }));
    itens = adicionarItem(itens, item());
    expect(itens).toEqual([
      item({ quantidade: 50, observacao: "sem sal" }),
      item(),
    ]);
  });

  it.each([null, "", "{", "null", "5", '"a"', "{}", '{"length":1}'])(
    "guardado inválido vira carrinho vazio: %j",
    (guardado) => {
      expect(lerCarrinho(guardado)).toEqual([]);
    },
  );

  it("descarta só os itens ruins e os campos a mais", () => {
    const guardado = [
      { ...item(), preco: 1, nome: "Falso" },
      null,
      [],
      item({ quantidade: 0 }),
      item({ quantidade: 51 }),
      item({ quantidade: 1.5 }),
      item({ produtoId: "x" }),
      item({ observacao: "a".repeat(141) }),
      { produtoId: PRODUTO, quantidade: "2", observacao: "" },
    ];
    expect(lerCarrinho(JSON.stringify(guardado))).toEqual([item()]);
  });

  it("carrinho antigo, sem opcoes, continua valendo", () => {
    const antigo = '[{"produtoId":"' + PRODUTO + '","quantidade":2,"observacao":"x"}]';
    expect(lerCarrinho(antigo)).toEqual([item({ quantidade: 2, observacao: "x" })]);
    expect(montarCarrinho(lerCarrinho(antigo), produtos).linhas[0].refazer).toBe(false);
  });

  it.each([["a"], [["a"]], [[null]], [{}], [null], [[BACON, BACON]], [Array(301).fill(BACON)]])(
    "opcoes inválidas descartam o item: %#",
    (opcoes) => {
      expect(lerCarrinho(JSON.stringify([{ ...item(), opcoes }]))).toEqual([]);
    },
  );

  it("junta opções iguais em qualquer ordem; diferentes ficam separadas", () => {
    let itens = adicionarItem([], item({ opcoes: [BACON, QUEIJO] }));
    itens = adicionarItem(itens, item({ opcoes: [QUEIJO, BACON] }));
    itens = adicionarItem(itens, item({ opcoes: [BACON] }));
    itens = adicionarItem(itens, item({ opcoes: [QUEIJO] }));
    itens = adicionarItem(itens, item());
    expect(itens.map(({ quantidade, opcoes }) => [quantidade, opcoes])).toEqual([
      [2, [BACON, QUEIJO]],
      [1, [BACON]],
      [1, [QUEIJO]],
      [1, []],
    ]);
  });

  it("editar troca a linha no lugar, ou junta se ficou igual a outra", () => {
    const itens = [item({ opcoes: [BACON] }), item(), item({ produtoId: PRODUTO_2 })];
    const novo = item({ opcoes: [QUEIJO], quantidade: 3, observacao: " x " });
    expect(substituirItem(itens, 1, novo)).toEqual([
      itens[0],
      { ...novo, observacao: "x" },
      itens[2],
    ]);
    expect(substituirItem(itens, 1, item({ opcoes: [BACON], quantidade: 2 }))).toEqual([
      item({ opcoes: [BACON], quantidade: 3 }),
      itens[2],
    ]);
    expect(substituirItem(itens, 0, itens[0])).toEqual(itens);
    // A linha sumiu enquanto era editada: nada do que foi escolhido se perde.
    expect(substituirItem([], 0, novo)).toHaveLength(1);
  });

  describe("com opções", () => {
    const grupo = (mudanca: object = {}, bacon: object = {}) => ({
      id: LOJA,
      nome: "Adicionais",
      minimo: 0,
      maximo: 2,
      opcoes: [
        { id: BACON, nome: "Bacon", preco_centavos: 400, disponivel: true, ...bacon },
        { id: QUEIJO, nome: "Queijo", preco_centavos: 300, disponivel: true },
      ],
      ...mudanca,
    });
    const linha = (opcoes: string[], ...grupos: ReturnType<typeof grupo>[]) => {
      const itens = [item({ quantidade: 2, opcoes })];
      const carrinho = montarCarrinho(itens, [{ ...produtos[0], grupos }]);
      return { ...carrinho.linhas[0], subtotal: carrinho.subtotal };
    };

    it("soma as opções com o preço do cardápio", () => {
      expect(linha([QUEIJO, BACON], grupo())).toMatchObject({
        preco: 1990,
        subtotal: 3980,
        refazer: false,
        escolhas: [
          { grupo: "Adicionais", nome: "Bacon" },
          { grupo: "Adicionais", nome: "Queijo" },
        ],
      });
    });

    it.each([
      ["esgotou", [BACON], grupo({}, { disponivel: false })],
      ["saiu do cardápio", [PRODUTO_2, QUEIJO], grupo()],
      ["falta uma obrigatória", [], grupo({ minimo: 1 })],
      ["o limite diminuiu", [BACON, QUEIJO], grupo({ maximo: 1 })],
    ])("pede para escolher de novo e guarda a escolha: %s", (_nome, opcoes, atual) => {
      const resultado = linha(opcoes, atual);
      expect(resultado.refazer).toBe(true);
      expect(resultado.item.opcoes).toEqual(opcoes);
    });

    it("produto que perdeu o grupo também pede", () => {
      expect(linha([BACON])).toMatchObject({ refazer: true, preco: 1290 });
    });
  });
});

describe("validarPedido", () => {
  const errosDe = (mudanca: object) => {
    const resultado = validarPedido({ ...digitado, ...mudanca });
    return resultado.ok ? [] : Object.keys(resultado.erros);
  };

  it.each([
    ["nome", { nome: " " }],
    ["telefone", { telefone: "1234-5678" }],
    ["tipo", { tipo: "drone" }],
    ["bairroId", { ...entrega, bairroId: "" }],
    ["bairroId", { ...entrega, bairroId: "Centro" }],
    ["rua", { ...entrega, rua: " " }],
    ["rua", { ...entrega, rua: "a".repeat(121) }],
    ["numero", { ...entrega, numero: " " }],
    ["numero", { ...entrega, numero: "1".repeat(21) }],
    ["complemento", { ...entrega, complemento: "a".repeat(61) }],
    ["referencia", { ...entrega, referencia: "a".repeat(101) }],
    ["observacao", { observacao: "a".repeat(301) }],
  ])("aponta erro em %s: %j", (campo, mudanca) => {
    expect(errosDe(mudanca)).toEqual([campo]);
  });

  it("na retirada, descarta o endereço", () => {
    const comLixo = { ...entrega, tipo: "retirada" as const, rua: "a".repeat(999) };
    expect(validarPedido(comLixo)).toMatchObject({
      ok: true,
      dados: { nome: "Ana", endereco: null },
    });
  });

  it("na entrega, aceita s/n e os tamanhos máximos", () => {
    const limite = {
      rua: "a".repeat(120),
      numero: "1".repeat(20),
      complemento: "a".repeat(60),
      referencia: "a".repeat(100),
    };
    expect(errosDe({ ...entrega, ...limite })).toEqual([]);
    expect(validarPedido(entrega)).toMatchObject({
      dados: { endereco: { rua: "Rua das Flores", numero: "s/n" } },
    });
  });

  it("diz o que falta no endereço", () => {
    expect(validarPedido({ ...digitado, tipo: "entrega" })).toEqual({
      ok: false,
      erros: {
        bairroId: "Escolha o bairro.",
        rua: "Escreva a rua.",
        numero: "Escreva o número. Se não tiver, escreva s/n.",
      },
    });
  });

  it("não quebra com dados de tipo errado", () => {
    expect(validarPedido(null).ok).toBe(false);
    expect(validarPedido({ nome: 5, telefone: {} } as never).ok).toBe(false);
    expect(validarPedido({ ...entrega, rua: 5, bairroId: {} } as never).ok).toBe(false);
  });
});

it("a chave de envio é um uuid novo, sem usar crypto.randomUUID", () => {
  const randomUUID = vi.spyOn(crypto, "randomUUID");
  const chaves = Array.from({ length: 100 }, novaChaveEnvio);
  expect(chaves.every(idValido)).toBe(true);
  expect(new Set(chaves).size).toBe(100);
  expect(randomUUID).not.toHaveBeenCalled();
});

describe("traduzirRecusa", () => {
  it.each([
    [{ erro: "loja_fechada" }, "A loja fechou agora há pouco."],
    [
      { erro: "produto_esgotado", nome: "X-Burger" },
      "“X-Burger” esgotou. Remova do carrinho para continuar.",
    ],
    [
      { erro: "opcao_esgotada", nome: "Bacon" },
      "“Bacon” esgotou. Escolha outra opção.",
    ],
    [
      { erro: "opcoes_invalidas", nome: "X-Burger" },
      "As opções de “X-Burger” mudaram. Escolha de novo.",
    ],
    [
      { erro: "total_mudou" },
      "O preço de um item ou a taxa de entrega mudou. Confira o novo total.",
    ],
    [
      { erro: "bairro_indisponivel" },
      "A loja parou de entregar nesse bairro. Escolha outro ou retire no local.",
    ],
    [
      { erro: "abaixo_do_minimo", minimo_centavos: 2050 },
      "O pedido mínimo para entrega é R$ 20,50.",
    ],
    [{ erro: "itens_invalidos" }, "Não consegui enviar o pedido. Tente de novo."],
    [{}, "Não consegui enviar o pedido. Tente de novo."],
  ])("%j", (recusa, texto) => {
    expect(traduzirRecusa(recusa)).toBe(texto);
  });
});

describe("enviarPedido", () => {
  const enviar = (itens: unknown = [item()], total: unknown = 1290, chave = CHAVE) =>
    enviarPedido("x-tudo", chave, digitado, itens as never, total as never);

  it("ignora preço, taxa e loja adulterados no navegador", async () => {
    const adulterado = {
      ...item({ quantidade: 2 }),
      preco_centavos: 1,
      preco: 1,
      loja_id: "outra",
    };
    const extra = { ...digitado, taxa_entrega_centavos: 0, total: 1, loja_id: "outra" };
    expect(
      await enviarPedido("x-tudo", CHAVE, extra, [adulterado], 2580),
    ).toEqual({ ok: true, codigo: CODIGO });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("criar_pedido", {
      p_slug: "x-tudo",
      p_chave_envio: CHAVE,
      p_nome: "Ana",
      p_telefone: "(11) 91234-5678",
      p_cliente_id: null,
      p_tipo: "retirada",
      p_endereco: null,
      p_observacao: "",
      p_itens: [{ produto_id: PRODUTO, quantidade: 2, observacao: "", opcoes: [] }],
      p_total_visto: 2580,
    });
  });

  it("na entrega, do bairro só vai o id: nome, taxa e mínimo adulterados não", async () => {
    const adulterado = {
      ...entrega,
      taxa_centavos: 0,
      taxaCentavos: 0,
      nomeBairro: "Falso",
      pedido_minimo_centavos: 0,
    };
    expect(await enviarPedido("x-tudo", CHAVE, adulterado, [item()], 1790)).toEqual({
      ok: true,
      codigo: CODIGO,
    });
    const enviado = rpc.mock.lastCall?.[1];
    expect(enviado).toMatchObject({ p_tipo: "entrega", p_total_visto: 1790 });
    expect(enviado.p_endereco).toEqual({
      bairro_id: BAIRRO,
      rua: "Rua das Flores",
      numero: "s/n",
      complemento: "apto 4",
      referencia: "",
    });
    expect(JSON.stringify(enviado)).not.toMatch(/taxa|minimo|Falso/);
  });

  it("recusa do mínimo chega com o valor do banco", async () => {
    rpc.mockResolvedValue({
      data: { erro: "abaixo_do_minimo", minimo_centavos: 3000 },
      error: null,
    });
    expect(await enviarPedido("x-tudo", CHAVE, entrega, [item()], 1790)).toEqual({
      ok: false,
      geral: "O pedido mínimo para entrega é R$ 30,00.",
    });
  });

  it("das opções, só os ids chegam ao banco", async () => {
    const adulterado = { ...item({ opcoes: [BACON] }), precos: [1], escolhas: [{ preco: 1 }] };
    expect((await enviar([adulterado])).ok).toBe(true);
    expect(rpc.mock.lastCall?.[1].p_itens).toEqual([
      { produto_id: PRODUTO, quantidade: 1, observacao: "", opcoes: [BACON] },
    ]);
    rpc.mockClear();
    const comPreco = { ...item(), opcoes: [{ id: BACON, preco_centavos: 1 }] };
    expect((await enviar([comPreco])).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("repetir o envio manda a mesma chave e recebe o mesmo pedido", async () => {
    // Imita o banco: uma chave, um pedido.
    const pedidos = new Map<string, string>();
    rpc.mockImplementation(async (_nome, { p_chave_envio: chave }) => {
      if (!pedidos.has(chave)) pedidos.set(chave, novaChaveEnvio());
      return { data: { codigo: pedidos.get(chave) }, error: null };
    });
    const [primeiro, segundo] = [await enviar(), await enviar()];
    expect(primeiro.ok).toBe(true);
    expect(segundo).toEqual(primeiro);
    expect(pedidos.size).toBe(1);
  });

  it("total diferente não vira pedido e avisa", async () => {
    rpc.mockResolvedValue({
      data: { erro: "total_mudou", total_centavos: 1500 },
      error: null,
    });
    expect(await enviar()).toEqual({
      ok: false,
      geral: "O preço de um item ou a taxa de entrega mudou. Confira o novo total.",
    });
  });

  it("falha do banco vira aviso, sem detalhe interno", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "segredo" } });
    expect(await enviar()).toEqual({
      ok: false,
      geral: "Não consegui enviar o pedido. Tente de novo.",
    });
  });

  it.each([
    ["sem itens", [], 0, CHAVE],
    ["51 itens", Array(51).fill(item()), 1, CHAVE],
    ["item inválido", [item(), item({ quantidade: 99 })], 1, CHAVE],
    ["itens que não são lista", { 0: item() }, 1, CHAVE],
    ["total quebrado", [item()], 12.5, CHAVE],
    ["chave inválida", [item()], 1290, "abc"],
  ])("recusa sem chamar o banco: %s", async (_nome, itens, total, chave) => {
    expect((await enviar(itens, total, chave)).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("pagamento simulado", () => {
  it.each(["production", "test"])("é recusado com NODE_ENV=%s", async (ambiente) => {
    vi.stubEnv("NODE_ENV", ambiente);
    expect(await simularPagamento(CODIGO)).toEqual({
      ok: false,
      erro: "Pagamento indisponível no momento.",
    });
    expect(comandos).toEqual([]);
  });

  it("em desenvolvimento, só alcança pedido pendente", async () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(await simularPagamento(CODIGO)).toEqual({ ok: true });
    expect(comandos).toEqual([
      ["pedidos.update", { pagamento_status: "pago", pago_em: expect.any(String) }],
      ["pedidos.eq", "codigo", CODIGO],
      ["pedidos.eq", "pagamento_status", "pendente"],
      ["pedidos.neq", "status", "cancelado"],
    ]);
  });
});

describe("campos devolvidos ao cliente", () => {
  // Linhas com campos a mais, como se a consulta trouxesse tudo.
  const loja = {
    id: LOJA,
    dono_id: "dono-secreto",
    nome: "X-Tudo",
    slug: "x-tudo",
    telefone: "(11) 3333-4444",
    endereco: "endereço da loja",
    logo_caminho: `${LOJA}/logo`,
    banner_caminho: `${LOJA}/banner`,
    cor: "azul",
    aberta: true,
    aceita_entrega: true,
    taxa_entrega_centavos: 999,
    pedido_minimo_centavos: 2000,
    ultimo_numero: 987,
  };
  const pedido = {
    id: "id-interno",
    loja_id: LOJA,
    codigo: CODIGO,
    chave_envio: CHAVE,
    numero: 12,
    status: "novo",
    pagamento_status: "pendente",
    tipo: "entrega",
    taxa_entrega_centavos: 500,
    total_centavos: 1790,
    cliente_nome: "Ana",
    cliente_telefone: "11912345678",
    cliente_email: "ana@exemplo.com",
    endereco_entrega: "Rua da Ana",
    entrega_bairro: "Bairro da Ana",
    entrega_referencia: "perto da praça",
  };
  const linha = {
    id: "id-item",
    loja_id: LOJA,
    produto_id: PRODUTO,
    nome: "X-Burger",
    quantidade: 1,
    preco_unitario_centavos: 1290,
    observacao: "sem sal",
    opcoes: [
      { grupo: "Adicionais", nome: "Bacon", preco_centavos: 400, opcao_id: BACON },
    ],
  };
  const visivel = {
    numero: 12,
    status: "novo",
    pagamento: "pendente",
    tipo: "entrega",
    taxaEntregaCentavos: 500,
    totalCentavos: 1790,
    itens: [
      {
        nome: "X-Burger",
        quantidade: 1,
        precoCentavos: 1290,
        opcoes: [{ grupo: "Adicionais", nome: "Bacon" }],
      },
    ],
    loja: { nome: "X-Tudo", slug: "x-tudo", telefone: "(11) 3333-4444" },
  };

  it("cardápio: só o que a tela usa, sem categoria vazia", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://supabase.invalid");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "chave-de-teste");
    respostas.lojas = { data: loja };
    respostas.categorias = {
      data: [
        { id: CATEGORIA, nome: "Lanches", loja_id: LOJA },
        { id: PRODUTO_2, nome: "Vazia", loja_id: LOJA },
      ],
    };
    respostas.produtos = {
      data: [
        {
          id: PRODUTO,
          loja_id: LOJA,
          categoria_id: CATEGORIA,
          nome: "X-Burger",
          descricao: "",
          preco_centavos: 1290,
          disponivel: true,
          foto_caminho: `${LOJA}/foto`,
        },
      ],
    };
    const opcao = {
      id: BACON,
      nome: "Bacon",
      descricao: "Crocante",
      preco_centavos: 400,
      disponivel: true,
    };
    const semFoto = { ...opcao, id: QUEIJO, nome: "Queijo", descricao: "" };
    const grupo = { id: CHAVE, nome: "Adicionais", minimo: 0, maximo: 2 };
    respostas.grupos_opcoes = {
      data: [
        {
          ...grupo,
          loja_id: LOJA,
          ordem: 0,
          opcoes: [
            {
              ...opcao,
              foto_caminho: `${LOJA}/bacon`,
              loja_id: LOJA,
              grupo_id: CHAVE,
              ordem: 0,
            },
            { ...semFoto, foto_caminho: null },
          ],
          produto_grupos: [{ produto_id: PRODUTO }],
        },
        { ...grupo, id: CODIGO, opcoes: [opcao], produto_grupos: [] },
      ],
    };
    respostas.bairros_entrega = {
      data: [
        { id: BAIRRO, nome: "Centro", taxa_centavos: 500, loja_id: LOJA, ativo: true },
        { id: BAIRRO_2, nome: "Água Branca", taxa_centavos: 0, loja_id: LOJA, ativo: true },
      ],
    };
    expect(await buscarCardapio("x-tudo")).toEqual({
      nome: "X-Tudo",
      slug: "x-tudo",
      telefone: "(11) 3333-4444",
      endereco: "endereço da loja",
      logo: `http://supabase.invalid/storage/v1/object/public/produtos/${LOJA}/logo`,
      banner: `http://supabase.invalid/storage/v1/object/public/produtos/${LOJA}/banner`,
      cor: "azul",
      aberta: true,
      aceitaEntrega: true,
      pedidoMinimoCentavos: 2000,
      bairros: [
        { id: BAIRRO_2, nome: "Água Branca", taxaCentavos: 0 },
        { id: BAIRRO, nome: "Centro", taxaCentavos: 500 },
      ],
      categorias: [
        {
          id: CATEGORIA,
          nome: "Lanches",
          produtos: [
            {
              id: PRODUTO,
              nome: "X-Burger",
              descricao: "",
              preco_centavos: 1290,
              disponivel: true,
              foto: `http://supabase.invalid/storage/v1/object/public/produtos/${LOJA}/foto`,
              grupos: [
                {
                  ...grupo,
                  opcoes: [
                    {
                      ...opcao,
                      foto: `http://supabase.invalid/storage/v1/object/public/produtos/${LOJA}/bacon`,
                    },
                    { ...semFoto, foto: null },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });
    expect(comandos).toContainEqual(["grupos_opcoes.eq", "loja_id", LOJA]);
    expect(comandos).toContainEqual(["bairros_entrega.eq", "loja_id", LOJA]);
    expect(comandos).toContainEqual(["bairros_entrega.eq", "ativo", true]);

    // Obrigatório sem nenhuma opção disponível: o produto aparece esgotado.
    respostas.grupos_opcoes.data = [
      {
        ...grupo,
        minimo: 1,
        opcoes: [{ ...opcao, disponivel: false }],
        produto_grupos: [{ produto_id: PRODUTO }],
      },
    ];
    const esgotado = await buscarCardapio("x-tudo");
    expect(esgotado?.categorias[0].produtos[0].disponivel).toBe(false);
  });

  it.each([
    ["sem bairro ativo", true, []],
    ["com a entrega desligada", false, [{ id: BAIRRO, nome: "Centro", taxa_centavos: 0 }]],
  ])("%s, não oferece entrega", async (_nome, aceita_entrega, bairros) => {
    respostas.lojas = { data: { ...loja, aceita_entrega } };
    respostas.bairros_entrega = { data: bairros };
    expect(await buscarCardapio("x-tudo")).toMatchObject({
      aceitaEntrega: false,
      bairros: [],
    });
  });

  it("sem imagens nem cor válida, devolve vazio e a cor padrão", async () => {
    const sem = { logo_caminho: null, banner_caminho: null, cor: "dourado" };
    respostas.lojas = { data: { ...loja, ...sem } };
    expect(await buscarCardapio("x-tudo")).toMatchObject({
      logo: null,
      banner: null,
      cor: "laranja",
    });
  });

  it("pedido: sem dados pessoais, na página e na consulta repetida", async () => {
    Object.assign(respostas, {
      pedidos: { data: pedido },
      pedido_itens: { data: [linha] },
      lojas: { data: loja },
    });
    expect(await buscarPedido(CODIGO)).toEqual(visivel);
    const resposta = await GET(new Request("http://x"), {
      params: Promise.resolve({ codigo: CODIGO }),
    });
    expect(await resposta.json()).toEqual(visivel);
    const lidos = comandos.find(([comando]) => comando === "pedidos.select")?.[1];
    expect(lidos).not.toMatch(/endereco|bairro|referencia|cliente/);
    expect(comandos).toContainEqual(["pedido_itens.eq", "pedido_id", "id-interno"]);
  });

  it("cancelado leva o telefone da loja", async () => {
    Object.assign(respostas, {
      pedidos: { data: { ...pedido, status: "cancelado" } },
      pedido_itens: { data: [linha] },
      lojas: { data: loja },
    });
    expect((await buscarPedido(CODIGO))?.loja.telefone).toBe("(11) 3333-4444");
  });

  it("código ou slug inválido nem chega ao banco", async () => {
    expect(await buscarPedido("abc")).toBeNull();
    expect(await buscarCardapio("Não Existe")).toBeNull();
    expect(comandos).toEqual([]);
  });
});
