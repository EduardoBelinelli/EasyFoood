import "server-only";
import { exigirLoja } from "./acesso";
import { inicioDoDia } from "./horario";
import { criarClienteServidor } from "./supabase/servidor";

/** O id é o que aparece no endereço, em ?periodo=. */
export const PERIODOS = [
  { id: "hoje", nome: "Hoje" },
  { id: "7dias", nome: "7 dias" },
  { id: "mes", nome: "Este mês" },
] as const;

export type Periodo = (typeof PERIODOS)[number]["id"];

/** Valor desconhecido vira "hoje". */
export function lerPeriodo(valor: unknown): Periodo {
  return PERIODOS.find(({ id }) => id === valor)?.id ?? "hoje";
}

/** Sempre meia-noite no horário de Brasília. */
export function inicioDoPeriodo(periodo: Periodo, agora: Date): string {
  if (periodo === "7dias") {
    return inicioDoDia(new Date(agora.getTime() - 6 * 24 * 60 * 60_000));
  }
  const hoje = inicioDoDia(agora);
  // Meia-noite em Brasília são 3h em UTC, no mesmo dia: basta trocar o dia por 01.
  return periodo === "mes" ? `${hoje.slice(0, 8)}01${hoje.slice(10)}` : hoje;
}

export type Numeros = {
  pedidos_feitos: number;
  pedidos_finalizados: number;
  subtotal_centavos: number;
  taxa_entrega_centavos: number;
  total_centavos: number;
};

/** Números da loja logada, somados no banco. Devolve null se a busca falhar. */
export async function buscarNumeros(
  periodo: Periodo,
  agora: Date,
): Promise<Numeros | null> {
  const loja = await exigirLoja();
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .rpc("numeros_da_loja", {
      p_loja_id: loja.id,
      p_inicio: inicioDoPeriodo(periodo, agora),
    })
    .single<Numeros>();
  if (error) {
    console.error("Falha ao ler os números da loja:", error.code, error.message);
    return null;
  }
  return data;
}
