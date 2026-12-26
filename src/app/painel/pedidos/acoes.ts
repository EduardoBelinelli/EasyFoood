"use server";

import { exigirLoja } from "@/lib/acesso";
import { idValido } from "@/lib/cardapio";
import { buscarEntregadores } from "@/lib/dados-entregadores";
import type { Entregador } from "@/lib/entregadores";
import { tiposDoPasso, type Etapa } from "@/lib/etapas";
import { criarClienteServidor } from "@/lib/supabase/servidor";
import { ERRO_SALVAR } from "../loja/mensagens";
import { ERRO_ENTREGADORES } from "./mensagens";

/**
 * "de" é a etapa que estava na tela: se já não for a do banco, nada é gravado. O
 * mesmo vale para o tipo, quando o passo é só da entrega ou só da retirada.
 */
export async function mudarEtapa(
  id: string,
  de: Etapa,
  para: Etapa,
): Promise<{ ok: true } | { ok: false; erro: string }> {
  const loja = await exigirLoja();
  const tipos = tiposDoPasso(de, para);
  if (!idValido(id) || tipos.length === 0) {
    return { ok: false, erro: ERRO_SALVAR };
  }

  const supabase = await criarClienteServidor();
  const gravacao = supabase
    .from("pedidos")
    .update({ status: para })
    .eq("id", id)
    .eq("loja_id", loja.id)
    .eq("status", de)
    .eq("pagamento_status", "pago");
  const { data, error } = await (
    tipos.length === 1 ? gravacao.eq("tipo", tipos[0]) : gravacao
  ).select("id");
  if (error) {
    console.error("Falha ao mudar a etapa:", error.code, error.message);
    return { ok: false, erro: ERRO_SALVAR };
  }
  if (data.length === 0) {
    return { ok: false, erro: "Este pedido já foi atualizado." };
  }
  return { ok: true };
}

export type ParaChamar = {
  loja: { nome: string; endereco: string };
  entregadores: Entregador[];
  /** Só o dono cadastra entregador. */
  podeCadastrar: boolean;
};

/** O que a janela "Chamar entregador" precisa, sempre da loja do login. */
export async function buscarParaChamar(): Promise<
  { ok: true; dados: ParaChamar } | { ok: false; erro: string }
> {
  const { id, nome, endereco, papel } = await exigirLoja();
  try {
    const entregadores = await buscarEntregadores(id);
    const podeCadastrar = papel === "dono";
    return {
      ok: true,
      dados: { loja: { nome, endereco }, entregadores, podeCadastrar },
    };
  } catch (falha) {
    console.error(falha);
    return { ok: false, erro: ERRO_ENTREGADORES };
  }
}
