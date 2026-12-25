import { idValido } from "./cardapio";
import { conferirEscolhas, type GrupoCliente } from "./opcoes";

export const MAXIMO_LINHAS = 50;
export const MAXIMO_QUANTIDADE = 50;
export const MAXIMO_OBSERVACAO = 140;
export const REFAZER_ESCOLHAS = "Escolha as opções de novo.";
/** Só um freio contra envio abusivo: nenhum lanche chega perto disso. */
const MAXIMO_ESCOLHAS = 300;

/** Nome e preço não ficam aqui: vêm sempre do cardápio atual. */
export type ItemCarrinho = {
  produtoId: string;
  quantidade: number;
  observacao: string;
  /** Ids das opções escolhidas. */
  opcoes: string[];
};

/**
 * Copia só os quatro campos; devolve null se algum for inválido. Carrinho antigo,
 * sem opcoes, vale como se não tivesse nenhuma.
 */
export function conferirItem(valor: unknown): ItemCarrinho | null {
  if (typeof valor !== "object" || valor === null) return null;
  const {
    produtoId,
    quantidade,
    observacao,
    opcoes = [],
  } = valor as Record<string, unknown>;
  if (
    !idValido(produtoId) ||
    typeof quantidade !== "number" ||
    !Number.isInteger(quantidade) ||
    quantidade < 1 ||
    quantidade > MAXIMO_QUANTIDADE ||
    typeof observacao !== "string" ||
    observacao.length > MAXIMO_OBSERVACAO ||
    !Array.isArray(opcoes) ||
    opcoes.length > MAXIMO_ESCOLHAS ||
    !opcoes.every(idValido) ||
    new Set(opcoes).size !== opcoes.length
  ) {
    return null;
  }
  return { produtoId, quantidade, observacao, opcoes };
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

/** O mesmo pedido: produto, observação e opções iguais, em qualquer ordem. */
function mesmaLinha(a: ItemCarrinho, b: ItemCarrinho): boolean {
  return (
    a.produtoId === b.produtoId &&
    a.observacao.trim() === b.observacao.trim() &&
    a.opcoes.length === b.opcoes.length &&
    a.opcoes.every((id) => b.opcoes.includes(id))
  );
}

/** Item igual a um que já está no carrinho soma na mesma linha. */
export function adicionarItem(
  itens: ItemCarrinho[],
  novo: ItemCarrinho,
): ItemCarrinho[] {
  const observacao = novo.observacao.trim();
  const igual = itens.findIndex((item) => mesmaLinha(item, novo));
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

/** Troca a linha editada. Se ficou igual a outra linha, as duas viram uma. */
export function substituirItem(
  itens: ItemCarrinho[],
  posicao: number,
  novo: ItemCarrinho,
): ItemCarrinho[] {
  const outros = itens.filter((_, i) => i !== posicao);
  // A linha pode ter sumido, por exemplo se o pedido foi enviado em outra aba.
  if (posicao >= itens.length || outros.some((item) => mesmaLinha(item, novo))) {
    return adicionarItem(outros, novo);
  }
  return itens.map((item, i) =>
    i === posicao ? { ...novo, observacao: novo.observacao.trim() } : item,
  );
}

/** Junta cada item com o produto do cardápio atual e soma. Produto que saiu do cardápio fica de fora. */
export function montarCarrinho<
  P extends { id: string; preco_centavos: number; grupos?: GrupoCliente[] },
>(itens: ItemCarrinho[], produtos: P[]) {
  const porId = new Map(produtos.map((produto) => [produto.id, produto]));
  const linhas = itens.flatMap((item) => {
    const produto = porId.get(item.produtoId);
    if (!produto) return [];
    const { escolhas, adicional, validas } = conferirEscolhas(
      produto.grupos ?? [],
      item.opcoes,
    );
    const preco = produto.preco_centavos + adicional;
    // refazer: uma escolha esgotou, saiu do cardápio ou falta uma obrigatória.
    return [{ item, produto, escolhas, preco, refazer: !validas }];
  });
  let quantidade = 0;
  let subtotal = 0;
  for (const { item, preco } of linhas) {
    quantidade += item.quantidade;
    subtotal += item.quantidade * preco;
  }
  return { linhas, quantidade, subtotal };
}
