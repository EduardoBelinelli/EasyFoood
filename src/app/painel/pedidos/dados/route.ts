import { unstable_rethrow } from "next/navigation";
import { buscarPedidosDaLoja } from "@/lib/pedidos-painel";

export const dynamic = "force-dynamic";

/** Lista que a tela Pedidos busca de novo a cada aviso. Sem login, vai para /entrar. */
export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    return Response.json(await buscarPedidosDaLoja(), { headers });
  } catch (falha) {
    unstable_rethrow(falha); // deixa passar a ida para /entrar
    console.error(falha);
    return Response.json(null, { status: 500, headers });
  }
}
