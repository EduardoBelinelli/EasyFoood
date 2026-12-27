"use server";

import { refresh } from "next/cache";
import { idValido } from "@/lib/cardapio";
import { vencerCardapio } from "@/lib/cardapio-guardado";
import { conferirItem, MAXIMO_LINHAS, type ItemCarrinho } from "@/lib/carrinho";
import { buscarConta, usarEnderecoDepois } from "@/lib/conta-cliente";
import {
  ERRO_ENVIAR,
  traduzirRecusa,
  validarPedido,
  type DigitadoPedido,
  type ErrosPedido,
  type UsoDoEndereco,
} from "@/lib/pedido";
import { criarClienteSecreto } from "@/lib/supabase/secreta";

type ResultadoPedido =
  /** naConta: o pedido ficou ligado à conta de quem entrou. */
  | { ok: true; codigo: string; naConta: boolean }
  | { ok: false; erros?: ErrosPedido; geral?: string };

/**
 * Preço, taxa e total são calculados no banco, pela função criar_pedido. O
 * totalVisto só serve para ela avisar se o cliente estava vendo outro valor. A conta
 * é a da sessão aberta nesta loja, e a função confere de novo se é da loja.
 */
export async function enviarPedido(
  slug: string,
  chaveEnvio: string,
  digitado: DigitadoPedido,
  itens: ItemCarrinho[],
  totalVisto: number,
  usoDoEndereco?: UsoDoEndereco,
): Promise<ResultadoPedido> {
  const validacao = validarPedido(digitado);
  if (!validacao.ok) return validacao;
  const { dados } = validacao;

  const conferidos = Array.isArray(itens) ? itens.map(conferirItem) : [];
  if (
    typeof slug !== "string" ||
    !idValido(chaveEnvio) ||
    !Number.isSafeInteger(totalVisto) ||
    conferidos.length < 1 ||
    conferidos.length > MAXIMO_LINHAS ||
    conferidos.includes(null)
  ) {
    return { ok: false, geral: ERRO_ENVIAR };
  }

  let conta;
  try {
    conta = await buscarConta(slug);
  } catch (falha) {
    // Melhor tentar de novo do que perder o pedido da conta.
    console.error(falha);
    return { ok: false, geral: ERRO_ENVIAR };
  }

  const { data, error } = await criarClienteSecreto().rpc("criar_pedido", {
    p_slug: slug,
    p_chave_envio: chaveEnvio,
    p_nome: dados.nome,
    p_telefone: dados.telefone,
    p_cliente_id: conta?.id ?? null,
    p_tipo: dados.tipo,
    p_endereco: dados.endereco,
    p_observacao: dados.observacao,
    p_itens: conferidos.filter((item) => item !== null).map((item) => ({
      produto_id: item.produtoId,
      quantidade: item.quantidade,
      observacao: item.observacao,
      opcoes: item.opcoes,
    })),
    p_total_visto: totalVisto,
  });
  if (error) {
    console.error("Falha ao criar o pedido:", error.code, error.message);
    return { ok: false, geral: ERRO_ENVIAR };
  }
  if (!data?.codigo) {
    // A tela recebe os preços de agora junto com o aviso: o guardado vence antes.
    vencerCardapio(slug);
    refresh();
    return { ok: false, geral: traduzirRecusa(data ?? {}) };
  }
  if (conta && dados.endereco && usoDoEndereco) {
    usarEnderecoDepois(conta, dados.endereco, usoDoEndereco === "favoritar");
  }
  return { ok: true, codigo: data.codigo, naConta: data.na_conta };
}
