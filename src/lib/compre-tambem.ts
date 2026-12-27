import type { CardapioCliente, ProdutoCliente } from "./dados-cliente";

const MAXIMO = 10;

/**
 * O que oferecer junto com um produto: um de cada uma das outras categorias por vez, na
 * ordem do cardápio, e depois os da mesma categoria. Esgotado fica de fora.
 */
export function outrosProdutos(
  categorias: CardapioCliente["categorias"],
  id: string,
): ProdutoCliente[] {
  const daMesma: ProdutoCliente[] = [];
  const dasOutras: ProdutoCliente[][] = [];
  for (const { produtos } of categorias) {
    const servem = produtos.filter((produto) => produto.disponivel && produto.id !== id);
    if (produtos.some((produto) => produto.id === id)) daMesma.push(...servem);
    else dasOutras.push(servem);
  }
  const voltas = Math.max(0, ...dasOutras.map(({ length }) => length));
  const alternados = Array.from({ length: voltas }, (_, volta) =>
    dasOutras.flatMap((produtos) => produtos.slice(volta, volta + 1)),
  );
  return [...alternados.flat(), ...daMesma].slice(0, MAXIMO);
}
