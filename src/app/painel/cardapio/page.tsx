import type { Metadata } from "next";
import { exigirLoja } from "@/lib/acesso";
import type { Categoria, Grupo, Produto } from "@/lib/cardapio";
import { configSupabase } from "@/lib/supabase/config";
import { criarClienteServidor } from "@/lib/supabase/servidor";
import { Abas } from "./abas";
import { Cardapio } from "./cardapio";
import { Grupos } from "./grupos";
import { LinkCardapio } from "./link-cardapio";

export const metadata: Metadata = { title: "Cardápio" };

export default async function PaginaCardapio() {
  if (!configSupabase()) return null; // o layout mostra o aviso
  const loja = await exigirLoja();

  const supabase = await criarClienteServidor();
  const [categorias, produtos, grupos] = await Promise.all([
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
    supabase
      .from("grupos_opcoes")
      .select(
        "id, nome, minimo, maximo, opcoes(id, nome, descricao, preco_centavos, foto_caminho, disponivel), produto_grupos(produto_id)",
      )
      .eq("loja_id", loja.id)
      .order("ordem")
      .order("id")
      .order("ordem", { referencedTable: "opcoes" })
      .order("id", { referencedTable: "opcoes" })
      .overrideTypes<Grupo[], { merge: false }>(),
  ]);
  const error = categorias.error ?? produtos.error ?? grupos.error;
  if (error) throw new Error(`Falha ao ler o cardápio: ${error.message}`);

  return (
    <>
      <h1 className="mb-6 text-2xl font-bold">Cardápio</h1>
      <Abas
        produtos={
          <>
            <LinkCardapio slug={loja.slug} />
            <Cardapio
              categorias={categorias.data ?? []}
              produtos={produtos.data ?? []}
              grupos={grupos.data ?? []}
            />
          </>
        }
        grupos={<Grupos grupos={grupos.data ?? []} />}
      />
    </>
  );
}
