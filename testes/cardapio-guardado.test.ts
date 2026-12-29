import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import * as conta from "@/app/loja/[slug]/acoes";
import { mudarAberta } from "@/app/painel/acoes";
import * as cardapio from "@/app/painel/cardapio/acoes";
import * as loja from "@/app/painel/loja/acoes";
import { guardarPorSlug, vencerCardapio } from "@/lib/cardapio-guardado";
import { buscarLoja } from "@/lib/conta-cliente";
import { buscarCardapio } from "@/lib/dados-cliente";

const LOJA = vi.hoisted(() => "10000000-0000-4000-8000-000000000001");
const ID = "30000000-0000-4000-8000-000000000003";
const OUTRO = "30000000-0000-4000-8000-000000000004";

type Resposta = { data?: unknown; error?: { code?: string; message: string } | null };
type Entrada = { valor: string; vence: number; tags: string[] };

// O que o Next faz: guarda por função, partes e argumentos; erro não é guardado; vencido
// pelo tempo, ainda devolve o antigo uma vez; vencido pela etiqueta, some.
const { passos, guardados, respostas, supabase } = vi.hoisted(() => {
  const respostas: Record<string, Resposta> = {};
  const passos: string[] = [];
  const pedido = (alvo: string): object =>
    new Proxy(
      {},
      {
        get(_alvo, comando: string) {
          if (comando === "then") {
            passos.push(`banco:${alvo}`);
            const resposta = { data: { id: "1" }, error: null, ...respostas[alvo] };
            return (pronto: (r: unknown) => void) => pronto(resposta);
          }
          return () => pedido(alvo);
        },
      },
    );
  return {
    passos,
    respostas,
    guardados: new Map<string, Entrada>(),
    supabase: { from: pedido, rpc: pedido, storage: { from: () => pedido("fotos") } },
  };
});
vi.unmock("@/lib/cardapio-guardado");
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  refresh: () => passos.push("refresh"),
  updateTag(tag: string) {
    passos.push(`vencer:${tag}`);
    for (const [chave, { tags }] of guardados) {
      if (tags.includes(tag)) guardados.delete(chave);
    }
  },
  unstable_cache:
    (
      ler: (...valores: unknown[]) => Promise<unknown>,
      partes: string[],
      { tags, revalidate }: { tags: string[]; revalidate: number },
    ) =>
    async (...valores: unknown[]) => {
      const chave = JSON.stringify([ler.toString(), partes, valores]);
      const guardar = async () => {
        const valor = await ler(...valores);
        const vence = Date.now() + revalidate * 1000;
        guardados.set(chave, { valor: JSON.stringify(valor), vence, tags });
        return valor;
      };
      const antigo = guardados.get(chave);
      if (!antigo) return guardar();
      if (antigo.vence <= Date.now()) guardar().catch(() => {});
      return JSON.parse(antigo.valor);
    },
}));
vi.mock("next/headers", () => ({ cookies: async () => new Map() }));
vi.mock("@/lib/supabase/servidor", () => ({ criarClienteServidor: async () => supabase }));
vi.mock("@/lib/supabase/secreta", () => ({ criarClienteSecreto: () => supabase }));
vi.mock("@/lib/acesso", () => {
  const daConta = { id: LOJA, slug: "x-tudo", papel: "dono" };
  const devolver = async () => daConta;
  return {
    ...{ exigirUsuario: devolver, exigirLoja: devolver, exigirDono: devolver },
    buscarLojaDoDono: devolver,
  };
});

const vencidas = () =>
  passos.filter((passo) => passo.startsWith("vencer:")).map((p) => p.slice(7));

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 });
  passos.length = 0;
  guardados.clear();
  for (const alvo of Object.keys(respostas)) delete respostas[alvo];
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => void vi.useRealTimers());

