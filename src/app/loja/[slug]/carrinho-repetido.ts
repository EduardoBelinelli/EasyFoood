// "Pedir de novo" e "Usar cupom" acontecem em outra tela: aqui fica o recado para a loja
// abrir o carrinho e avisar o que ficou de fora. Vale só para a próxima abertura.
const recados = new Map<string, string[]>();

export function deixarParaAbrir(slug: string, fora: string[]) {
  recados.set(slug, fora);
}

/** Nomes do que ficou de fora; undefined se não há recado. */
export const recadoParaAbrir = (slug: string) => recados.get(slug);

export const apagarRecado = (slug: string) => {
  recados.delete(slug);
};
