import { BotaoSimular } from "./botao-simular";
import { PAGAMENTO_INDISPONIVEL } from "./mensagens";
import { simulacaoLigada } from "./simulacao";

/**
 * Parte de pagamento da tela do pedido. Para usar o provedor de verdade, troque
 * só o conteúdo desta pasta: a tela do pedido continua a mesma.
 */
export function Pagamento({ codigo }: { codigo: string }) {
  if (!simulacaoLigada()) return <p>{PAGAMENTO_INDISPONIVEL}</p>;
  return <BotaoSimular codigo={codigo} />;
}
