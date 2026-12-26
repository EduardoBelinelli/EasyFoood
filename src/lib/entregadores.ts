import { normalizarTelefone } from "./telefone";

/** O whatsapp tem só os números, com DDD e sem o 55. */
export type Entregador = { id: string; nome: string; whatsapp: string };

export type DigitadoEntregador = { nome: string; whatsapp: string };
export type ErrosEntregador = Partial<Record<keyof DigitadoEntregador, string>>;

export function validarEntregador(
  digitado: Partial<DigitadoEntregador> | null | undefined,
): { ok: true; dados: DigitadoEntregador } | { ok: false; erros: ErrosEntregador } {
  const nome = typeof digitado?.nome === "string" ? digitado.nome.trim() : "";
  const whatsapp = normalizarTelefone(digitado?.whatsapp);
  const erros: ErrosEntregador = {};

  if (!nome) erros.nome = "Escreva o nome do entregador.";
  else if (nome.length > 60) erros.nome = "Use no máximo 60 letras.";
  if (!whatsapp) {
    erros.whatsapp = "Escreva o WhatsApp com DDD, como (11) 91234-5678.";
  }

  if (!whatsapp || Object.keys(erros).length > 0) return { ok: false, erros };
  return { ok: true, dados: { nome, whatsapp } };
}
