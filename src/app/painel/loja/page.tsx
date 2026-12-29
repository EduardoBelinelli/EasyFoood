import type { Metadata } from "next";
import { acessoEncerrado, buscarLojaDoDono } from "@/lib/acesso";
import { emOrdemAlfabetica, type Bairro } from "@/lib/bairros";
import { buscarEntregadores } from "@/lib/dados-entregadores";
import { buscarFuncionario } from "@/lib/dados-funcionarios";
import { configSupabase } from "@/lib/supabase/config";
import { criarClienteServidor } from "@/lib/supabase/servidor";
import { AcessoEncerrado } from "../acesso-encerrado";
import { Aparencia } from "./aparencia";
import { BairrosEntrega } from "./bairros";
import { Entregadores } from "./entregadores";
import { FormularioLoja } from "./formulario-loja";
import { Funcionarios } from "./funcionarios";

export const metadata: Metadata = { title: "Loja" };

export default async function PaginaLoja() {
  if (!configSupabase()) return null; // o layout mostra o aviso
  if (await acessoEncerrado()) return <AcessoEncerrado />;
  const loja = await buscarLojaDoDono(); // também exige o login
  if (!loja) {
    return (
      <h1 className="cartao text-lg font-semibold">
        Sua loja ainda não foi criada. Fale com quem criou o seu acesso.
      </h1>
    );
  }
  const [bairros, entregadores, funcionario] = await Promise.all([
    loja.aceita_entrega ? buscarBairros(loja.id) : null,
    loja.aceita_entrega ? buscarEntregadores(loja.id) : null,
    buscarFuncionario(loja.id),
  ]);

  return (
    <>
      <h1 className="mb-6 text-2xl font-bold">Dados da loja</h1>
      <FormularioLoja loja={loja} />
      <Aparencia loja={loja} />
      {bairros && <BairrosEntrega bairros={bairros} />}
      {entregadores && <Entregadores entregadores={entregadores} />}
      <Funcionarios busca={funcionario} />
    </>
  );
}

async function buscarBairros(lojaId: string): Promise<Bairro[]> {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("bairros_entrega")
    .select("id, nome, taxa_centavos, ativo")
    .eq("loja_id", lojaId)
    .overrideTypes<Bairro[], { merge: false }>();
  if (error) throw new Error(`Falha ao ler os bairros: ${error.message}`);
  return emOrdemAlfabetica(data);
}
