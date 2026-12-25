import type { Metadata } from "next";
import { buscarLoja } from "@/lib/acesso";
import { configSupabase } from "@/lib/supabase/config";
import { FormularioLoja } from "./formulario-loja";

export const metadata: Metadata = { title: "Loja" };

export default async function PaginaLoja() {
  if (!configSupabase()) return null; // o layout mostra o aviso
  const loja = await buscarLoja(); // também exige o login

  return (
    <>
      <h1 className="mb-6 text-2xl font-bold">
        {loja ? "Dados da loja" : "Crie sua loja"}
      </h1>
      <FormularioLoja loja={loja} />
    </>
  );
}
