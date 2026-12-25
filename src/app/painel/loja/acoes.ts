"use server";

import { revalidatePath } from "next/cache";
import { buscarLoja, exigirUsuario } from "@/lib/acesso";
import {
  validarDadosLoja,
  type DigitadoLoja,
  type ErrosLoja,
} from "@/lib/dados-loja";
import { criarClienteServidor } from "@/lib/supabase/servidor";
import { ERRO_SALVAR } from "./mensagens";

export type ResultadoSalvar =
  | { ok: true }
  | { ok: false; erros: ErrosLoja; geral?: string };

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
