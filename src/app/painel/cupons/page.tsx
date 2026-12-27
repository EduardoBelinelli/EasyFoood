import type { Metadata } from "next";
import { exigirDono } from "@/lib/acesso";
import { situacaoDoCupom, type Cupom, type CupomNaLista } from "@/lib/cupons";
import { diaEmBrasilia } from "@/lib/horario";
import { configSupabase } from "@/lib/supabase/config";
import { criarClienteServidor } from "@/lib/supabase/servidor";
import { Cupons } from "./cupons";

export const metadata: Metadata = { title: "Cupons" };

export default async function PaginaCupons() {
  if (!configSupabase()) return null; // o layout mostra o aviso
  const loja = await exigirDono();
  const cupons = await buscarCupons(loja.id);

  return (
    <>
      <h1 className="text-2xl font-bold">Cupons</h1>
      <p className="mt-1 mb-6 text-stone-600">
        Os cupons ativos aparecem para os clientes na página Cupons da sua loja.
      </p>
      <Cupons cupons={cupons} />
    </>
  );
}

async function buscarCupons(lojaId: string): Promise<CupomNaLista[]> {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("cupons")
    // "usos" não é coluna: é a função do sql/017.
    .select(
      "id, codigo, tipo, desconto, pedido_minimo_centavos, valido_ate, limite_usos, uma_vez_por_cliente, publico, ativo, usos",
    )
    .eq("loja_id", lojaId)
    .order("codigo")
    .overrideTypes<Cupom[], { merge: false }>();
  if (error) throw new Error(`Falha ao ler os cupons: ${error.message}`);
  const hoje = diaEmBrasilia(new Date());
  return data.map((cupom) => ({ ...cupom, situacao: situacaoDoCupom(cupom, hoje) }));
}
