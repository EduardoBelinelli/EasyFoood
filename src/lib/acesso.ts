import "server-only";
import { isAuthRetryableFetchError, type AuthError, type User } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import type { Cor } from "./aparencia";
import type { ColunasDoEndereco } from "./dados-loja";
import { CABECALHO_DA_LOJA, COOKIE_DA_LOJA } from "./loja-do-master";
import { criarClienteServidor } from "./supabase/servidor";

export type Papel = "dono" | "funcionario" | "master";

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
type Usuario = Pick<User, "id"> &
  Partial<Pick<User, "app_metadata" | "phone">> & {
    /** Uma por aparelho em que a pessoa entrou. */
    sessao?: string;
  };

type Situacao =
  | { tipo: "logado"; usuario: Usuario }
  | { tipo: "sem-login" }
  | { tipo: "indisponivel" };

/** Supabase fora do ar não é falta de login. */
const foraDoAr = (error: AuthError) =>
  isAuthRetryableFetchError(error) || error.status === 429 || (error.status ?? 0) >= 500;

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
    const { sub, app_metadata, phone, session_id: sessao } = data.claims;
    return { tipo: "logado", usuario: { id: sub, app_metadata, phone, sessao } };
  }
  return { tipo: error && foraDoAr(error) ? "indisponivel" : "sem-login" };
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

/** O master nunca é tratado como dono sem loja. */
export function ehMaster(usuario: Partial<Pick<User, "app_metadata">>): boolean {
  return usuario.app_metadata?.papel === ("master" satisfies Papel);
}

/** Pergunta ao próprio Supabase quem está logado. Null se o login não existe mais. */
export const confirmarLogin = cache(async (): Promise<User | null> => {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.auth.getUser();
  if (error && foraDoAr(error)) throw new Error("Não consegui falar com o Supabase.");
  return data.user;
});

/**
 * Use em toda página e toda ação de /master, que têm a chave secreta e por isso não contam
 * com as regras do banco. Confere no Supabase, e não só na sessão do navegador: um master
 * apagado é barrado na hora. Dono e funcionário recebem 404.
 */
export async function exigirMaster(): Promise<{ id: string; sessao: string }> {
  const { id, sessao } = await exigirUsuario();
  const login = await confirmarLogin();
  if (!login) redirect("/entrar");
  if (!ehMaster(login) || login.id !== id || !sessao) notFound();
  return { id, sessao };
}

/**
 * O pedido saiu de uma tela da loja que está aberta agora? Uma aba que ficou na loja
 * anterior não grava nem lê nada. Toda ação precisa dizer de qual loja é a tela dela.
 */
async function telaEmDia(lojaId: string): Promise<boolean> {
  const [guardados, cabecalhos] = await Promise.all([cookies(), headers()]);
  if (guardados.get(COOKIE_DA_LOJA)?.value !== lojaId) return false;
  const daTela = cabecalhos.get(CABECALHO_DA_LOJA);
  return daTela ? daTela === lojaId : !cabecalhos.has("next-action");
}

/**
 * Loja de quem está logado: a do dono, a do funcionário ou a que o master abriu. Null se
 * não houver; o master sem loja aberta vai para /master.
 */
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
  if (ehMaster(usuario)) {
    // Sem filtro: a regra do banco só mostra ao master a loja aberta nesta sessão.
    const { data, error } = await supabase
      .from("lojas")
      .select(COLUNAS)
      .maybeSingle<Omit<Loja, "papel">>();
    if (error) throw new Error(`Falha ao ler a loja: ${error.message}`);
    if (!data || !(await telaEmDia(data.id))) redirect("/master");
    return { ...data, papel: "master" };
  }
  const { data, error } = await supabase
    .from("lojas")
    .select(COLUNAS)
    .eq("dono_id", usuario.id)
    .maybeSingle<Omit<Loja, "papel">>();
  if (error) throw new Error(`Falha ao ler a loja: ${error.message}`);
  return data && { ...data, papel: "dono" };
});

/** Exige login e loja. Sem loja, vai para /painel/loja. */
export async function exigirLoja(): Promise<Loja> {
  const loja = await buscarLoja();
  if (!loja) redirect("/painel/loja");
  return loja;
}

/**
 * Para o que sai junto com a leitura da loja, sem esperar por ela: o id da loja, só se for
 * o master. Ele pode trocar de loja no meio, e as duas leituras têm que ser da mesma.
 */
export async function lojaDoMaster(): Promise<string | undefined> {
  return ehMaster(await exigirUsuario()) ? (await exigirLoja()).id : undefined;
}

/** Loja do dono, ou null se ainda não foi criada. Funcionário vai para /painel. */
export async function buscarLojaDoDono(): Promise<Loja | null> {
  if (ehFuncionario(await exigirUsuario())) redirect("/painel");
  return buscarLoja();
}

/** Como exigirLoja, mas só para o dono e o master. Funcionário vai para /painel. */
export async function exigirDono(): Promise<Loja> {
  await buscarLojaDoDono();
  return exigirLoja();
}

/** Login de funcionário que não tem mais loja. Ele nunca pode criar uma. */
export async function acessoEncerrado(): Promise<boolean> {
  return ehFuncionario(await exigirUsuario()) && !(await buscarLoja());
}
