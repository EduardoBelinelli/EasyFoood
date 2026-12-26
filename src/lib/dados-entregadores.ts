import "server-only";
import { emOrdemAlfabetica } from "./bairros";
import type { Entregador } from "./entregadores";
import { criarClienteServidor } from "./supabase/servidor";

/** O id da loja vem sempre do login. */
export async function buscarEntregadores(lojaId: string): Promise<Entregador[]> {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("entregadores")
    .select("id, nome, whatsapp")
    .eq("loja_id", lojaId)
    .overrideTypes<Entregador[], { merge: false }>();
  if (error) throw new Error(`Falha ao ler os entregadores: ${error.message}`);
  return emOrdemAlfabetica(data);
}
