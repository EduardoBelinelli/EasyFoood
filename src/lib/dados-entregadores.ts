import "server-only";
import { emOrdemAlfabetica } from "./bairros";
import type { Entregador } from "./entregadores";
import { criarClienteServidor } from "./supabase/servidor";

/**
 * O id da loja vem sempre do login. Sem ele, quem limita à loja do login é a regra do
 * banco (minhas_lojas): serve para buscar ao mesmo tempo que a loja.
 */
export async function buscarEntregadores(lojaId?: string): Promise<Entregador[]> {
  const supabase = await criarClienteServidor();
  const leitura = supabase.from("entregadores").select("id, nome, whatsapp");
  const { data, error } = await (
    lojaId ? leitura.eq("loja_id", lojaId) : leitura
  ).overrideTypes<Entregador[], { merge: false }>();
  if (error) throw new Error(`Falha ao ler os entregadores: ${error.message}`);
  return emOrdemAlfabetica(data);
}
