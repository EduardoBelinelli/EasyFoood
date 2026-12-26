export type Etapa = "novo" | "em_preparo" | "pronto" | "concluido" | "cancelado";

type EtapaAberta = "novo" | "em_preparo" | "pronto";

/** Etapas em andamento, na ordem, com o próximo passo de cada uma. */
export const ETAPAS_ABERTAS: {
  etapa: EtapaAberta;
  titulo: string;
  proxima: Etapa;
  botao: string;
}[] = [
  {
    etapa: "novo",
    titulo: "Novos",
    proxima: "em_preparo",
    botao: "Começar preparo",
  },
  {
    etapa: "em_preparo",
    titulo: "Em preparo",
    proxima: "pronto",
    botao: "Marcar como pronto",
  },
  {
    etapa: "pronto",
    titulo: "Prontos",
    proxima: "concluido",
    botao: "Concluir",
  },
];

/** Um passo de cada vez, ou cancelar enquanto não terminou. */
export function podeMudar(de: unknown, para: unknown): boolean {
  const atual = ETAPAS_ABERTAS.find(({ etapa }) => etapa === de);
  return Boolean(atual) && (para === atual?.proxima || para === "cancelado");
}

/** Etapas que o cliente acompanha em /pedido/{codigo}. */
export const ETAPAS_CLIENTE: { status: Etapa; texto: string }[] = [
  { status: "novo", texto: "Pedido recebido" },
  { status: "em_preparo", texto: "Em preparo" },
  { status: "pronto", texto: "Pronto" },
  { status: "concluido", texto: "Concluído" },
];

/** O mesmo texto da tela do pedido, para a lista em Meus pedidos. */
export function situacaoDoPedido(pedido: { status: Etapa; pagamento: string }): string {
  if (pedido.status === "cancelado") return "Pedido cancelado";
  return ETAPAS_CLIENTE[etapaDoCliente(pedido)]?.texto ?? "Aguardando pagamento";
}

/** Posição em ETAPAS_CLIENTE; -1 enquanto o pagamento está pendente. */
export function etapaDoCliente(pedido: { status: Etapa; pagamento: string }): number {
  if (pedido.pagamento === "pendente") return -1;
  return ETAPAS_CLIENTE.findIndex(({ status }) => status === pedido.status);
}
