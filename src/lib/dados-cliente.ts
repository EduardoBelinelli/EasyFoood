import "server-only";
import { cache } from "react";
import { COR_PADRAO, corValida, type Cor } from "./aparencia";
import { emOrdemAlfabetica, type Bairro, type BairroCliente } from "./bairros";
import { idValido, type Grupo } from "./cardapio";
import { guardarPorSlug } from "./cardapio-guardado";
import type { Etapa } from "./etapas";
import type { CupomDoCliente } from "./cupons";
import { enderecoFoto } from "./foto";
import {
  faltaOpcao,
  type Escolha,
  type GrupoCliente,
  type OpcaoCliente,
} from "./opcoes";
import type { TipoPedido } from "./pedido";
import { criarClienteSecreto } from "./supabase/secreta";

// O cliente não tem login: estas leituras usam a chave secreta, que ignora o
// RLS. Por isso cada campo devolvido é escolhido um a um.

export type ProdutoCliente = {
  id: string;
  nome: string;
  descricao: string;
  preco_centavos: number;
  /** Falso também quando um grupo obrigatório está sem opção disponível. */
  disponivel: boolean;
  foto: string | null;
  grupos: GrupoCliente<OpcaoCliente>[];
};

export type CardapioCliente = {
  nome: string;
  slug: string;
  telefone: string;
  endereco: string;
  logo: string | null;
  banner: string | null;
  cor: Cor;
  aberta: boolean;
  /** Só com a entrega ligada e pelo menos um bairro ativo. */
  aceitaEntrega: boolean;
  /** Vale só para entrega e compara com o subtotal. Zero: sem mínimo. */
  pedidoMinimoCentavos: number;
  bairros: BairroCliente[];
  categorias: { id: string; nome: string; produtos: ProdutoCliente[] }[];
};

/** Cardápio da loja, só com categorias que têm produto. Null se o slug não existe. */
export const buscarCardapio = cache(
  guardarPorSlug("cardapio", async (slug): Promise<CardapioCliente | null> => {
    const supabase = criarClienteSecreto();
    const { data: loja, error } = await supabase
      .from("lojas")
      .select(
        "id, nome, slug, telefone, endereco, logo_caminho, banner_caminho, cor, aberta, aceita_entrega, pedido_minimo_centavos",
      )
      .eq("slug", slug)
      .maybeSingle();
    if (error) throw new Error(`Falha ao ler a loja: ${error.message}`);
    if (!loja) return null;

    const [categorias, produtos, grupos, bairros] = await Promise.all([
      supabase
        .from("categorias")
        .select("id, nome")
        .eq("loja_id", loja.id)
        .order("ordem")
        .order("id"),
      supabase
        .from("produtos")
        .select(
          "id, categoria_id, nome, descricao, preco_centavos, foto_caminho, disponivel",
        )
        .eq("loja_id", loja.id)
        .order("ordem")
        .order("criado_em"),
      supabase
        .from("grupos_opcoes")
        .select(
          "id, nome, minimo, maximo, opcoes(id, nome, descricao, preco_centavos, foto_caminho, disponivel), produto_grupos(produto_id)",
        )
        .eq("loja_id", loja.id)
        .order("ordem")
        .order("id")
        .order("ordem", { referencedTable: "opcoes" })
        .order("id", { referencedTable: "opcoes" })
        .overrideTypes<Grupo[], { merge: false }>(),
      supabase
        .from("bairros_entrega")
        .select("id, nome, taxa_centavos")
        .eq("loja_id", loja.id)
        .eq("ativo", true)
        .overrideTypes<Omit<Bairro, "ativo">[], { merge: false }>(),
    ]);
    const falha =
      categorias.error ?? produtos.error ?? grupos.error ?? bairros.error;
    if (falha) throw new Error(`Falha ao ler o cardápio: ${falha.message}`);

    const gruposDaLoja = (grupos.data ?? []).map((grupo) => ({
      usadoEm: new Set(grupo.produto_grupos.map(({ produto_id }) => produto_id)),
      grupo: {
        id: grupo.id,
        nome: grupo.nome,
        minimo: grupo.minimo,
        maximo: grupo.maximo,
        opcoes: grupo.opcoes.map((opcao) => ({
          id: opcao.id,
          nome: opcao.nome,
          descricao: opcao.descricao,
          preco_centavos: opcao.preco_centavos,
          foto: opcao.foto_caminho && enderecoFoto(opcao.foto_caminho),
          disponivel: opcao.disponivel,
        })),
      },
    }));
    const gruposDoProduto = (id: string): ProdutoCliente["grupos"] =>
      gruposDaLoja
        .filter(({ usadoEm }) => usadoEm.has(id))
        .map(({ grupo }) => grupo);

    const atendidos = loja.aceita_entrega
      ? emOrdemAlfabetica(bairros.data ?? [])
      : [];

    return {
      nome: loja.nome,
      slug: loja.slug,
      telefone: loja.telefone,
      endereco: loja.endereco,
      logo: loja.logo_caminho && enderecoFoto(loja.logo_caminho),
      banner: loja.banner_caminho && enderecoFoto(loja.banner_caminho),
      cor: corValida(loja.cor) ? loja.cor : COR_PADRAO,
      aberta: loja.aberta,
      aceitaEntrega: atendidos.length > 0,
      pedidoMinimoCentavos: loja.pedido_minimo_centavos,
      bairros: atendidos.map(({ id, nome, taxa_centavos }) => ({
        id,
        nome,
        taxaCentavos: taxa_centavos,
      })),
      categorias: (categorias.data ?? [])
        .map(({ id, nome }) => ({
          id,
          nome,
          produtos: (produtos.data ?? [])
            .filter((produto) => produto.categoria_id === id)
            .map((produto) => {
              const grupos = gruposDoProduto(produto.id);
              return {
                id: produto.id,
                nome: produto.nome,
                descricao: produto.descricao,
                preco_centavos: produto.preco_centavos,
                disponivel: produto.disponivel && !faltaOpcao(grupos),
                foto: produto.foto_caminho && enderecoFoto(produto.foto_caminho),
                grupos,
              };
            }),
        }))
        .filter((categoria) => categoria.produtos.length > 0),
    };
  }),
);

