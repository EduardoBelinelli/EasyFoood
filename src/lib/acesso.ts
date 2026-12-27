import "server-only";
import { isAuthRetryableFetchError, type User } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { Cor } from "./aparencia";
import type { ColunasDoEndereco } from "./dados-loja";
import { criarClienteServidor } from "./supabase/servidor";

export type Papel = "dono" | "funcionario";

export type Loja = ColunasDoEndereco & {
  id: string;
  nome: string;
  slug: string;
  telefone: string;
  aberta: boolean;
  aceita_entrega: boolean;
  pedido_minimo_centavos: number;
  logo_caminho: string | null;
  banner_caminho: string | null;
  cor: Cor;
  /** O que quem está logado é nesta loja. */
  papel: Papel;
};

const COLUNAS =
  "id, nome, slug, telefone, endereco, cep, endereco_rua, endereco_numero, endereco_bairro, endereco_cidade, endereco_estado, aberta, aceita_entrega, pedido_minimo_centavos, logo_caminho, banner_caminho, cor";

/** O que o sistema usa do login. */
type Usuario = Pick<User, "id"> & Partial<Pick<User, "app_metadata" | "phone">>;

type Situacao =
  | { tipo: "logado"; usuario: Usuario }
  | { tipo: "sem-login" }
  | { tipo: "indisponivel" };

/**
 * Confere aqui mesmo a assinatura e a validade do login, sem ida ao Supabase: ele só é
 * chamado para buscar a chave pública, que a biblioteca guarda por 10 minutos, ou para
 * renovar um login vencido. Quem foi excluído ainda passa por aqui até o login vencer,
 * mas não acha mais a loja, e as regras do banco barram o resto.
 * O cache vale apenas durante uma requisição.
 */
export const conferirUsuario = cache(async (): Promise<Situacao> => {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.auth.getClaims();
  if (data?.claims.sub) {
    const { sub, app_metadata, phone } = data.claims;
    return { tipo: "logado", usuario: { id: sub, app_metadata, phone } };
  }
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
export async function exigirUsuario(): Promise<Usuario> {
  const situacao = await conferirUsuario();
  if (situacao.tipo === "sem-login") redirect("/entrar");
  // Supabase fora do ar não é falta de login: mostra a tela de erro.
  if (situacao.tipo === "indisponivel") {
    throw new Error("Não consegui falar com o Supabase.");
  }
  return situacao.usuario;
}

/** O papel fica no login, e só a chave secreta o grava. */
function ehFuncionario(usuario: Usuario): boolean {
  return usuario.app_metadata?.papel === ("funcionario" satisfies Papel);
}

/** Loja de quem está logado: a do dono ou a do funcionário. Null se não houver. */
export const buscarLoja = cache(async (): Promise<Loja | null> => {
  const usuario = await exigirUsuario();
  const supabase = await criarClienteServidor();
  if (ehFuncionario(usuario)) {
    const { data, error } = await supabase
      .from("funcionarios")
      .select(`loja:lojas(${COLUNAS})`)
      .eq("usuario_id", usuario.id)
      .maybeSingle<{ loja: Omit<Loja, "papel"> | null }>();
    if (error) throw new Error(`Falha ao ler a loja: ${error.message}`);
    return data?.loja ? { ...data.loja, papel: "funcionario" } : null;
  }
  const { data, error } = await supabase
    .from("lojas")
    .select(COLUNAS)
    .eq("dono_id", usuario.id)
    .maybeSingle<Omit<Loja, "papel">>();
  if (error) throw new Error(`Falha ao ler a loja: ${error.message}`);
  return data && { ...data, papel: "dono" };
});

/** Exige login e loja, do dono ou do funcionário. Sem loja, vai para /painel/loja. */
export async function exigirLoja(): Promise<Loja> {
  const loja = await buscarLoja();
  if (!loja) redirect("/painel/loja");
  return loja;
}

/** Loja do dono, ou null no primeiro acesso. Funcionário vai para /painel. */
export async function buscarLojaDoDono(): Promise<Loja | null> {
  if (ehFuncionario(await exigirUsuario())) redirect("/painel");
  return buscarLoja();
}

/** Como exigirLoja, mas só para o dono. Funcionário vai para /painel. */
export async function exigirDono(): Promise<Loja> {
  await buscarLojaDoDono();
  return exigirLoja();
}

/** Login de funcionário que não tem mais loja. Ele nunca pode criar uma. */
export async function acessoEncerrado(): Promise<boolean> {
  return ehFuncionario(await exigirUsuario()) && !(await buscarLoja());
}
