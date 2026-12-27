import type { CardapioCliente } from "./dados-cliente";
import { semAcento } from "./slug";

/** O que a lista mostra: uma busca ou uma categoria (pelo id), nunca as duas. */
export type Filtro = { busca: string } | { categoria: string };

export const TODOS: Filtro = { busca: "" };

/** Null em "Todos", ou se a categoria marcada saiu do cardápio. */
export function categoriaMarcada(
  categorias: CardapioCliente["categorias"],
  filtro: Filtro,
): string | null {
  if (!("categoria" in filtro)) return null;
  return categorias.find(({ id }) => id === filtro.categoria)?.id ?? null;
}

export function filtrarCardapio(
  categorias: CardapioCliente["categorias"],
  filtro: Filtro,
): CardapioCliente["categorias"] {
  if ("busca" in filtro) return filtrarCategorias(categorias, filtro.busca);
  const marcada = categoriaMarcada(categorias, filtro);
  return marcada ? categorias.filter(({ id }) => id === marcada) : categorias;
}

export const simplificar = (texto: string) => semAcento(texto).toLowerCase().trim();

/** Procura no nome e na descrição, e deixa de fora a categoria sem resultado. */
export function filtrarCategorias(
  categorias: CardapioCliente["categorias"],
  busca: string,
): CardapioCliente["categorias"] {
  const procurado = simplificar(busca);
  if (!procurado) return categorias;
  return categorias
    .map((categoria) => ({
      ...categoria,
      produtos: categoria.produtos.filter(
        ({ nome, descricao }) =>
          simplificar(nome).includes(procurado) ||
          simplificar(descricao).includes(procurado),
      ),
    }))
    .filter(({ produtos }) => produtos.length > 0);
}
