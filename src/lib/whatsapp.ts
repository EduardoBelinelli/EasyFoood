import { centavosParaTexto } from "./dinheiro";
import { colunaDoPedido } from "./etapas";
import type { PedidoPainel } from "./pedidos-painel";
import { normalizarTelefone } from "./telefone";

/** Número com DDD e sem o 55. A mensagem abre pronta: quem envia é a pessoa. */
export function linkWhatsApp(numero: string, mensagem: string): string {
  return `https://wa.me/55${numero}?text=${encodeURIComponent(mensagem)}`;
}

/** Tudo o que o entregador precisa, sem as linhas vazias. */
export function mensagemDaEntrega(
  pedido: PedidoPainel,
  loja: { nome: string; endereco: string },
): string {
  const linhas: [string, string | null][] = [
    ["Retirar em", [loja.nome, loja.endereco].filter(Boolean).join(", ")],
    ["Cliente", pedido.cliente_nome],
    ["Telefone", pedido.cliente_telefone],
    ["Entregar em", pedido.endereco_entrega],
    ["Referência", pedido.entrega_referencia],
    ["Observação", pedido.observacao],
    ["Total", `${centavosParaTexto(pedido.total_centavos)} (já pago)`],
  ];
  return [
    `Nova corrida! Entrega do pedido nº ${pedido.numero}`,
    ...linhas.flatMap(([rotulo, valor]) =>
      valor?.trim() ? [`${rotulo}: ${valor.trim()}`] : [],
    ),
  ].join("\n");
}

export function mensagemAoCliente(pedido: PedidoPainel, nomeLoja: string): string {
  return `Olá, ${pedido.cliente_nome.trim()}! Aqui é da ${nomeLoja}, sobre o seu pedido nº ${pedido.numero}.`;
}

/** Para avisar que o pedido espera na coluna Retirada. Null fora dela ou sem telefone que sirva. */
export function linkDaRetirada(pedido: PedidoPainel, nomeLoja: string): string | null {
  const telefone = normalizarTelefone(pedido.cliente_telefone);
  if (!telefone || colunaDoPedido(pedido) !== "retirada") return null;
  return linkWhatsApp(
    telefone,
    `Olá, ${pedido.cliente_nome.trim()}! Aqui é da ${nomeLoja}. Seu pedido nº ${pedido.numero} está pronto para retirada.`,
  );
}

export function mensagemDoComprovante(numero: number, totalCentavos: number): string {
  return `Olá! Segue o comprovante do pedido nº ${numero}, no valor de ${centavosParaTexto(totalCentavos)}.`;
}
