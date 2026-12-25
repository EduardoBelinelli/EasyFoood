import "server-only";
import { cache } from "react";
import { idValido, type Grupo } from "./cardapio";
import { enderecoFoto } from "./foto";
import { faltaOpcao, type Escolha, type GrupoCliente } from "./opcoes";
import type { TipoPedido } from "./pedido";
import { slugValido } from "./slug";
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
  grupos: GrupoCliente[];
};

export type CardapioCliente = {
  nome: string;
  slug: string;
  aberta: boolean;
  aceitaEntrega: boolean;
  taxaEntregaCentavos: number;
  categorias: { id: string; nome: string; produtos: ProdutoCliente[] }[];
};

/** Cardápio da loja, só com categorias que têm produto. Null se o slug não existe. */
export const buscarCardapio = cache(
  async (slug: string): Promise<CardapioCliente | null> => {
    if (!slugValido(slug)) return null;
    const supabase = criarClienteSecreto();
    const { data: loja, error } = await supabase
      .from("lojas")
      .select("id, nome, slug, aberta, aceita_entrega, taxa_entrega_centavos")
      .eq("slug", slug)
      .maybeSingle();
    if (error) throw new Error(`Falha ao ler a loja: ${error.message}`);
    if (!loja) return null;

    const [categorias, produtos, grupos] = await Promise.all([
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
          "id, nome, minimo, maximo, opcoes(id, nome, preco_centavos, disponivel), produto_grupos(produto_id)",
        )
        .eq("loja_id", loja.id)
        .order("ordem")
        .order("id")
        .order("ordem", { referencedTable: "opcoes" })
        .order("id", { referencedTable: "opcoes" })
        .overrideTypes<Grupo[], { merge: false }>(),
    ]);
    const falha = categorias.error ?? produtos.error ?? grupos.error;
    if (falha) throw new Error(`Falha ao ler o cardápio: ${falha.message}`);

    const gruposDaLoja = (grupos.data ?? []).map((grupo) => ({
      usadoEm: new Set(grupo.produto_grupos.map(({ produto_id }) => produto_id)),
      grupo: {
        id: grupo.id,
        nome: grupo.nome,
        minimo: grupo.minimo,
        maximo: grupo.maximo,
        opcoes: grupo.opcoes.map(({ id, nome, preco_centavos, disponivel }) => ({
          id,
          nome,
          preco_centavos,
          disponivel,
        })),
      },
    }));
    const gruposDoProduto = (id: string): GrupoCliente[] =>
      gruposDaLoja
        .filter(({ usadoEm }) => usadoEm.has(id))
        .map(({ grupo }) => grupo);

    return {
      nome: loja.nome,
      slug: loja.slug,
      aberta: loja.aberta,
      aceitaEntrega: loja.aceita_entrega,
      taxaEntregaCentavos: loja.taxa_entrega_centavos,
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
  },
);

export type PedidoCliente = {
  numero: number;
  status: "novo" | "em_preparo" | "pronto" | "concluido" | "cancelado";
  pagamento: "pendente" | "pago" | "estornado";
  tipo: TipoPedido;
  taxaEntregaCentavos: number;
  totalCentavos: number;
  itens: {
    nome: string;
    quantidade: number;
    precoCentavos: number;
    observacao: string;
    opcoes: Escolha[];
  }[];
  /** O telefone só vai quando a tela pede para falar com a loja. */
  loja: { nome: string; telefone: string | null };
};

/** Null se o código não existe. Não devolve nenhum dado pessoal do cliente. */
export async function buscarPedido(codigo: string): Promise<PedidoCliente | null> {
  if (!idValido(codigo)) return null;
  const supabase = criarClienteSecreto();
  const { data: pedido, error } = await supabase
    .from("pedidos")
    .select(
      "id, loja_id, numero, status, pagamento_status, tipo, taxa_entrega_centavos, total_centavos",
    )
    .eq("codigo", codigo)
    .maybeSingle();
  if (error) throw new Error(`Falha ao ler o pedido: ${error.message}`);
  if (!pedido) return null;

  const [itens, loja] = await Promise.all([
    supabase
      .from("pedido_itens")
      .select("nome, quantidade, preco_unitario_centavos, observacao, opcoes")
      .eq("pedido_id", pedido.id)
      .order("nome")
      .order("id"),
    supabase
      .from("lojas")
      .select("nome, telefone")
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
    taxaEntregaCentavos: pedido.taxa_entrega_centavos,
    totalCentavos: pedido.total_centavos,
    itens: (itens.data ?? []).map((item) => ({
      nome: item.nome,
      quantidade: item.quantidade,
      precoCentavos: item.preco_unitario_centavos,
      observacao: item.observacao,
      opcoes: (item.opcoes as Escolha[]).map(({ grupo, nome }) => ({ grupo, nome })),
    })),
    loja: {
      nome: loja.data?.nome,
      telefone: pedido.status === "cancelado" ? loja.data?.telefone : null,
    },
  };
}
