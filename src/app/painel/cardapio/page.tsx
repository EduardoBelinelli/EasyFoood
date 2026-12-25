import type { Metadata } from "next";
import { exigirLoja } from "@/lib/acesso";
import { configSupabase } from "@/lib/supabase/config";

export const metadata: Metadata = { title: "Cardápio" };

export default async function PaginaCardapio() {
  if (!configSupabase()) return null; // o layout mostra o aviso
  await exigirLoja();

  return (
    <>
      <h1 className="mb-6 text-2xl font-bold">Cardápio</h1>
      <p className="cartao text-stone-600">Seu cardápio está vazio.</p>
    </>
  );
}
