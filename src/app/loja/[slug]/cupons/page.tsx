import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AtualizarAoVoltar } from "@/app/painel/dashboard/atualizar";
import { AvisoSupabase } from "@/componentes/aviso-supabase";
import { buscarConta, buscarLoja } from "@/lib/conta-cliente";
import { buscarCuponsDoCliente } from "@/lib/dados-cliente";
import { temChaveSecreta } from "@/lib/supabase/secreta";
import { CuponsDaLoja } from "./cupons-da-loja";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Cupons",
  robots: { index: false, follow: false },
};

export default async function PaginaCuponsDaLoja({
  params,
}: PageProps<"/loja/[slug]/cupons">) {
  if (!temChaveSecreta()) return <AvisoSupabase />;
  const { slug } = await params;
  const agora = new Date();
  const [loja, conta] = await Promise.all([buscarLoja(slug), buscarConta(slug)]);
  if (!loja) notFound();

  return (
    <>
      <CuponsDaLoja
        slug={slug}
        loja={{ nome: loja.nome, cor: loja.cor }}
        entrou={Boolean(conta)}
        cupons={await buscarCuponsDoCliente(slug, conta?.id)}
      />
      <AtualizarAoVoltar buscadoEm={agora.getTime()} />
    </>
  );
}
