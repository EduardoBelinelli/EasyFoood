"use server";

import { revalidatePath } from "next/cache";
import { exigirDono, type Papel } from "@/lib/acesso";
import { erroDaSenha } from "@/lib/funcionarios";
import { validarLogin, type DigitadoLogin, type ErrosLogin } from "@/lib/login-cliente";
import { criarClienteSecreto } from "@/lib/supabase/secreta";
import { telefoneParaSupabase } from "@/lib/telefone";
import type { Resultado } from "../cardapio/acoes";
import { ERRO_SALVAR } from "./mensagens";

// A chave secreta ignora o RLS. Por isso, toda ação daqui exige o dono primeiro, a loja
// vem do login, e o funcionário vem da linha dessa loja: nunca um id do navegador.

export type ResultadoFuncionario =
  | { ok: true }
  | { ok: false; erros: ErrosLogin; geral?: string };

type Supabase = ReturnType<typeof criarClienteSecreto>;

const FALHA: ResultadoFuncionario = { ok: false, erros: {}, geral: ERRO_SALVAR };
const PAPEL: Papel = "funcionario";
const TELEFONE_EM_USO: ResultadoFuncionario = {
  ok: false,
  erros: { telefone: "Este telefone já está em uso." },
};

/** O que o Supabase recusou no telefone ou na senha. */
function recusa(error: { code?: string; message: string }): ResultadoFuncionario {
  switch (error.code) {
    case "phone_exists":
      return TELEFONE_EM_USO;
    // O projeto pode exigir mais do que os 8 caracteres.
    case "weak_password":
      return { ok: false, erros: { senha: "Escolha uma senha mais forte." } };
  }
  console.error("Falha no login do funcionário:", error.code, error.message);
  return FALHA;
}

/** Id do login do funcionário da loja, ou null se não houver nenhum. */
async function buscarId(supabase: Supabase, lojaId: string) {
  const { data, error } = await supabase
    .from("funcionarios")
    .select("usuario_id")
    .eq("loja_id", lojaId)
    .maybeSingle<{ usuario_id: string }>();
  if (error) {
    console.error("Falha ao ler o funcionário:", error.code, error.message);
    return { ok: false as const };
  }
  return { ok: true as const, id: data?.usuario_id ?? null };
}

function limiteAtingido(): ResultadoFuncionario {
  revalidatePath("/painel/loja"); // outra tela cadastrou: mostra quem é
  return {
    ok: false,
    erros: {},
    geral: "Sua lanchonete já tem um funcionário.",
  };
}

export async function cadastrarFuncionario(
  digitado: DigitadoLogin,
): Promise<ResultadoFuncionario> {
  const loja = await exigirDono();
  const validacao = validarLogin(digitado);
  if (!validacao.ok) return validacao;
  const { usuario, telefone, senha } = validacao.dados;

  const supabase = criarClienteSecreto();
  const atual = await buscarId(supabase, loja.id);
  if (!atual.ok) return FALHA;
  if (atual.id) return limiteAtingido();

  const { data, error } = await supabase.auth.admin.createUser({
    phone: telefoneParaSupabase(telefone),
    password: senha,
    phone_confirm: true, // sem isso, o Supabase tentaria mandar um SMS
    app_metadata: { papel: PAPEL, usuario },
  });
  if (error) return recusa(error);

  const novo = data.user.id;
  const { error: erroLinha } = await supabase
    .from("funcionarios")
    .insert({ loja_id: loja.id, usuario_id: novo, nome: usuario, telefone });
  if (erroLinha) {
    console.error("Falha ao gravar:", erroLinha.code, erroLinha.message);
    // Só o login criado agora. Se a linha tiver sido gravada, some junto.
    const { error: erroApagar } = await supabase.auth.admin.deleteUser(novo);
    if (erroApagar) console.error("Sobrou um login:", novo, erroApagar.message);
    if (erroLinha.message.includes("funcionarios_telefone_key")) return TELEFONE_EM_USO;
    // 23505: outro cadastro chegou antes, e o banco só aceita um.
    return erroLinha.code === "23505" ? limiteAtingido() : FALHA;
  }
  revalidatePath("/painel/loja");
  return { ok: true };
}

export async function trocarSenha(senha: string): Promise<ResultadoFuncionario> {
  const loja = await exigirDono();
  const erro = erroDaSenha(senha);
  if (erro) return { ok: false, erros: { senha: erro } };

  const supabase = criarClienteSecreto();
  const atual = await buscarId(supabase, loja.id);
  if (!atual.ok || !atual.id) return FALHA;

  // O Supabase encerra as sessões abertas de quem teve a senha trocada.
  const { error } = await supabase.auth.admin.updateUserById(atual.id, {
    password: senha,
  });
  return error ? recusa(error) : { ok: true };
}

/** Apaga o login; a linha some junto, e as regras do banco param de liberar a loja. */
export async function excluirFuncionario(): Promise<Resultado> {
  const loja = await exigirDono();
  const falha: Resultado = {
    ok: false,
    erro: "Não consegui excluir. Tente de novo.",
  };

  const supabase = criarClienteSecreto();
  const atual = await buscarId(supabase, loja.id);
  if (!atual.ok) return falha;
  if (atual.id) {
    const { error } = await supabase.auth.admin.deleteUser(atual.id);
    if (error) {
      console.error("Falha ao excluir o funcionário:", error.code, error.message);
      return falha;
    }
  }
  revalidatePath("/painel/loja");
  return { ok: true };
}
