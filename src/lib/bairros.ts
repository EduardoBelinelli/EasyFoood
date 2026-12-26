import { centavosParaTexto, textoParaCentavos } from "./dinheiro";

export type Bairro = {
  id: string;
  nome: string;
  taxa_centavos: number;
  ativo: boolean;
};

/** O que o cliente recebe de cada bairro atendido. */
export type BairroCliente = { id: string; nome: string; taxaCentavos: number };

export type DigitadoBairro = { nome: string; taxa: string };
export type ErrosBairro = Partial<Record<keyof DigitadoBairro, string>>;
export type DadosBairro = { nome: string; taxa_centavos: number };

/** Taxa vazia ou zero quer dizer grátis. */
export function validarBairro(
  digitado: Partial<DigitadoBairro> | null | undefined,
): { ok: true; dados: DadosBairro } | { ok: false; erros: ErrosBairro } {
  const texto = (valor: unknown) =>
    typeof valor === "string" ? valor.trim() : "";

  const nome = texto(digitado?.nome);
  const taxa = texto(digitado?.taxa);
  const centavos = taxa ? textoParaCentavos(taxa) : 0;
  const erros: ErrosBairro = {};

  if (!nome) erros.nome = "Escreva o nome do bairro.";
  else if (nome.length > 60) erros.nome = "Use no máximo 60 letras.";
  if (centavos === null) erros.taxa = "Digite uma taxa válida, como 5,00.";

  if (centavos === null || Object.keys(erros).length > 0) {
    return { ok: false, erros };
  }
  return { ok: true, dados: { nome, taxa_centavos: centavos } };
}

/** Ordem alfabética do português: "Água Branca" vem antes de "Bela Vista". */
export function emOrdemAlfabetica<B extends { nome: string }>(bairros: B[]): B[] {
  return [...bairros].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

export function textoTaxa(centavos: number): string {
  return centavos > 0 ? centavosParaTexto(centavos) : "Grátis";
}

/** O aviso do topo do cardápio. Null se a loja não entrega. */
export function resumoEntrega(bairros: BairroCliente[]): string | null {
  if (bairros.length === 0) return null;
  const taxas = bairros.map(({ taxaCentavos }) => taxaCentavos);
  return Math.max(...taxas) === 0
    ? "Entrega grátis"
    : `Entrega a partir de ${centavosParaTexto(Math.min(...taxas))}`;
}
