import { buscarPedido } from "@/lib/dados-cliente";

export const dynamic = "force-dynamic";

/** Consulta que a tela do pedido repete a cada 10 segundos. */
export async function GET(
  _pedido: Request,
  { params }: RouteContext<"/pedido/[codigo]/dados">,
) {
  const headers = { "Cache-Control": "no-store" };
  try {
    const pedido = await buscarPedido((await params).codigo);
    return Response.json(pedido, { status: pedido ? 200 : 404, headers });
  } catch (erro) {
    console.error(erro);
    return Response.json(null, { status: 500, headers });
  }
}
