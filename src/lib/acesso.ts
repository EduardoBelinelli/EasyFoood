import "server-only";
import { isAuthRetryableFetchError, type User } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { Cor } from "./aparencia";
import { criarClienteServidor } from "./supabase/servidor";

export type Loja = {
  id: string;
  nome: string;
  slug: string;
  telefone: string;
  endereco: string;
  aberta: boolean;
  aceita_entrega: boolean;
  pedido_minimo_centavos: number;
  logo_caminho: string | null;
  banner_caminho: string | null;
  cor: Cor;
};

type Situacao =
  | { tipo: "logado"; usuario: User }
  | { tipo: "sem-login" }
  | { tipo: "indisponivel" };

/**
 * Pergunta ao Supabase quem é o usuário (getUser valida lá, não só lê o cookie).
 * O cache vale apenas durante uma requisição.
 */
export const conferirUsuario = cache(async (): Promise<Situacao> => {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.auth.getUser();
  if (data.user) return { tipo: "logado", usuario: data.user };
  if (
    error &&
    (isAuthRetryableFetchError(error) ||
      error.status === 429 ||
      (error.status ?? 0) >= 500)
  ) {
    return { tipo: "indisponivel" };
  }
  return { tipo: "sem-login" };
});

/** Sem login, vai para /entrar. Use em toda página e toda ação do painel. */
export async function exigirUsuario(): Promise<User> {
  const situacao = await conferirUsuario();
  if (situacao.tipo === "sem-login") redirect("/entrar");
  // Supabase fora do ar não é falta de login: mostra a tela de erro.
  if (situacao.tipo === "indisponivel") {
    throw new Error("Não consegui falar com o Supabase.");
  }
  return situacao.usuario;
}

/** Loja do restaurante logado, ou null no primeiro acesso. */
export const buscarLoja = cache(async (): Promise<Loja | null> => {
  const usuario = await exigirUsuario();
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("lojas")
    .select(
      "id, nome, slug, telefone, endereco, aberta, aceita_entrega, pedido_minimo_centavos, logo_caminho, banner_caminho, cor",
    )
    .eq("dono_id", usuario.id)
    .maybeSingle<Loja>();
  if (error) throw new Error(`Falha ao ler a loja: ${error.message}`);
  return data;
});

/** Exige login e loja criada. Sem loja, vai para /painel/loja. */
export async function exigirLoja(): Promise<Loja> {
  const loja = await buscarLoja();
  if (!loja) redirect("/painel/loja");
  return loja;
}
