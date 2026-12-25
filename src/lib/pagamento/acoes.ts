"use server";

import { refresh } from "next/cache";
import { ERRO_PAGAMENTO, PAGAMENTO_INDISPONIVEL } from "./mensagens";
import { marcarComoPago, simulacaoLigada } from "./simulacao";

export async function simularPagamento(
  codigo: string,
): Promise<{ ok: true } | { ok: false; erro: string }> {
  // Esconder o botão não basta: a ação pode ser chamada por fora da tela.
  if (!simulacaoLigada()) return { ok: false, erro: PAGAMENTO_INDISPONIVEL };
  const { ok } = await marcarComoPago(codigo);
  if (!ok) return { ok: false, erro: ERRO_PAGAMENTO };
  refresh();
  return { ok: true };
}
