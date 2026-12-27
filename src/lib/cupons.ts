import { centavosParaTexto, textoParaCentavos } from "./dinheiro";

export type TipoCupom = "porcentagem" | "valor";

/** Quem pode usar o cupom, na ordem em que o painel mostra. */
export const PUBLICOS = {
  todos: "Todos os clientes",
  com_conta: "Só quem tem conta",
  sem_conta: "Só quem não tem conta",
};
export type Publico = keyof typeof PUBLICOS;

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
  publico: Publico;
  ativo: boolean;
  /** Pedidos pagos e pendentes recentes, contados no banco. */
  usos: number;
};

/** O que a lista do painel recebe. */
export type CupomNaLista = Cupom & { situacao: "Vencido" | "Esgotado" | null };

/** O que a página Cupons do cliente recebe: sem o limite nem a quantidade de usos. */
export type CupomDoCliente = Omit<Cupom, "id" | "limite_usos" | "ativo" | "usos"> & {
  /** Só nos de uma vez por cliente. */
  ja_usado: boolean;
};

export type DigitadoCupom = {
  codigo: string;
  tipo: TipoCupom;
  desconto: string;
  validoAte: string;
  pedidoMinimo: string;
  limiteUsos: string;
  umaVez: boolean;
  publico: Publico;
};
export type ErrosCupom = Partial<Record<keyof DigitadoCupom, string>>;
type DadosCupom = Omit<Cupom, "id" | "ativo" | "usos">;

function dataExiste(texto: string): boolean {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(texto)) return false;
  const data = new Date(`${texto}T00:00:00Z`);
  return !Number.isNaN(data.getTime()) && data.toISOString().startsWith(texto);
}

/** As mesmas regras da tabela cupons, do sql/017 e do sql/018. */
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
  const publico = digitado?.publico;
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

  if (!publico || !Object.hasOwn(PUBLICOS, publico)) {
    erros.publico = "Escolha quem pode usar.";
  }

  if (
    !tipo ||
    !publico ||
    valor === null ||
    minimo === null ||
    Object.keys(erros).length > 0
  ) {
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
      publico,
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

/** "10% de desconto" ou "R$ 5,00 de desconto". */
export function textoDoDesconto({ tipo, desconto }: Pick<Cupom, "tipo" | "desconto">) {
  return `${tipo === "porcentagem" ? `${desconto}%` : centavosParaTexto(desconto)} de desconto`;
}

/** "2026-12-31" vira "31/12/2026". */
const dataParaTexto = (dia: string) => dia.split("-").reverse().join("/");

/** Para o cliente: uma linha para cada regra que o cupom tem. */
export function regrasDoCupom(cupom: CupomDoCliente): string[] {
  const { tipo, desconto, valido_ate, pedido_minimo_centavos: minimo } = cupom;
  return [
    valido_ate && `Válido até ${dataParaTexto(valido_ate)}`,
    // O desconto em reais nunca paga os produtos inteiros: é a regra do banco.
    tipo === "valor" && minimo <= desconto
      ? `Pedidos acima de ${centavosParaTexto(desconto)} em produtos`
      : minimo > 0 && `Pedidos a partir de ${centavosParaTexto(minimo)} em produtos`,
    cupom.uma_vez_por_cliente && "Uma vez por cliente",
  ].filter((regra) => typeof regra === "string");
}

/** O desconto, só as regras que o cupom tem e quantas vezes foi usado. */
export function resumoDoCupom(cupom: Omit<Cupom, "id" | "codigo" | "ativo">): string {
  const { valido_ate, pedido_minimo_centavos, limite_usos, usos, publico } = cupom;
  return [
    textoDoDesconto(cupom),
    valido_ate && `até ${dataParaTexto(valido_ate)}`,
    pedido_minimo_centavos > 0 && `mínimo de ${centavosParaTexto(pedido_minimo_centavos)}`,
    limite_usos !== null
      ? `${usos} de ${limite_usos} ${limite_usos === 1 ? "uso" : "usos"}`
      : `${usos} ${usos === 1 ? "uso" : "usos"}`,
    cupom.uma_vez_por_cliente && "uma vez por cliente",
    publico !== "todos" && PUBLICOS[publico].replace("Só", "só"),
  ]
    .filter(Boolean)
    .join(", ");
}