describe("guardar", () => {
  const montar = () => {
    const ler = vi.fn(async (slug: string): Promise<{ de: string } | null> => ({ de: slug }));
    return { ler, buscar: guardarPorSlug("teste", ler) };
  };

  it("lê o banco uma vez por loja, sem misturar as lojas", async () => {
    const { ler, buscar } = montar();
    expect(await buscar("x-tudo")).toEqual({ de: "x-tudo" });
    expect(await buscar("x-tudo")).toEqual({ de: "x-tudo" });
    expect(await buscar("outra")).toEqual({ de: "outra" });
    expect(ler.mock.calls).toEqual([["x-tudo"], ["outra"]]);
  });

  it("vencer a etiqueta de uma loja só atinge ela", async () => {
    const { ler, buscar } = montar();
    await buscar("x-tudo");
    await buscar("outra");
    vencerCardapio("x-tudo");
    await buscar("x-tudo");
    await buscar("outra");
    expect(ler.mock.calls).toEqual([["x-tudo"], ["outra"], ["x-tudo"]]);
  });

  it("passados 60 segundos, quem abre já recebe o de agora", async () => {
    const { ler, buscar } = montar();
    await buscar("x-tudo");
    ler.mockResolvedValue({ de: "novo" });
    vi.advanceTimersByTime(59_999);
    expect(await buscar("x-tudo")).toEqual({ de: "x-tudo" });
    vi.advanceTimersByTime(1);
    expect(await buscar("x-tudo")).toEqual({ de: "novo" });
  });

  it("loja que não existe não fica guardada, nem falha do banco", async () => {
    const { ler, buscar } = montar();
    ler.mockResolvedValueOnce(null);
    expect(await buscar("nova")).toBeNull();
    ler.mockRejectedValueOnce(new Error("fora do ar"));
    await expect(buscar("nova")).rejects.toThrow("fora do ar");
    expect(guardados.size).toBe(0);
    expect(await buscar("nova")).toEqual({ de: "nova" });
  });

  it("endereço inválido nem é lido nem vira etiqueta", async () => {
    const { ler, buscar } = montar();
    expect(await buscar("Não Existe")).toBeNull();
    vencerCardapio("a".repeat(300));
    expect(ler).not.toHaveBeenCalled();
    expect(vencidas()).toEqual([]);
  });

  it("buscarCardapio e buscarLoja usam a mesma etiqueta, sem se misturar", async () => {
    respostas.lojas = { data: { id: LOJA, nome: "X-Tudo", slug: "x-tudo", cor: "azul" } };
    for (const tabela of ["categorias", "produtos", "grupos_opcoes", "bairros_entrega"]) {
      respostas[tabela] = { data: [] };
    }
    expect(await buscarLoja("x-tudo")).toEqual({ id: LOJA, nome: "X-Tudo", cor: "azul" });
    expect(await buscarCardapio("x-tudo")).toMatchObject({ nome: "X-Tudo", categorias: [] });
    expect([...guardados.values()].map(({ tags }) => tags)).toEqual([
      ["cardapio:x-tudo"],
      ["cardapio:x-tudo"],
    ]);
    const idas = passos.length;
    await Promise.all([buscarLoja("x-tudo"), buscarCardapio("x-tudo")]);
    expect(passos).toHaveLength(idas);
  });
});

const jpeg = () => new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2])], "a.jpg");
const produto = { nome: "X", descricao: "", preco: "1,00", categoriaId: ID };
const grupo = {
  ...{ nome: "Adicionais", obrigatorio: false, maximo: "1" },
  opcoes: [{ id: null, nome: "Bacon", preco: "" }],
};
const dadosLoja = {
  ...{ nome: "X-Tudo", slug: "x-tudo", telefone: "" },
  ...{ cep: "", numero: "", rua: "", bairro: "" },
  ...{ aceitaEntrega: false, pedidoMinimo: "" },
};

