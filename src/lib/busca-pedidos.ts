import { simplificar } from "./busca";
import type { PedidoPainel } from "./pedidos-painel";

/** "12", "#12" e "nº 12" procuram pelo começo do número; o resto, dentro do nome. */
export function buscarPedidos(pedidos: PedidoPainel[], busca: string): PedidoPainel[] {
  const numero = /^(?:#|n[º°o]?\.?)?\s*(\d+)$/i.exec(busca.trim())?.[1];
  if (numero) {
    // Entre os que começam igual, o menor é o próprio número digitado.
    return pedidos
      .filter((pedido) => String(pedido.numero).startsWith(numero))
      .sort((a, b) => a.numero - b.numero);
  }
  const nome = simplificar(busca);
  return pedidos.filter(({ cliente_nome }) => simplificar(cliente_nome).includes(nome));
}
