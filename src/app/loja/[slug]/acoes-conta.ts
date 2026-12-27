"use server";

import { refresh } from "next/cache";
import { ERRO_SALVAR } from "@/app/painel/loja/mensagens";
import type { ItemCarrinho } from "@/lib/carrinho";
import {
  abrirSessao,
  buscarConta,
  buscarLoja,
  conferirCodigos,
  criarConta,
  entrarNaConta,
  fecharSessao,
  passarParaConta,
  type Conta,
  type ContaAberta,
} from "@/lib/conta-cliente";
import { idValido } from "@/lib/cardapio";
import { buscarCardapio } from "@/lib/dados-cliente";
import { validarLogin, type DigitadoLogin, type ErrosLogin } from "@/lib/login-cliente";
import { erroDoNome } from "@/lib/pedido";
import { repetirPedido, type ItemDoPedido } from "@/lib/pedir-de-novo";
import { criarClienteSecreto } from "@/lib/supabase/secreta";
import {
  ERRO_BLOQUEIO,
  ERRO_ENTRAR,
  ERRO_LOGIN,
  ERRO_REPETIR,
  ERRO_TEM_CONTA,
} from "./mensagens-conta";

type RespostaLogin =
  | { ok: true; passados: string[] }
  | { ok: false; erros?: ErrosLogin; geral?: string };

/** Nunca cria conta, e o erro não diz qual dos três dados está errado. */
export async function entrar(
  slug: string,
  digitado: DigitadoLogin,
  codigosGuardados: string[],
): Promise<RespostaLogin> {
  return abrirConta(slug, digitado, codigosGuardados, async (lojaId, dados) => {
    const aberta = await entrarNaConta(lojaId, dados);
    return aberta === "bloqueada" ? ERRO_BLOQUEIO : (aberta ?? ERRO_LOGIN);
  });
}

/** Cria a conta, ou completa a antiga que ainda não tem senha, e já entra nela. */
export async function criar(
  slug: string,
  digitado: DigitadoLogin,
  codigosGuardados: string[],
): Promise<RespostaLogin> {
  return abrirConta(
    slug,
    digitado,
    codigosGuardados,
    async (lojaId, dados) => (await criarConta(lojaId, dados)) ?? ERRO_TEM_CONTA,
  );
}

async function abrirConta(
  slug: string,
  digitado: DigitadoLogin,
  codigosGuardados: string[],
  /** Devolve a conta ou o aviso para a pessoa. */
  achar: (lojaId: string, dados: DigitadoLogin) => Promise<ContaAberta | string>,
): Promise<RespostaLogin> {
  const validacao = validarLogin(digitado);
  if (!validacao.ok) return validacao;
  try {
    const loja = await buscarLoja(slug);
    if (!loja) return { ok: false, geral: ERRO_ENTRAR };
    const achada = await achar(loja.id, validacao.dados);
    if (typeof achada === "string") return { ok: false, geral: achada };
    // Se falhar, a pessoa entra assim mesmo: os pedidos continuam no navegador.
    const passados = await passarParaConta(
      achada.conta,
      conferirCodigos(codigosGuardados),
    ).catch((falha) => {
      console.error(falha);
      return [];
    });
    await abrirSessao(slug, achada.sessao);
    refresh();
    return { ok: true, passados };
  } catch (falha) {
    console.error(falha);
    return { ok: false, geral: ERRO_ENTRAR };
  }
}

export async function sair(slug: string): Promise<void> {
  await fecharSessao(slug);
  refresh();
}

type Resultado = { ok: true } | { ok: false; erro: string };

/**
 * Só a primeira vez grava: com a conta já com nome, o comando não acha a linha, mesmo com
 * duas abas ao mesmo tempo. A página é refeita e mostra o nome que valeu.
 */
export async function salvarNome(slug: string, digitado: string): Promise<Resultado> {
  const nome = typeof digitado === "string" ? digitado.trim() : "";
  const erro = erroDoNome(nome);
  if (erro) return { ok: false, erro };
  return mudarConta(slug, ({ id, lojaId }) =>
    criarClienteSecreto()
      .from("clientes")
      .update({ nome })
      .eq("id", id)
      .eq("loja_id", lojaId)
      .is("nome", null),
  );
}

/** O id vem do navegador: só apaga se o endereço for da conta aberta. */
export async function removerEndereco(
  slug: string,
  enderecoId: string,
): Promise<Resultado> {
  if (!idValido(enderecoId)) return { ok: false, erro: ERRO_SALVAR };
  return mudarConta(slug, ({ id, lojaId }) =>
    criarClienteSecreto()
      .from("enderecos_favoritos")
      .delete()
      .eq("id", enderecoId)
      .eq("cliente_id", id)
      .eq("loja_id", lojaId),
  );
}

async function mudarConta(
  slug: string,
  gravar: (conta: Conta) => PromiseLike<{ error: { message: string } | null }>,
): Promise<Resultado> {
  try {
    const conta = await buscarConta(slug);
    if (!conta) return { ok: false, erro: ERRO_SALVAR };
    const { error } = await gravar(conta);
    if (error) throw new Error(error.message);
    refresh();
    return { ok: true };
  } catch (falha) {
    console.error("Falha ao mudar a conta:", falha);
    return { ok: false, erro: ERRO_SALVAR };
  }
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
