"use server";

import { exigirLoja } from "@/lib/acesso";
import { idValido } from "@/lib/cardapio";
import { podeMudar, type Etapa } from "@/lib/etapas";
import { criarClienteServidor } from "@/lib/supabase/servidor";
import { ERRO_SALVAR } from "../loja/mensagens";

/** "de" é a etapa que estava na tela: se já não for a do banco, nada é gravado. */
export async function mudarEtapa(
  id: string,
  de: Etapa,
  para: Etapa,
): Promise<{ ok: true } | { ok: false; erro: string }> {
  const loja = await exigirLoja();
  if (!idValido(id) || !podeMudar(de, para)) {
    return { ok: false, erro: ERRO_SALVAR };
  }

  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("pedidos")
    .update({ status: para })
    .eq("id", id)
    .eq("loja_id", loja.id)
    .eq("status", de)
    .eq("pagamento_status", "pago")
    .select("id");
  if (error) {
    console.error("Falha ao mudar a etapa:", error.code, error.message);
    return { ok: false, erro: ERRO_SALVAR };
  }
  if (data.length === 0) {
    return { ok: false, erro: "Este pedido já foi atualizado." };
  }
  return { ok: true };
}
