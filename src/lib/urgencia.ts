import { colunaDoPedido, type Coluna } from "./etapas";
import type { PedidoPainel } from "./pedidos-painel";

/** Parado na mesma etapa a partir deste tempo, o pedido aparece em Urgência. */
export const MINUTOS_PARA_URGENCIA = 5;

/** Em entrega e Retirada ficam de fora: ali, esperar faz parte. */
const COLUNAS_COM_URGENCIA: (Coluna | null)[] = ["novo", "em_preparo", "pronto"];

/** Parado há mais tempo primeiro. O banco só mexe em atualizado_em ao mudar de etapa. */
export function pedidosUrgentes(pedidos: PedidoPainel[], agora: number): PedidoPainel[] {
  const desde = (pedido: PedidoPainel) => Date.parse(pedido.atualizado_em);
  return pedidos
    .filter(
      (pedido) =>
        COLUNAS_COM_URGENCIA.includes(colunaDoPedido(pedido)) &&
        agora - desde(pedido) >= MINUTOS_PARA_URGENCIA * 60_000,
    )
    .sort((a, b) => desde(a) - desde(b));
}
