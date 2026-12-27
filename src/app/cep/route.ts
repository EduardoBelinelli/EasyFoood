import { buscarCep } from "@/lib/buscar-cep";

/** As telas perguntam aqui o endereço de um CEP. Não exige login: o cliente não tem. */
export async function POST(pedido: Request) {
  const corpo: unknown = await pedido.json().catch(() => null);
  const resposta = await buscarCep((corpo as { cep?: unknown } | null)?.cep);
  return Response.json(resposta, { headers: { "Cache-Control": "no-store" } });
}
