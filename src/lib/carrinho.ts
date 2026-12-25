import { idValido } from "./cardapio";

export const MAXIMO_LINHAS = 50;
export const MAXIMO_QUANTIDADE = 50;
export const MAXIMO_OBSERVACAO = 140;

/** Nome e preço não ficam aqui: vêm sempre do cardápio atual. */
export type ItemCarrinho = {
  produtoId: string;
  quantidade: number;
  observacao: string;
};

/** Copia só os três campos; devolve null se algum for inválido. */
export function conferirItem(valor: unknown): ItemCarrinho | null {
  if (typeof valor !== "object" || valor === null) return null;
  const { produtoId, quantidade, observacao } = valor as Record<string, unknown>;
  if (
    !idValido(produtoId) ||
    typeof quantidade !== "number" ||
    !Number.isInteger(quantidade) ||
    quantidade < 1 ||
    quantidade > MAXIMO_QUANTIDADE ||
    typeof observacao !== "string" ||
    observacao.length > MAXIMO_OBSERVACAO
  ) {
    return null;
  }
  return { produtoId, quantidade, observacao };
}

/** Lê o que estava guardado no navegador, deixando de fora o que for inválido. */
export function lerCarrinho(guardado: string | null): ItemCarrinho[] {
  if (!guardado) return [];
  try {
    const lista: unknown = JSON.parse(guardado);
    if (!Array.isArray(lista)) return [];
    return lista
      .map(conferirItem)
      .filter((item) => item !== null)
      .slice(0, MAXIMO_LINHAS);
  } catch {
    return [];
  }
}

/** Mesmo produto com a mesma observação soma na mesma linha. */
export function adicionarItem(
  itens: ItemCarrinho[],
  novo: ItemCarrinho,
): ItemCarrinho[] {
  const observacao = novo.observacao.trim();
  const igual = itens.findIndex(
    (item) =>
      item.produtoId === novo.produtoId && item.observacao.trim() === observacao,
  );
  if (igual < 0) return [...itens, { ...novo, observacao }];
  return itens.map((item, posicao) =>
    posicao === igual
      ? {
          ...item,
          quantidade: Math.min(
            MAXIMO_QUANTIDADE,
            item.quantidade + novo.quantidade,
          ),
        }
      : item,
  );
}

/** Junta cada item com o produto do cardápio atual e soma. Produto que saiu do cardápio fica de fora. */
export function montarCarrinho<P extends { id: string; preco_centavos: number }>(
  itens: ItemCarrinho[],
  produtos: P[],
) {
  const porId = new Map(produtos.map((produto) => [produto.id, produto]));
  const linhas = itens.flatMap((item) => {
    const produto = porId.get(item.produtoId);
    return produto ? [{ item, produto }] : [];
  });
  let quantidade = 0;
  let subtotal = 0;
  for (const { item, produto } of linhas) {
    quantidade += item.quantidade;
    subtotal += item.quantidade * produto.preco_centavos;
  }
  return { linhas, quantidade, subtotal };
}
