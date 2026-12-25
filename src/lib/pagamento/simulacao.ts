import "server-only";
import { idValido } from "../cardapio";
import { criarClienteSecreto } from "../supabase/secreta";

/** Só com "npm run dev". No sistema publicado, NODE_ENV é "production". */
export function simulacaoLigada(): boolean {
  return process.env.NODE_ENV === "development";
}

/** Repetir não muda nada: só alcança pedido ainda pendente. */
export async function marcarComoPago(codigo: string): Promise<{ ok: boolean }> {
  if (!idValido(codigo)) return { ok: false };
  const { error } = await criarClienteSecreto()
    .from("pedidos")
    .update({ pagamento_status: "pago", pago_em: new Date().toISOString() })
    .eq("codigo", codigo)
    .eq("pagamento_status", "pendente")
    .neq("status", "cancelado");
  if (error) {
    console.error("Falha ao marcar como pago:", error.code, error.message);
    return { ok: false };
  }
  return { ok: true };
}
