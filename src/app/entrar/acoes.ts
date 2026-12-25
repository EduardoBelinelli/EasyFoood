"use server";

import { redirect } from "next/navigation";
import { criarClienteServidor } from "@/lib/supabase/servidor";
import { ERRO_ENTRAR, ERRO_SENHA } from "./mensagens";

export async function entrar(
  email: string,
  senha: string,
): Promise<{ erro: string }> {
  if (typeof email !== "string" || typeof senha !== "string") {
    return { erro: ERRO_SENHA };
  }
  const supabase = await criarClienteServidor();
  const { error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password: senha,
  });
  if (error) {
    const dadosErrados =
      error.code === "invalid_credentials" || error.code === "validation_failed";
    if (!dadosErrados) console.error("Falha no login:", error.code, error.message);
    return { erro: dadosErrados ? ERRO_SENHA : ERRO_ENTRAR };
  }
  redirect("/painel");
}
