import type { TipoPedido } from "./pedido";

export type Etapa =
  | "novo"
  | "em_preparo"
  | "pronto"
  | "saiu_para_entrega"
  | "concluido"
  | "cancelado";

type EtapaAberta = Exclude<Etapa, "concluido" | "cancelado">;
/** "retirada" só existe na tela: no banco, o pedido está em "pronto". */
export type Coluna = EtapaAberta | "retirada";

/** Etapas em andamento, na ordem das colunas do painel. */
export const ETAPAS_ABERTAS: { etapa: EtapaAberta; titulo: string }[] = [
  { etapa: "novo", titulo: "Novos" },
  { etapa: "em_preparo", titulo: "Em preparo" },
  { etapa: "pronto", titulo: "Prontos" },
  { etapa: "saiu_para_entrega", titulo: "Em entrega" },
];

export const COLUNAS: { coluna: Coluna; titulo: string }[] = [
  ...ETAPAS_ABERTAS.map(({ etapa, titulo }) => ({ coluna: etapa, titulo })),
  { coluna: "retirada", titulo: "Retirada" },
];

/** A coluna do pedido no painel. Null se terminou. */
export function colunaDoPedido({
  tipo,
  status,
}: {
  tipo: TipoPedido;
  status: Etapa;
}): Coluna | null {
  if (status === "concluido" || status === "cancelado") return null;
  return tipo === "retirada" && status === "pronto" ? "retirada" : status;
}

/** Do pagamento ao fim. Só a entrega passa por "saiu_para_entrega". */
const CAMINHOS: Record<TipoPedido, Etapa[]> = {
  retirada: ["novo", "em_preparo", "pronto", "concluido"],
  entrega: ["novo", "em_preparo", "pronto", "saiu_para_entrega", "concluido"],
};

function proximaEtapa(tipo: TipoPedido, de: unknown): Etapa | undefined {
  const posicao = CAMINHOS[tipo].findIndex((etapa) => etapa === de);
  return posicao < 0 ? undefined : CAMINHOS[tipo][posicao + 1];
}

/**
 * Tipos de pedido que podem dar este passo: um de cada vez, ou cancelar enquanto
 * não terminou. Lista vazia: ninguém pode.
 */
export function tiposDoPasso(de: unknown, para: unknown): TipoPedido[] {
  return (["retirada", "entrega"] as const).filter((tipo) => {
    const proxima = proximaEtapa(tipo, de);
    return proxima !== undefined && (para === proxima || para === "cancelado");
  });
}

export function podeMudar(tipo: TipoPedido, de: unknown, para: unknown): boolean {
  return tiposDoPasso(de, para).includes(tipo);
}

const BOTOES: Partial<Record<Etapa, string>> = {
  em_preparo: "Começar preparo",
  pronto: "Marcar como pronto",
  saiu_para_entrega: "Saiu para entrega",
  concluido: "Concluir",
};

/** Para onde o pedido vai e o botão do painel que leva até lá. Null se terminou. */
export function proximoPasso({ tipo, status }: { tipo: TipoPedido; status: Etapa }) {
  const para = proximaEtapa(tipo, status);
  if (!para) return null;
  const entregue = tipo === "entrega" && para === "concluido";
  return { para, botao: entregue ? "Marcar como entregue" : BOTOES[para] };
}

const TEXTOS: Record<Etapa, string> = {
  novo: "Pedido recebido",
  em_preparo: "Em preparo",
  pronto: "Pronto",
  saiu_para_entrega: "Saiu para entrega",
  concluido: "Concluído",
  cancelado: "Pedido cancelado",
};

/** Texto do painel. No banco, a última etapa é sempre "concluido": só ele muda com o tipo. */
export function textoDaEtapa(tipo: TipoPedido, etapa: Etapa): string {
  return tipo === "entrega" && etapa === "concluido" ? "Entregue" : TEXTOS[etapa];
}

/** O cliente lê outros nomes em duas etapas; no banco, elas são as mesmas do painel. */
const TEXTOS_DO_CLIENTE: Record<Etapa, string> = {
  ...TEXTOS,
  saiu_para_entrega: "A caminho",
  concluido: "Entregue",
};

type PedidoDoCliente = { tipo: TipoPedido; status: Etapa; pagamento: string };

/** Etapas que o cliente acompanha em /pedido/{codigo}. */
export function etapasDoCliente(tipo: TipoPedido): { status: Etapa; texto: string }[] {
  return CAMINHOS[tipo].map((status) => ({
    status,
    texto: TEXTOS_DO_CLIENTE[status],
  }));
}

/** O mesmo texto da tela do pedido, para a lista em Meus pedidos. */
export function situacaoDoPedido({ status, pagamento }: PedidoDoCliente): string {
  return pagamento === "pendente" && status !== "cancelado"
    ? "Aguardando pagamento"
    : TEXTOS_DO_CLIENTE[status];
}

/** Posição em etapasDoCliente; -1 enquanto o pagamento está pendente. */
export function etapaDoCliente({ tipo, status, pagamento }: PedidoDoCliente): number {
  return pagamento === "pendente" ? -1 : CAMINHOS[tipo].indexOf(status);
}
