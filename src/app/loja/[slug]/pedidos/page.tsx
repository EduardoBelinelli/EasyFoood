import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AtualizarAoVoltar } from "@/app/painel/dashboard/atualizar";
import { AvisoSupabase } from "@/componentes/aviso-supabase";
import {
  buscarConta,
  buscarLoja,
  buscarPedidosDaLista,
} from "@/lib/conta-cliente";
import { temChaveSecreta } from "@/lib/supabase/secreta";
import { MeusPedidos } from "./meus-pedidos";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Meus pedidos",
  robots: { index: false, follow: false },
};

export default async function PaginaMeusPedidos({
  params,
}: PageProps<"/loja/[slug]/pedidos">) {
  if (!temChaveSecreta()) return <AvisoSupabase />;
  const { slug } = await params;
  const agora = new Date();
  const [loja, conta] = await Promise.all([buscarLoja(slug), buscarConta(slug)]);
  if (!loja) notFound();

  return (
    <>
      <MeusPedidos
        slug={slug}
        loja={{ nome: loja.nome, cor: loja.cor }}
        conta={
          conta && {
            telefone: conta.telefone,
            pedidos: await buscarPedidosDaLista(loja.id, { clienteId: conta.id }),
          }
        }
      />
      {/* Sem conta, a lista já é buscada de novo pelo navegador. */}
      {conta && <AtualizarAoVoltar buscadoEm={agora.getTime()} />}
    </>
  );
}
