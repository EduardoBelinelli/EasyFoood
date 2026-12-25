import type { Metadata } from "next";
import { exigirLoja } from "@/lib/acesso";
import type { Categoria, Produto } from "@/lib/cardapio";
import { configSupabase } from "@/lib/supabase/config";
import { criarClienteServidor } from "@/lib/supabase/servidor";
import { Cardapio } from "./cardapio";
import { LinkCardapio } from "./link-cardapio";

export const metadata: Metadata = { title: "Cardápio" };

export default async function PaginaCardapio() {
  if (!configSupabase()) return null; // o layout mostra o aviso
  const loja = await exigirLoja();

  const supabase = await criarClienteServidor();
  const [categorias, produtos] = await Promise.all([
    supabase
      .from("categorias")
      .select("id, nome")
      .eq("loja_id", loja.id)
      .order("ordem")
      .order("id")
      .overrideTypes<Categoria[], { merge: false }>(),
    supabase
      .from("produtos")
      .select(
        "id, categoria_id, nome, descricao, preco_centavos, foto_caminho, disponivel",
      )
      .eq("loja_id", loja.id)
      .order("ordem")
      .order("criado_em")
      .overrideTypes<Produto[], { merge: false }>(),
  ]);
  const error = categorias.error ?? produtos.error;
  if (error) throw new Error(`Falha ao ler o cardápio: ${error.message}`);

  return (
    <>
      <h1 className="mb-6 text-2xl font-bold">Cardápio</h1>
      <LinkCardapio slug={loja.slug} />
      <Cardapio
        categorias={categorias.data ?? []}
        produtos={produtos.data ?? []}
      />
    </>
  );
}
