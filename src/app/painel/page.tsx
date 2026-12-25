import type { Metadata } from "next";
import { exigirLoja } from "@/lib/acesso";
import { buscarPedidosDaLoja } from "@/lib/pedidos-painel";
import { configSupabase } from "@/lib/supabase/config";
import { PainelPedidos } from "./pedidos/painel-pedidos";

export const metadata: Metadata = { title: "Pedidos" };

export default async function PaginaPedidos() {
  if (!configSupabase()) return null; // o layout mostra o aviso
  const loja = await exigirLoja();
  return <PainelPedidos lojaId={loja.id} inicial={await buscarPedidosDaLoja()} />;
}
