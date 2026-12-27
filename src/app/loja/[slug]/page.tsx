import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AvisoSupabase } from "@/componentes/aviso-supabase";
import { buscarConta } from "@/lib/conta-cliente";
import { buscarCardapio } from "@/lib/dados-cliente";
import { temChaveSecreta } from "@/lib/supabase/secreta";
import { LojaCliente } from "./loja-cliente";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: PageProps<"/loja/[slug]">): Promise<Metadata> {
  if (!temChaveSecreta()) return {};
  const cardapio = await buscarCardapio((await params).slug);
  return { title: cardapio?.nome ?? "Cardápio não encontrado" };
}

export default async function PaginaLojaCliente({
  params,
}: PageProps<"/loja/[slug]">) {
  if (!temChaveSecreta()) return <AvisoSupabase />;
  const { slug } = await params;
  const [cardapio, conta] = await Promise.all([
    buscarCardapio(slug),
    buscarConta(slug),
  ]);
  if (!cardapio) notFound();
  return (
    <LojaCliente
      cardapio={cardapio}
      conta={
        conta && {
          nome: conta.nome,
          telefone: conta.telefone,
          enderecos: conta.enderecos,
        }
      }
    />
  );
}
