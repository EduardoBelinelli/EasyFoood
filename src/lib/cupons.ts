import { centavosParaTexto, textoParaCentavos } from "./dinheiro";

export type TipoCupom = "porcentagem" | "valor";

export type Cupom = {
  id: string;
  codigo: string;
  tipo: TipoCupom;
  /** De 1 a 99 na porcentagem; em centavos no valor. */
  desconto: number;
  /** Zero: sem mínimo. */
  pedido_minimo_centavos: number;
  /** "2026-12-31". Vale até o fim deste dia, no horário de Brasília. */
  valido_ate: string | null;
  limite_usos: number | null;
  uma_vez_por_cliente: boolean;
  ativo: boolean;
  /** Pedidos pagos e pendentes recentes, contados no banco. */
  usos: number;
};

/** O que a lista do painel recebe. */
export type CupomNaLista = Cupom & { situacao: "Vencido" | "Esgotado" | null };

export type DigitadoCupom = {
  codigo: string;
  tipo: TipoCupom;
  desconto: string;
  validoAte: string;
  pedidoMinimo: string;
  limiteUsos: string;
  umaVez: boolean;
};
export type ErrosCupom = Partial<Record<keyof DigitadoCupom, string>>;
type DadosCupom = Omit<Cupom, "id" | "ativo" | "usos">;

function dataExiste(texto: string): boolean {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(texto)) return false;
  const data = new Date(`${texto}T00:00:00Z`);
  return !Number.isNaN(data.getTime()) && data.toISOString().startsWith(texto);
}

/** As mesmas regras da tabela cupons, do sql/017. */
export function validarCupom(
  digitado: Partial<DigitadoCupom> | null | undefined,
): { ok: true; dados: DadosCupom } | { ok: false; erros: ErrosCupom } {
  const texto = (valor: unknown) =>
    typeof valor === "string" ? valor.trim() : "";

  const codigo = texto(digitado?.codigo).toUpperCase();
  const tipo = digitado?.tipo;
  const desconto = texto(digitado?.desconto);
  const validoAte = texto(digitado?.validoAte);
  const pedidoMinimo = texto(digitado?.pedidoMinimo);
  const limiteUsos = texto(digitado?.limiteUsos);
  const erros: ErrosCupom = {};

  if (!/^[A-Z0-9]{3,20}$/.test(codigo)) {
    erros.codigo = "Use de 3 a 20 letras sem acento ou números, sem espaço.";
  }

  let valor: number | null = null;
  if (tipo === "porcentagem") {
    valor = /^[1-9]\d?\s*%?$/.test(desconto) ? parseInt(desconto, 10) : null;
    if (valor === null) erros.desconto = "Digite um número inteiro, de 1 a 99.";
  } else if (tipo === "valor") {
    valor = textoParaCentavos(desconto) || null;
    if (valor === null) erros.desconto = "Digite um valor válido, como 5,00.";
  } else {
    erros.tipo = "Escolha o tipo de desconto.";
  }

  if (validoAte && !dataExiste(validoAte)) erros.validoAte = "Digite uma data válida.";
  const minimo = pedidoMinimo ? textoParaCentavos(pedidoMinimo) : 0;
  if (minimo === null) erros.pedidoMinimo = "Digite um valor válido, como 30,00.";
  if (limiteUsos && !/^[1-9]\d{0,5}$/.test(limiteUsos)) {
    erros.limiteUsos = "Digite um número inteiro, de 1 a 999999.";
  }

  if (!tipo || valor === null || minimo === null || Object.keys(erros).length > 0) {
    return { ok: false, erros };
  }
  return {
    ok: true,
    dados: {
      codigo,
      tipo,
      desconto: valor,
      pedido_minimo_centavos: minimo,
      valido_ate: validoAte || null,
      limite_usos: limiteUsos ? Number(limiteUsos) : null,
      uma_vez_por_cliente: digitado?.umaVez === true,
    },
  };
}

/** "hoje" é o dia em Brasília, como "2026-12-31". */
export function situacaoDoCupom(
  { valido_ate, limite_usos, usos }: Pick<Cupom, "valido_ate" | "limite_usos" | "usos">,
  hoje: string,
): CupomNaLista["situacao"] {
  if (valido_ate !== null && valido_ate < hoje) return "Vencido";
  if (limite_usos !== null && usos >= limite_usos) return "Esgotado";
  return null;
}

/** O desconto, só as regras que o cupom tem e quantas vezes foi usado. */
export function resumoDoCupom(cupom: Omit<Cupom, "id" | "codigo" | "ativo">): string {
  const { tipo, desconto, valido_ate, pedido_minimo_centavos, limite_usos, usos } = cupom;
  return [
    `${tipo === "porcentagem" ? `${desconto}%` : centavosParaTexto(desconto)} de desconto`,
    valido_ate && `até ${valido_ate.split("-").reverse().join("/")}`,
    pedido_minimo_centavos > 0 && `mínimo de ${centavosParaTexto(pedido_minimo_centavos)}`,
    limite_usos !== null
      ? `${usos} de ${limite_usos} ${limite_usos === 1 ? "uso" : "usos"}`
      : `${usos} ${usos === 1 ? "uso" : "usos"}`,
    cupom.uma_vez_por_cliente && "uma vez por cliente",
  ]
    .filter(Boolean)
    .join(", ");
}
