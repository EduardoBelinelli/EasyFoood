"use server";

import { refresh } from "next/cache";
import { idValido } from "@/lib/cardapio";
import { vencerCardapio } from "@/lib/cardapio-guardado";
import { conferirItem, MAXIMO_LINHAS, type ItemCarrinho } from "@/lib/carrinho";
import { buscarConta, usarEnderecoDepois } from "@/lib/conta-cliente";
import {
  ERRO_CUPOM,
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
  | {
      ok: false;
      erros?: ErrosPedido;
      geral?: string;
      /** Só se foi com cupom e o banco recusou: o cupom sai ou é conferido de novo. */
      cupom?: "sai" | "confere";
    };

export type RespostaCupom =
  | { ok: true; codigo: string; desconto: number }
  /** espera: o cupom fica no carrinho e vale quando os produtos chegarem ao valor. */
  | { ok: false; erro: string; espera?: boolean };

const FALTA_VALOR = ["cupom_abaixo_do_minimo", "cupom_acima_do_desconto"];

/**
 * O desconto deste cupom, para mostrar antes do envio. O subtotal é o da tela: o que vale
 * é a conta que criar_pedido faz de novo. Ao cliente vai só o desconto ou o motivo.
 */
export async function conferirCupom(
  slug: string,
  codigo: string,
  subtotal: number,
  telefone: string,
): Promise<RespostaCupom> {
  const falha = { ok: false, erro: ERRO_CUPOM } as const;
  if (
    typeof slug !== "string" ||
    typeof codigo !== "string" ||
    typeof telefone !== "string" ||
    !Number.isSafeInteger(subtotal) ||
    subtotal < 0
  ) {
    return falha;
  }

  let conta;
  try {
    conta = await buscarConta(slug);
  } catch (erro) {
    console.error(erro);
    return falha;
  }

  const { data, error } = await criarClienteSecreto().rpc("conferir_cupom", {
    p_slug: slug,
    p_codigo: codigo,
    p_subtotal: subtotal,
    p_cliente_id: conta?.id ?? null,
    p_telefone: telefone,
  });
  if (error) {
    console.error("Falha ao conferir o cupom:", error.code, error.message);
    return falha;
  }
  if (!data?.codigo) {
    const erro = traduzirRecusa(data ?? {});
    return { ok: false, erro, espera: FALTA_VALOR.includes(data?.erro) };
  }
  return { ok: true, codigo: data.codigo, desconto: data.desconto_centavos };
}

/**
 * Preço, taxa, desconto e total são calculados no banco, pela função criar_pedido. O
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
  cupom?: string,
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
    // O nome da conta não muda: o que veio do navegador só vale para quem não tem um.
    p_nome: conta?.nome ?? dados.nome,
    p_telefone: dados.telefone,
    p_cliente_id: conta?.id ?? null,
    p_tipo: dados.tipo,
    p_endereco: dados.endereco,
    p_observacao: dados.observacao,
    p_itens: conferidos.filter((item) => item !== null).map((item) => ({
      produto_id: item.produtoId,
      quantidade: item.quantidade,
      opcoes: item.opcoes,
    })),
    p_total_visto: totalVisto,
    p_cupom: typeof cupom === "string" ? cupom : undefined,
  });
  if (error) {
    console.error("Falha ao criar o pedido:", error.code, error.message);
    return { ok: false, geral: ERRO_ENVIAR };
  }
  if (!data?.codigo) {
    // A tela recebe os preços de agora junto com o aviso: o guardado vence antes.
    vencerCardapio(slug);
    refresh();
    const geral = traduzirRecusa(data ?? {});
    if (!cupom) return { ok: false, geral };
    const recusado =
      String(data?.erro).startsWith("cupom_") && !FALTA_VALOR.includes(data?.erro);
    return { ok: false, geral, cupom: recusado ? "sai" : "confere" };
  }
  if (conta && dados.endereco && usoDoEndereco) {
    usarEnderecoDepois(conta, dados.endereco, usoDoEndereco === "favoritar");
  }
  return { ok: true, codigo: data.codigo, naConta: data.na_conta };
}
