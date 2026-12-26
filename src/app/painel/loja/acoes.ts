"use server";

import { revalidatePath } from "next/cache";
import { buscarLoja, exigirLoja, exigirUsuario } from "@/lib/acesso";
import {
  validarBairro,
  type DigitadoBairro,
  type ErrosBairro,
} from "@/lib/bairros";
import { idValido } from "@/lib/cardapio";
import {
  validarDadosLoja,
  type DigitadoLoja,
  type ErrosLoja,
} from "@/lib/dados-loja";
import { criarClienteServidor } from "@/lib/supabase/servidor";
import type { Resultado } from "../cardapio/acoes";
import { ERRO_SALVAR } from "./mensagens";

export type ResultadoSalvar =
  | { ok: true }
  | { ok: false; erros: ErrosLoja; geral?: string };
export type ResultadoBairro =
  | { ok: true }
  | { ok: false; erros: ErrosBairro; geral?: string };

const FALHA: Resultado = { ok: false, erro: ERRO_SALVAR };
const FALHA_BAIRRO: ResultadoBairro = { ok: false, erros: {}, geral: ERRO_SALVAR };

/** Cria a loja no primeiro acesso; depois, edita. */
export async function salvarLoja(
  digitado: DigitadoLoja,
): Promise<ResultadoSalvar> {
  const usuario = await exigirUsuario();
  const validacao = validarDadosLoja(digitado);
  if (!validacao.ok) return validacao;

  const loja = await buscarLoja();
  const supabase = await criarClienteServidor();
  const tabela = supabase.from("lojas");
  // O single() acusa erro se nenhuma linha foi gravada.
  const { error } = await (loja
    ? tabela.update(validacao.dados).eq("id", loja.id)
    : tabela.insert({ ...validacao.dados, dono_id: usuario.id })
  )
    .select("id")
    .single();

  if (error) {
    // 23505: valor repetido em coluna única.
    if (error.code === "23505" && error.message.includes("lojas_slug_key")) {
      return {
        ok: false,
        erros: { slug: "Esse endereço já está em uso. Escolha outro." },
      };
    }
    console.error("Falha ao salvar a loja:", error.code, error.message);
    return { ok: false, erros: {}, geral: ERRO_SALVAR };
  }

  revalidatePath("/painel", "layout");
  return { ok: true };
}

/** Sem id, cadastra; com id, edita. */
export async function salvarBairro(
  id: string | null,
  digitado: DigitadoBairro,
): Promise<ResultadoBairro> {
  const loja = await exigirLoja();
  if (id !== null && !idValido(id)) return FALHA_BAIRRO;
  const validacao = validarBairro(digitado);
  if (!validacao.ok) return validacao;
  const { dados } = validacao;

  const supabase = await criarClienteServidor();
  const tabela = supabase.from("bairros_entrega");
  // O single() acusa erro se nenhuma linha foi gravada.
  const { error } = await (id
    ? tabela.update(dados).eq("id", id).eq("loja_id", loja.id)
    : tabela.insert({ ...dados, loja_id: loja.id })
  )
    .select("id")
    .single();
  if (error) {
    // 23505: o banco não deixa repetir o nome na mesma loja.
    if (error.code === "23505") {
      return { ok: false, erros: { nome: "Você já cadastrou esse bairro." } };
    }
    console.error("Falha ao salvar o bairro:", error.code, error.message);
    return FALHA_BAIRRO;
  }
  revalidatePath("/painel/loja");
  return { ok: true };
}

export async function mudarBairroAtivo(
  id: string,
  ativo: boolean,
): Promise<Resultado> {
  const loja = await exigirLoja();
  if (!idValido(id) || typeof ativo !== "boolean") return FALHA;

  const supabase = await criarClienteServidor();
  const { error } = await supabase
    .from("bairros_entrega")
    .update({ ativo })
    .eq("id", id)
    .eq("loja_id", loja.id)
    .select("id")
    .single();
  if (error) {
    console.error("Falha ao mudar o bairro:", error.code, error.message);
    return FALHA;
  }
  revalidatePath("/painel/loja");
  return { ok: true };
}

export async function excluirBairro(id: string): Promise<Resultado> {
  const loja = await exigirLoja();
  if (!idValido(id)) return FALHA;

  const supabase = await criarClienteServidor();
  const { error } = await supabase
    .from("bairros_entrega")
    .delete()
    .eq("id", id)
    .eq("loja_id", loja.id);
  if (error) {
    console.error("Falha ao excluir o bairro:", error.code, error.message);
    return FALHA;
  }
  revalidatePath("/painel/loja");
  return { ok: true };
}
