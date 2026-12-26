import "server-only";
import type { Funcionario } from "./funcionarios";
import { criarClienteServidor } from "./supabase/servidor";

export type BuscaFuncionario =
  | { ok: true; funcionario: Funcionario | null }
  | { ok: false };

/** O id da loja vem sempre do login. Uma falha aqui não derruba a página Loja. */
export async function buscarFuncionario(lojaId: string): Promise<BuscaFuncionario> {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("funcionarios")
    .select("nome, telefone")
    .eq("loja_id", lojaId)
    .maybeSingle<Funcionario>();
  if (error) {
    console.error("Falha ao ler o funcionário:", error.code, error.message);
    return { ok: false };
  }
  return { ok: true, funcionario: data };
}
