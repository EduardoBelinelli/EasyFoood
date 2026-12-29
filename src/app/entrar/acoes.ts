"use server";

import { redirect } from "next/navigation";
import { ehMaster } from "@/lib/acesso";
import { mesmoUsuario, validarLogin, type DigitadoLogin } from "@/lib/login-cliente";
import { criarClienteSemCookie, criarClienteServidor } from "@/lib/supabase/servidor";
import { telefoneParaSupabase } from "@/lib/telefone";
import { erroDaSenhaAoEntrar, ERRO_ENTRAR, ERRO_SENHA } from "./mensagens";

/** Fecha no Supabase a sessão que não vai ser usada. */
async function encerrar(supabase: ReturnType<typeof criarClienteSemCookie>) {
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) console.error("Sobrou uma sessão aberta:", error.code, error.message);
}

export async function entrar(digitado: DigitadoLogin): Promise<{ erro: string }> {
  const validacao = validarLogin(digitado, erroDaSenhaAoEntrar);
  if (!validacao.ok) return { erro: ERRO_SENHA };
  const { usuario, telefone, senha } = validacao.dados;

  // O Supabase confere só o telefone e a senha. Enquanto o usuário não for conferido
  // aqui, a sessão fica longe dos cookies.
  const semCookie = criarClienteSemCookie();
  const { data, error } = await semCookie.auth.signInWithPassword({
    phone: telefoneParaSupabase(telefone),
    password: senha,
  });
  if (error) {
    if (error.code === "invalid_credentials") return { erro: ERRO_SENHA };
    console.error("Falha no login:", error.code ?? error.status, error.message);
    return { erro: ERRO_ENTRAR };
  }

  const gravado: unknown = data.user.app_metadata.usuario;
  if (typeof gravado !== "string" || !mesmoUsuario(gravado, usuario)) {
    await encerrar(semCookie);
    return { erro: ERRO_SENHA };
  }

  const supabase = await criarClienteServidor();
  const { error: erroSessao } = await supabase.auth.setSession(data.session);
  if (erroSessao) {
    console.error("Falha no login:", erroSessao.code, erroSessao.message);
    await encerrar(semCookie);
    return { erro: ERRO_ENTRAR };
  }
  redirect(ehMaster(data.user) ? "/master" : "/painel");
}
