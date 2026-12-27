import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AvisoSupabase } from "@/componentes/aviso-supabase";
import { buscarConta, buscarLoja } from "@/lib/conta-cliente";
import { temChaveSecreta } from "@/lib/supabase/secreta";
import { Perfil } from "./perfil";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Perfil",
  robots: { index: false, follow: false },
};

export default async function PaginaPerfil({
  params,
}: PageProps<"/loja/[slug]/perfil">) {
  if (!temChaveSecreta()) return <AvisoSupabase />;
  const { slug } = await params;
  const [loja, conta] = await Promise.all([buscarLoja(slug), buscarConta(slug)]);
  if (!loja) notFound();

  return (
    <Perfil
      slug={slug}
      loja={{ nome: loja.nome, cor: loja.cor }}
      conta={
        conta && {
          nome: conta.nome,
          usuario: conta.usuario,
          telefone: conta.telefone,
          enderecos: conta.enderecos,
        }
      }
    />
  );
}