/**
 * Os cupons que este cliente pode ver agora, sem guardar: o que o dono muda vale na
 * próxima abertura. Quem entrou não recebe os de quem não tem conta.
 */
export async function buscarCuponsDoCliente(
  slug: string,
  clienteId?: string,
): Promise<CupomDoCliente[]> {
  const { data, error } = await criarClienteSecreto().rpc("cupons_do_cliente", {
    p_slug: slug,
    p_cliente_id: clienteId ?? null,
  });
  if (error) throw new Error(`Falha ao ler os cupons: ${error.message}`);
  return ((data ?? []) as CupomDoCliente[])
    .filter(({ publico }) => !clienteId || publico !== "sem_conta")
    .map((cupom) => ({
      codigo: cupom.codigo,
      tipo: cupom.tipo,
      desconto: cupom.desconto,
      pedido_minimo_centavos: cupom.pedido_minimo_centavos,
      valido_ate: cupom.valido_ate,
      uma_vez_por_cliente: cupom.uma_vez_por_cliente,
      publico: cupom.publico,
      ja_usado: cupom.ja_usado,
    }));
}

export type PedidoCliente = {
  numero: number;
  status: Etapa;
  pagamento: "pendente" | "pago" | "estornado";
  tipo: TipoPedido;
  /** Null sem cupom. */
  cupomCodigo: string | null;
  descontoCentavos: number;
  taxaEntregaCentavos: number;
  totalCentavos: number;
  itens: {
    nome: string;
    quantidade: number;
    precoCentavos: number;
    opcoes: Escolha[];
  }[];
  /** O telefone é o da loja, que já é público no cardápio. */
  loja: { nome: string; slug: string; telefone: string | null };
};

/**
 * Null se o código não existe. Não devolve nenhum dado pessoal do cliente, nem as
 * observações: a tela abre para qualquer pessoa que tenha o link.
 */
export async function buscarPedido(codigo: string): Promise<PedidoCliente | null> {
  if (!idValido(codigo)) return null;
  const supabase = criarClienteSecreto();
  const { data: pedido, error } = await supabase
    .from("pedidos")
    .select(
      "id, loja_id, numero, status, pagamento_status, tipo, cupom_codigo, desconto_centavos, taxa_entrega_centavos, total_centavos",
    )
    .eq("codigo", codigo)
    .maybeSingle();
  if (error) throw new Error(`Falha ao ler o pedido: ${error.message}`);
  if (!pedido) return null;

  const [itens, loja] = await Promise.all([
    supabase
      .from("pedido_itens")
      .select("nome, quantidade, preco_unitario_centavos, opcoes")
      .eq("pedido_id", pedido.id)
      .order("nome")
      .order("id"),
    supabase
      .from("lojas")
      .select("nome, slug, telefone")
      .eq("id", pedido.loja_id)
      .single(),
  ]);
  const falha = itens.error ?? loja.error;
  if (falha) throw new Error(`Falha ao ler o pedido: ${falha.message}`);

  return {
    numero: pedido.numero,
    status: pedido.status,
    pagamento: pedido.pagamento_status,
    tipo: pedido.tipo,
    cupomCodigo: pedido.cupom_codigo,
    descontoCentavos: pedido.desconto_centavos,
    taxaEntregaCentavos: pedido.taxa_entrega_centavos,
    totalCentavos: pedido.total_centavos,
    itens: (itens.data ?? []).map((item) => ({
      nome: item.nome,
      quantidade: item.quantidade,
      precoCentavos: item.preco_unitario_centavos,
      opcoes: (item.opcoes as Escolha[]).map(({ grupo, nome }) => ({ grupo, nome })),
    })),
    loja: {
      nome: loja.data?.nome,
      slug: loja.data?.slug,
      telefone: loja.data?.telefone,
    },
  };
}
