import type { NextRequest } from "next/server";
import {
  buscarLoja,
  buscarPedidosDaLista,
  conferirCodigos,
} from "@/lib/conta-cliente";

export const dynamic = "force-dynamic";

/** Pedidos de quem não tem conta, pelos códigos que o navegador guardou. */
export async function GET(
  pedido: NextRequest,
  { params }: RouteContext<"/loja/[slug]/pedidos/dados">,
) {
  const headers = { "Cache-Control": "no-store" };
  try {
    const loja = await buscarLoja((await params).slug);
    if (!loja) return Response.json(null, { status: 404, headers });
    const codigos = new URL(pedido.url).searchParams.get("codigos") ?? "";
    const pedidos = await buscarPedidosDaLista(loja.id, {
      codigos: conferirCodigos(codigos.split(",")),
    });
    return Response.json(pedidos, { headers });
  } catch (erro) {
    console.error(erro);
    return Response.json(null, { status: 500, headers });
  }
}
