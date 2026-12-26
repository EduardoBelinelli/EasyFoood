/** As cores que a loja pode usar. Os nomes são os mesmos de sql/006_visual_loja.sql. */
export const CORES = {
  vermelho: "#C81E1E",
  laranja: "#C2410C",
  mostarda: "#8A5A00",
  verde: "#166534",
  azul: "#1D4ED8",
  roxo: "#7E22CE",
  rosa: "#BE185D",
  marrom: "#78350F",
  preto: "#1C1917",
} as const;

export type Cor = keyof typeof CORES;
export const COR_PADRAO: Cor = "laranja";

export function corValida(cor: unknown): cor is Cor {
  return typeof cor === "string" && Object.hasOwn(CORES, cor);
}

export type ImagemLoja = "banner" | "logo";

/** O banner ocupa a tela toda no computador; o resto cabe no tamanho padrão. */
export const LADO_MAXIMO_BANNER = 1600;