/** Cada ação que muda algo que o cliente vê, e a tabela ou função que ela grava. */
const acoes: [string, () => Promise<{ ok: boolean }>, string][] = [
  ["categoria nova", () => cardapio.salvarCategoria(null, "Lanches"), "categorias"],
  ["renomear categoria", () => cardapio.salvarCategoria(ID, "Lanches"), "categorias"],
  ["excluir categoria", () => cardapio.excluirCategoria(ID), "categorias"],
  ["produto", () => cardapio.salvarProduto(ID, produto, null), "salvar_produto"],
  ["foto do produto", () => cardapio.salvarProduto(ID, produto, jpeg()), "salvar_produto"],
  ["excluir produto", () => cardapio.excluirProduto(ID), "produtos"],
  ["produto esgotado", () => cardapio.mudarDisponivel(ID, false), "produtos"],
  ["grupo", () => cardapio.salvarGrupo(null, grupo), "salvar_grupo"],
  ["excluir grupo", () => cardapio.excluirGrupo(ID), "grupos_opcoes"],
  ["foto da opção", () => cardapio.salvarFotoOpcao(ID, jpeg()), "opcoes"],
  ["opção esgotada", () => cardapio.mudarOpcaoDisponivel(ID, false), "opcoes"],
  ["bairro", () => loja.salvarBairro(null, { nome: "Centro", taxa: "5" }), "bairros_entrega"],
  ["bairro pausado", () => loja.mudarBairroAtivo(ID, false), "bairros_entrega"],
  ["excluir bairro", () => loja.excluirBairro(ID), "bairros_entrega"],
  ["dados da loja", () => loja.salvarLoja(dadosLoja), "lojas"],
  ["banner", () => loja.salvarImagem("banner", jpeg()), "lojas"],
  ["tirar o logo", () => loja.salvarImagem("logo", null), "lojas"],
  ["cor", () => loja.mudarCor("azul"), "lojas"],
  ["fechar a loja", () => mudarAberta(false), "lojas"],
];

describe("ações do painel", () => {
  beforeEach(() => {
    respostas.grupos_opcoes = { data: { opcoes: [] } };
    respostas.opcoes = { data: { foto_caminho: null } };
  });

  it.each(acoes)("%s vence a etiqueta da loja, depois de gravar", async (_nome, acao, alvo) => {
    expect((await acao()).ok).toBe(true);
    expect(new Set(vencidas())).toEqual(new Set(["cardapio:x-tudo"]));
    expect(passos.indexOf(`banco:${alvo}`)).toBeGreaterThanOrEqual(0);
    expect(passos.lastIndexOf(`banco:${alvo}`)).toBeLessThan(
      passos.indexOf("vencer:cardapio:x-tudo"),
    );
  });

  it.each(acoes)("%s, se o banco recusar, não vence nada", async (_nome, acao, alvo) => {
    respostas[alvo] = { data: null, error: { code: "XX000", message: "falhou" } };
    expect((await acao()).ok).toBe(false);
    expect(vencidas()).toEqual([]);
  });

  it.each([
    ["categorias", cardapio.moverCategoria],
    ["grupos_opcoes", cardapio.moverGrupo],
  ])("mudar a ordem de %s vence a etiqueta", async (tabela, mover) => {
    respostas[tabela] = { data: [{ id: ID, ordem: 0 }, { id: OUTRO, ordem: 1 }] };
    expect(await mover(ID, "descer")).toEqual({ ok: true });
    expect(vencidas()).toEqual(["cardapio:x-tudo"]);
  });

  it("endereço do cardápio forjado na página Loja: vence só o da loja", async () => {
    const forjado = { ...dadosLoja, slug: "x-novo" };
    expect(await loja.salvarLoja(forjado)).toEqual({ ok: true });
    expect(vencidas()).toEqual(["cardapio:x-tudo"]);
  });

  it("entregador não aparece para o cliente: não vence", async () => {
    const entregador = { nome: "Zé", whatsapp: "(11) 91234-5678" };
    expect((await loja.salvarEntregador(null, entregador)).ok).toBe(true);
    expect(vencidas()).toEqual([]);
  });
});

describe("pedido do cliente", () => {
  const enviar = () =>
    conta.enviarPedido(
      "x-tudo",
      ID,
      {
        ...{ nome: "Ana", telefone: "(11) 91234-5678", tipo: "retirada", bairroId: "" },
        ...{ rua: "", numero: "", referencia: "", observacao: "" },
      },
      [{ produtoId: ID, quantidade: 1, opcoes: [] }],
      100,
    );

  it("recusado: vence a etiqueta antes de atualizar a tela", async () => {
    respostas.criar_pedido = { data: { erro: "total_mudou" } };
    expect((await enviar()).ok).toBe(false);
    expect(passos).toEqual(["banco:criar_pedido", "vencer:cardapio:x-tudo", "refresh"]);
  });

  it("aceito: não mexe no cardápio guardado", async () => {
    respostas.criar_pedido = { data: { codigo: ID, na_conta: false } };
    expect((await enviar()).ok).toBe(true);
    expect(passos).toEqual(["banco:criar_pedido"]);
  });
});
