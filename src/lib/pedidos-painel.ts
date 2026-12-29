import "server-only";
import { exigirLoja, exigirUsuario, lojaDoMaster } from "./acesso";
import { ETAPAS_ABERTAS, type Etapa } from "./etapas";
import { inicioDoDia } from "./horario";
import type { Escolha } from "./opcoes";
import { criarClienteServidor } from "./supabase/servidor";

export type PedidoPainel = {
  id: string;
  numero: number;
  status: Etapa;
  tipo: "retirada" | "entrega";
  cliente_nome: string;
  cliente_telefone: string;
  endereco_entrega: string | null;
  /** Nulos na retirada e nos pedidos de antes dos bairros. */
  entrega_bairro: string | null;
  entrega_referencia: string | null;
  /** O nome é uma cópia: se o entregador for excluído, só o id fica nulo. */
  entregador_id: string | null;
  entregador_nome: string | null;
  observacao: string;
  subtotal_centavos: number;
  /** Cópias da hora da compra. Sem cupom, o código é nulo e o desconto, zero. */
  cupom_codigo: string | null;
  desconto_centavos: number;
  taxa_entrega_centavos: number;
  total_centavos: number;
  pago_em: string;
  atualizado_em: string;
  pedido_itens: {
    nome: string;
    quantidade: number;
    /** Cópia da hora da compra, já com os adicionais. */
    preco_unitario_centavos: number;
    observacao: string;
    opcoes: Escolha[];
  }[];
};

/** "agora" é a hora do servidor, para o relógio errado de um aparelho não atrapalhar. */
export type ListaPedidos = { pedidos: PedidoPainel[]; agora: number };

/** Pedidos pagos da loja logada: todos em andamento e os finalizados de hoje. */
export async function buscarPedidosDaLoja(): Promise<ListaPedidos> {
  await exigirUsuario();
  const lojaId = await lojaDoMaster();
  const supabase = await criarClienteServidor();
  const agora = new Date();
  // Uma consulta só: um pedido que muda de etapa no meio não aparece duas vezes.
  // Sai junto com a leitura da loja, por isso não filtra por ela: quem limita à loja do
  // login é a regra do banco (minhas_lojas).
  const consulta = supabase
    .from("pedidos")
    .select(
      "id, numero, status, tipo, cliente_nome, cliente_telefone, endereco_entrega, entrega_bairro, entrega_referencia, entregador_id, entregador_nome, observacao, subtotal_centavos, cupom_codigo, desconto_centavos, taxa_entrega_centavos, total_centavos, pago_em, atualizado_em, pedido_itens(nome, quantidade, preco_unitario_centavos, observacao, opcoes)",
    )
    .eq("pagamento_status", "pago")
    .or(
      `status.in.(${ETAPAS_ABERTAS.map(({ etapa }) => etapa)}),atualizado_em.gte."${inicioDoDia(agora)}"`,
    );
  const pedidos = (lojaId ? consulta.eq("loja_id", lojaId) : consulta)
    .order("pago_em")
    .order("numero")
    .overrideTypes<PedidoPainel[], { merge: false }>();
  const [{ data, error }] = await Promise.all([pedidos, exigirLoja()]);
  if (error) throw new Error(`Falha ao ler os pedidos: ${error.message}`);
  return { pedidos: data, agora: agora.getTime() };
}
