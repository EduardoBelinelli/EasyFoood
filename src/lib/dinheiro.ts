const formato = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

/** Maior valor aceito: R$ 999.999,99. Cabe com folga no integer do banco. */
const MAXIMO_CENTAVOS = 99_999_999;

/** 1250 vira "R$ 12,50". */
export function centavosParaTexto(centavos: number): string {
  // O Intl usa um espaço especial depois do R$; trocamos por um comum.
  return formato.format(centavos / 100).replace(/\u00a0/g, " ");
}

/**
 * "12,5", "12.50" e "R$ 1.234,56" viram centavos. Devolve null se não der para
 * entender. Ponto seguido de três números é milhar: "1.234" é R$ 1.234,00.
 */
export function textoParaCentavos(texto: string): number | null {
  const limpo = texto.trim().replace(/^R\$\s*/i, "");
  const milhar = /^[1-9]\d{0,2}(\.\d{3})+(,\d{1,2})?$/;
  const simples = /^\d+([.,]\d{1,2})?$/;

  let normal: string;
  if (milhar.test(limpo)) normal = limpo.replace(/\./g, "").replace(",", ".");
  else if (simples.test(limpo)) normal = limpo.replace(",", ".");
  else return null;

  // Conta com inteiros, sem passar por número quebrado.
  const [reais, fracao = ""] = normal.split(".");
  const centavos = Number(reais) * 100 + Number(fracao.padEnd(2, "0"));
  return centavos <= MAXIMO_CENTAVOS ? centavos : null;
}
