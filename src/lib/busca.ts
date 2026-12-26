import type { CardapioCliente } from "./dados-cliente";
import { semAcento } from "./slug";

const simplificar = (texto: string) => semAcento(texto).toLowerCase().trim();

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
