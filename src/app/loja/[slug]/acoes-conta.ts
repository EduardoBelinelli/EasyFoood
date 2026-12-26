"use server";

import { refresh } from "next/cache";
import type { ItemCarrinho } from "@/lib/carrinho";
import {
  abrirSessao,
  buscarConta,
  buscarLoja,
  conferirCodigos,
  criarOuAbrirConta,
  fecharSessao,
  passarParaConta,
} from "@/lib/conta-cliente";
import { idValido } from "@/lib/cardapio";
import { buscarCardapio } from "@/lib/dados-cliente";
import { repetirPedido, type ItemDoPedido } from "@/lib/pedir-de-novo";
import { criarClienteSecreto } from "@/lib/supabase/secreta";
import { ERRO_TELEFONE, normalizarTelefone } from "@/lib/telefone";
import { ERRO_ENTRAR, ERRO_REPETIR } from "./mensagens-conta";

/** A resposta é a mesma para conta nova e para conta que já existia. */
export async function entrar(
  slug: string,
  digitado: string,
  codigosGuardados: string[],
): Promise<{ ok: true; passados: string[] } | { ok: false; erro: string }> {
  const telefone = normalizarTelefone(digitado);
  if (!telefone) return { ok: false, erro: ERRO_TELEFONE };
  try {
    const loja = await buscarLoja(slug);
    if (!loja) return { ok: false, erro: ERRO_ENTRAR };
    const id = await criarOuAbrirConta(loja.id, telefone);
    // Se falhar, a pessoa entra assim mesmo: os pedidos continuam no navegador.
    const passados = await passarParaConta(
      { id, lojaId: loja.id, telefone },
      conferirCodigos(codigosGuardados),
    ).catch((falha) => {
      console.error(falha);
      return [];
    });
    await abrirSessao(slug, id);
    refresh();
    return { ok: true, passados };
  } catch (falha) {
    console.error(falha);
    return { ok: false, erro: ERRO_ENTRAR };
  }
}

export async function sair(slug: string): Promise<void> {
  await fecharSessao(slug);
  refresh();
}

/** Só pedido da conta aberta. O que vai para o carrinho é conferido com o cardápio de hoje. */
export async function pedirDeNovo(
  slug: string,
  codigo: string,
): Promise<
  { ok: true; itens: ItemCarrinho[]; fora: string[] } | { ok: false; erro: string }
> {
  try {
    const conta = idValido(codigo) ? await buscarConta(slug) : null;
    if (!conta) return { ok: false, erro: ERRO_REPETIR };
    const [pedido, cardapio] = await Promise.all([
      criarClienteSecreto()
        .from("pedidos")
        .select("pedido_itens(produto_id, nome, quantidade, opcoes)")
        .eq("codigo", codigo)
        .eq("loja_id", conta.lojaId)
        .eq("cliente_id", conta.id)
        .order("nome", { referencedTable: "pedido_itens" })
        .order("id", { referencedTable: "pedido_itens" })
        .maybeSingle()
        .overrideTypes<{ pedido_itens: ItemDoPedido[] }, { merge: false }>(),
      buscarCardapio(slug),
    ]);
    if (pedido.error) throw new Error(pedido.error.message);
    if (!pedido.data || !cardapio) return { ok: false, erro: ERRO_REPETIR };
    return {
      ok: true,
      ...repetirPedido(
        pedido.data.pedido_itens,
        cardapio.categorias.flatMap(({ produtos }) => produtos),
      ),
    };
  } catch (falha) {
    console.error("Falha ao pedir de novo:", falha);
    return { ok: false, erro: ERRO_REPETIR };
  }
}
