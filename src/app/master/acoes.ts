"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { sair } from "@/app/painel/acoes";
import type { Resultado } from "@/app/painel/cardapio/acoes";
import { ERRO_SALVAR } from "@/app/painel/loja/mensagens";
import { exigirMaster } from "@/lib/acesso";
import { idValido } from "@/lib/cardapio";
import { vencerCardapio } from "@/lib/cardapio-guardado";
import {
  validarConta,
  validarLojaNova,
  type DigitadoConta,
  type DigitadoLojaNova,
  type ErrosConta,
} from "@/lib/contas";
import { erroDoSlug } from "@/lib/dados-loja";
import { erroDaSenha } from "@/lib/funcionarios";
import { COOKIE_DA_LOJA } from "@/lib/loja-do-master";
import { criarClienteSecreto } from "@/lib/supabase/secreta";
import { telefoneParaSupabase } from "@/lib/telefone";
import { ERRO_ABRIR, ERRO_CONFERIR_LISTA } from "./mensagens";

// A chave secreta ignora o RLS. Por isso, toda ação daqui começa por exigirMaster. A loja
// chega pelo id, e o login do dono vem da linha dela: nunca do navegador.

type ResultadoConta = { ok: true } | { ok: false; erros: ErrosConta; geral?: string };
type Supabase = ReturnType<typeof criarClienteSecreto>;
/** Do login, só o código vai para o log: a mensagem poderia trazer o telefone. */
type ErroDoLogin = { code?: string; status?: number };

const FALHA: ResultadoConta = { ok: false, erros: {}, geral: ERRO_SALVAR };
const SLUG_EM_USO: ResultadoConta = {
  ok: false,
  erros: { slug: "Esse endereço já está em uso. Escolha outro." },
};

function recusa(error: ErroDoLogin): ResultadoConta {
  if (error.code === "phone_exists") {
    return { ok: false, erros: { telefone: "Este telefone já está em uso." } };
  }
  // O projeto pode exigir mais do que os 8 caracteres.
  if (error.code === "weak_password") {
    return { ok: false, erros: { senha: "Escolha uma senha mais forte." } };
  }
  console.error("Falha no login do dono:", error.code || error.status);
  return FALHA;
}

/** Fechada, sem entrega, na cor padrão, sem produtos e sem telefone: o padrão do banco. */
async function gravarLoja(
  supabase: Supabase,
  donoId: string,
  { nome, slug }: DigitadoLojaNova,
): Promise<ResultadoConta> {
  const { error } = await supabase.from("lojas").insert({ nome, slug, dono_id: donoId });
  if (error) {
    // 23505: valor repetido em coluna única.
    if (error.code === "23505" && error.message.includes("lojas_slug_key")) return SLUG_EM_USO;
    if (error.code === "23505" && error.message.includes("lojas_dono_id_key")) {
      return { ok: false, erros: {}, geral: "Este login já tem uma loja." };
    }
    console.error("Falha ao criar a loja:", error.code, error.message);
    return FALHA;
  }
  vencerCardapio(slug);
  return { ok: true };
}

/** Null se a loja não existe ou se a leitura falhou. */
async function lerLoja(supabase: Supabase, id: unknown) {
  if (!idValido(id)) return null;
  const { data, error } = await supabase
    .from("lojas")
    .select("dono_id, slug")
    .eq("id", id)
    .maybeSingle<{ dono_id: string; slug: string }>();
  if (error) console.error("Falha ao ler a loja:", error.code, error.message);
  return data;
}

/** Se o login existe e é de dono. O do master e o do funcionário não são mexidos aqui. */
async function ehLoginDeDono(supabase: Supabase, id: string): Promise<boolean> {
  const { data, error } = await supabase.auth.admin.getUserById(id);
  if (error) console.error("Falha ao ler o login:", error.code || error.status);
  return Boolean(data.user && !data.user.app_metadata.papel);
}

