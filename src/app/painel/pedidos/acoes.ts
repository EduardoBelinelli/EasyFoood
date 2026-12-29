"use server";

import { exigirLoja, exigirUsuario, lojaDoMaster } from "@/lib/acesso";
import { idValido } from "@/lib/cardapio";
import { buscarEntregadores } from "@/lib/dados-entregadores";
import type { Entregador } from "@/lib/entregadores";
import { tiposDoPasso, type Etapa } from "@/lib/etapas";
import { criarClienteServidor } from "@/lib/supabase/servidor";
import { ERRO_SALVAR } from "../loja/mensagens";
import { ERRO_ENTREGADOR_EXCLUIDO, ERRO_ENTREGADORES } from "./mensagens";

/**
 * "de" é a etapa que estava na tela: se já não for a do banco, nada é gravado, e a
 * resposta traz a etapa de agora. Se for a pedida, conta como gravado. O mesmo vale para o
 * tipo, quando o passo é só da entrega ou só da retirada. Não lê a loja antes: quem
 * impede mexer em pedido de outra é a regra do banco (minhas_lojas).
 */
export async function mudarEtapa(
  id: string,
  de: Etapa,
  para: Etapa,
): Promise<{ ok: true } | { ok: false; erro: string } | { ok: false; etapa: Etapa }> {
  await exigirUsuario();
  const tipos = tiposDoPasso(de, para);
  if (!idValido(id) || tipos.length === 0) {
    return { ok: false, erro: ERRO_SALVAR };
  }

  const supabase = await criarClienteServidor();
  const gravacao = supabase
    .from("pedidos")
    .update({ status: para })
    .eq("id", id)
    .eq("status", de)
    .eq("pagamento_status", "pago");
  const { data, error } = await (
    tipos.length === 1 ? gravacao.eq("tipo", tipos[0]) : gravacao
  ).select("id");
  if (error) {
    console.error("Falha ao mudar a etapa:", error.code, error.message);
    return { ok: false, erro: ERRO_SALVAR };
  }
  if (data.length > 0) return { ok: true };

  const atual = await supabase
    .from("pedidos")
    .select("status")
    .eq("id", id)
    .maybeSingle<{ status: Etapa }>();
  if (atual.error) {
    console.error("Falha ao ler a etapa:", atual.error.code, atual.error.message);
  }
  const etapa = atual.data?.status;
  if (etapa === para) return { ok: true };
  // Não achou o pedido, ou ele continua onde estava: não gravou por outro motivo.
  if (!etapa || etapa === de) return { ok: false, erro: ERRO_SALVAR };
  return { ok: false, etapa };
}

/**
 * O navegador manda só o id: o nome gravado vem do banco. Null tira o entregador. Não
 * muda a etapa do pedido. A loja não entra nos filtros: quem limita as duas idas à loja
 * do login é a regra do banco (minhas_lojas), e a ligação do 015 recusa entregador de
 * outra loja.
 */
export async function escolherEntregador(
  pedidoId: string,
  entregadorId: string | null,
): Promise<{ ok: true } | { ok: false; erro: string }> {
  await exigirUsuario();
  if (!idValido(pedidoId) || (entregadorId !== null && !idValido(entregadorId))) {
    return { ok: false, erro: ERRO_SALVAR };
  }

  const supabase = await criarClienteServidor();
  let escolhido: { id: string; nome: string } | null = null;
  if (entregadorId !== null) {
    const { data, error } = await supabase
      .from("entregadores")
      .select("id, nome")
      .eq("id", entregadorId)
      .maybeSingle<{ id: string; nome: string }>();
    if (error) {
      console.error("Falha ao ler o entregador:", error.code, error.message);
      return { ok: false, erro: ERRO_SALVAR };
    }
    if (!data) return { ok: false, erro: ERRO_ENTREGADOR_EXCLUIDO };
    escolhido = data;
  }

  const { data, error } = await supabase
    .from("pedidos")
    .update({
      entregador_id: escolhido?.id ?? null,
      entregador_nome: escolhido?.nome ?? null,
    })
    .eq("id", pedidoId)
    .eq("tipo", "entrega")
    .eq("pagamento_status", "pago")
    .in("status", ["pronto", "saiu_para_entrega"] satisfies Etapa[])
    .select("id");
  if (error) {
    // 23503: o entregador foi excluído depois da leitura acima.
    if (error.code === "23503") return { ok: false, erro: ERRO_ENTREGADOR_EXCLUIDO };
    console.error("Falha ao gravar o entregador:", error.code, error.message);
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
  /** O funcionário não cadastra entregador. */
  podeCadastrar: boolean;
};

/** O que a janela do entregador precisa, sempre da loja do login. */
export async function buscarParaChamar(): Promise<
  { ok: true; dados: ParaChamar } | { ok: false; erro: string }
> {
  await exigirUsuario();
  const lojaId = await lojaDoMaster();
  const [{ nome, endereco, papel }, entregadores] = await Promise.all([
    exigirLoja(),
    buscarEntregadores(lojaId).catch((falha) => {
      console.error(falha);
      return null;
    }),
  ]);
  if (!entregadores) return { ok: false, erro: ERRO_ENTREGADORES };
  const podeCadastrar = papel !== "funcionario";
  return {
    ok: true,
    dados: { loja: { nome, endereco }, entregadores, podeCadastrar },
  };
}
