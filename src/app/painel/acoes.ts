"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { exigirLoja } from "@/lib/acesso";
import { vencerCardapio } from "@/lib/cardapio-guardado";
import { criarClienteServidor } from "@/lib/supabase/servidor";

/** Não exige login: sair sem estar logado só leva para /entrar. */
export async function sair() {
  const supabase = await criarClienteServidor();
  // "local": sai só neste aparelho.
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) {
    // Sem falar com o Supabase, ao menos apaga a sessão deste navegador.
    const cookieStore = await cookies();
    for (const { name } of cookieStore.getAll()) {
      if (name.startsWith("sb-")) cookieStore.delete(name);
    }
  }
  redirect("/entrar");
}

export async function mudarAberta(aberta: boolean): Promise<{ ok: boolean }> {
  const loja = await exigirLoja();
  if (typeof aberta !== "boolean") return { ok: false };

  const supabase = await criarClienteServidor();
  // O funcionário não altera a tabela lojas: a função do 011 muda só esta coluna.
  // O single() acusa erro se nenhuma linha foi alterada.
  const { data, error } = await (loja.papel === "funcionario"
    ? supabase.rpc("mudar_aberta", { p_aberta: aberta })
    : supabase
        .from("lojas")
        .update({ aberta })
        .eq("id", loja.id)
        .select("id")
        .single());
  if (error || !data) {
    console.error("Falha ao abrir ou fechar a loja:", error?.code, error?.message);
    return { ok: false };
  }
  vencerCardapio(loja.slug);
  revalidatePath("/painel", "layout");
  return { ok: true };
}
