import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AvisoSupabase } from "@/componentes/aviso-supabase";
import { confirmarLogin, conferirUsuario, ehMaster } from "@/lib/acesso";
import { NOME_SISTEMA } from "@/lib/sistema";
import { configSupabase } from "@/lib/supabase/config";
import { FormularioEntrar } from "./formulario-entrar";

export const metadata: Metadata = { title: "Entrar" };
export const dynamic = "force-dynamic";

export default async function PaginaEntrar() {
  if (!configSupabase()) return <AvisoSupabase />;
  const situacao = await conferirUsuario();
  if (situacao.tipo === "logado") {
    if (!ehMaster(situacao.usuario)) redirect("/painel");
    // Um master apagado volta de /master para cá: aqui, ele vê o formulário.
    if (await confirmarLogin()) redirect("/master");
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 p-4">
      <h1 className="text-center text-3xl font-bold">{NOME_SISTEMA}</h1>
      <FormularioEntrar />
    </main>
  );
}
