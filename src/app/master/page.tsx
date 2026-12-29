import { exigirMaster } from "@/lib/acesso";
import { buscarContas } from "@/lib/dados-contas";
import { temChaveSecreta } from "@/lib/supabase/secreta";
import { Contas } from "./contas";

export default async function PaginaMaster() {
  if (!temChaveSecreta()) return null; // o layout mostra o aviso
  await exigirMaster();
  return <Contas busca={await buscarContas()} />;
}
