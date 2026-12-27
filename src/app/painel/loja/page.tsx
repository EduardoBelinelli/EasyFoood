import type { Metadata } from "next";
import { acessoEncerrado, buscarLojaDoDono } from "@/lib/acesso";
import { emOrdemAlfabetica, type Bairro } from "@/lib/bairros";
import { situacaoDoCupom, type Cupom, type CupomNaLista } from "@/lib/cupons";
import { buscarEntregadores } from "@/lib/dados-entregadores";
import { buscarFuncionario } from "@/lib/dados-funcionarios";
import { diaEmBrasilia } from "@/lib/horario";
import { configSupabase } from "@/lib/supabase/config";
import { criarClienteServidor } from "@/lib/supabase/servidor";
import { Aparencia } from "./aparencia";
import { BairrosEntrega } from "./bairros";
import { Cupons } from "./cupons";
import { Entregadores } from "./entregadores";
import { FormularioLoja } from "./formulario-loja";
import { Funcionarios } from "./funcionarios";

export const metadata: Metadata = { title: "Loja" };

export default async function PaginaLoja() {
  if (!configSupabase()) return null; // o layout mostra o aviso
  // O botão "Sair" fica no cabeçalho.
  if (await acessoEncerrado()) {
    return (
      <h1 className="cartao text-lg font-semibold">
        Seu acesso foi encerrado. Fale com o dono da lanchonete.
      </h1>
    );
  }
  const loja = await buscarLojaDoDono(); // também exige o login
  const [bairros, entregadores, cupons, funcionario] = await Promise.all([
    loja?.aceita_entrega ? buscarBairros(loja.id) : null,
    loja?.aceita_entrega ? buscarEntregadores(loja.id) : null,
    loja && buscarCupons(loja.id),
    loja && buscarFuncionario(loja.id),
  ]);

  return (
    <>
      <h1 className="mb-6 text-2xl font-bold">
        {loja ? "Dados da loja" : "Crie sua loja"}
      </h1>
      <FormularioLoja loja={loja} />
      {loja && <Aparencia loja={loja} />}
      {bairros && <BairrosEntrega bairros={bairros} />}
      {entregadores && <Entregadores entregadores={entregadores} />}
      {cupons && <Cupons cupons={cupons} />}
      {funcionario && <Funcionarios busca={funcionario} />}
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

async function buscarCupons(lojaId: string): Promise<CupomNaLista[]> {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("cupons")
    // "usos" não é coluna: é a função do sql/017.
    .select(
      "id, codigo, tipo, desconto, pedido_minimo_centavos, valido_ate, limite_usos, uma_vez_por_cliente, ativo, usos",
    )
    .eq("loja_id", lojaId)
    .order("codigo")
    .overrideTypes<Cupom[], { merge: false }>();
  if (error) throw new Error(`Falha ao ler os cupons: ${error.message}`);
  const hoje = diaEmBrasilia(new Date());
  return data.map((cupom) => ({ ...cupom, situacao: situacaoDoCupom(cupom, hoje) }));
}
