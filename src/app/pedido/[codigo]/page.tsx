import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AvisoSupabase } from "@/componentes/aviso-supabase";
import { MenuCliente } from "@/componentes/menu-cliente";
import { buscarPedido } from "@/lib/dados-cliente";
import { Pagamento } from "@/lib/pagamento/pagamento";
import { temChaveSecreta } from "@/lib/supabase/secreta";
import { Acompanhamento } from "./acompanhamento";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Seu pedido",
  robots: { index: false, follow: false },
};

export default async function PaginaPedido({
  params,
}: PageProps<"/pedido/[codigo]">) {
  if (!temChaveSecreta()) return <AvisoSupabase />;
  const { codigo } = await params;
  const pedido = await buscarPedido(codigo);
  if (!pedido) notFound();

  return (
    <>
      <MenuCliente slug={pedido.loja.slug} />
      <Acompanhamento
        codigo={codigo}
        inicial={pedido}
        pagamento={<Pagamento codigo={codigo} />}
      />
    </>
  );
}