/** O login do dono e a loja: ou fica tudo criado, ou nada. */
export async function criarConta(digitado: DigitadoConta): Promise<ResultadoConta> {
  await exigirMaster();
  const validacao = validarConta(digitado);
  if (!validacao.ok) return validacao;
  const { usuario, telefone, senha, ...loja } = validacao.dados;
  revalidatePath("/master"); // também se falhar no meio: a lista mostra o que ficou

  const supabase = criarClienteSecreto();
  const { data, error } = await supabase.auth.admin.createUser({
    phone: telefoneParaSupabase(telefone),
    password: senha,
    phone_confirm: true, // sem isso, o Supabase tentaria mandar um SMS
    app_metadata: { usuario },
  });
  if (error) return recusa(error);

  const novo = data.user.id;
  const gravada = await gravarLoja(supabase, novo, loja);
  if (gravada.ok) return gravada;
  // Só o login criado agora. Se a loja tiver sido gravada, o banco não deixa.
  const { error: erroApagar } = await supabase.auth.admin.deleteUser(novo);
  if (!erroApagar) return gravada;
  console.error("Sobrou um login:", novo, erroApagar.code || erroApagar.status);
  return { ok: false, erros: {}, geral: ERRO_CONFERIR_LISTA };
}

/** Para um login de dono que ficou sem loja. É o único id de login que vem da tela. */
export async function criarLoja(
  usuarioId: string,
  digitado: DigitadoLojaNova,
): Promise<ResultadoConta> {
  await exigirMaster();
  const validacao = validarLojaNova(digitado);
  if (!validacao.ok) return validacao;
  revalidatePath("/master");

  const supabase = criarClienteSecreto();
  if (!idValido(usuarioId) || !(await ehLoginDeDono(supabase, usuarioId))) return FALHA;
  // Se ele já tiver uma loja, o banco recusa a segunda.
  return gravarLoja(supabase, usuarioId, validacao.dados);
}

export async function mudarEndereco(lojaId: string, slug: string): Promise<ResultadoConta> {
  await exigirMaster();
  const novo = typeof slug === "string" ? slug.trim() : "";
  const erro = erroDoSlug(novo);
  if (erro) return { ok: false, erros: { slug: erro } };
  revalidatePath("/master");

  const supabase = criarClienteSecreto();
  const loja = await lerLoja(supabase, lojaId);
  if (!loja) return FALHA;
  // O single() acusa erro se nenhuma linha foi gravada.
  const { error } = await supabase
    .from("lojas")
    .update({ slug: novo })
    .eq("id", lojaId)
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") return SLUG_EM_USO;
    console.error("Falha ao mudar o endereço:", error.code, error.message);
    return FALHA;
  }
  vencerCardapio(loja.slug);
  vencerCardapio(novo);
  return { ok: true };
}

/** A senha do dono desta loja. O Supabase encerra as sessões abertas dele. */
export async function trocarSenha(lojaId: string, senha: string): Promise<ResultadoConta> {
  await exigirMaster();
  const erro = erroDaSenha(senha);
  if (erro) return { ok: false, erros: { senha: erro } };

  const supabase = criarClienteSecreto();
  const loja = await lerLoja(supabase, lojaId);
  if (!loja || !(await ehLoginDeDono(supabase, loja.dono_id))) return FALHA;
  const { error } = await supabase.auth.admin.updateUserById(loja.dono_id, {
    password: senha,
  });
  return error ? recusa(error) : { ok: true };
}

/**
 * Uma loja por vez em cada login: a de antes é trocada. Quem chama leva a /painel com uma
 * carga de página inteira, para nada da loja anterior continuar na memória da aba.
 */
export async function abrirPainel(lojaId: string): Promise<Resultado> {
  const { id, sessao } = await exigirMaster();
  const falha: Resultado = { ok: false, erro: ERRO_ABRIR };
  const supabase = criarClienteSecreto();
  if (!(await lerLoja(supabase, lojaId))) return falha;
  const { error } = await supabase
    .from("loja_do_master")
    .upsert({ sessao, usuario_id: id, loja_id: lojaId });
  if (error) {
    console.error("Falha ao abrir o painel:", error.code, error.message);
    return falha;
  }
  (await cookies()).set(COOKIE_DA_LOJA, lojaId, {
    path: "/",
    sameSite: "lax",
    maxAge: 400 * 24 * 60 * 60, // o mesmo prazo da sessão do Supabase
  });
  return { ok: true };
}

/** Encerra o login e esquece a loja aberta nele. */
export async function sairDoMaster() {
  try {
    const { sessao } = await exigirMaster();
    const { error } = await criarClienteSecreto()
      .from("loja_do_master")
      .delete()
      .eq("sessao", sessao);
    if (error) console.error("Falha ao fechar a loja:", error.code, error.message);
  } catch (falha) {
    unstable_rethrow(falha);
    console.error(falha); // sem falar com o Supabase, ao menos sai deste navegador
  }
  (await cookies()).delete(COOKIE_DA_LOJA);
  await sair();
}
