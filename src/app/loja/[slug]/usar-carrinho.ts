"use client";

import { useMemo, useSyncExternalStore } from "react";
import { lerCarrinho, montarCarrinho, type ItemCarrinho } from "@/lib/carrinho";
import type { ProdutoCliente } from "@/lib/dados-cliente";
import { guardar, ler, ouvir } from "@/lib/guardado";

export const chaveDoCarrinho = (slug: string) => `carrinho:${slug}`;

/** Carrinho guardado no navegador, um por loja, com os preços do cardápio atual. */
export function useCarrinho(slug: string, produtos: ProdutoCliente[]) {
  const chave = chaveDoCarrinho(slug);
  const guardado = useSyncExternalStore(
    ouvir,
    () => ler(chave),
    () => null,
  );
  const carrinho = useMemo(
    () => montarCarrinho(lerCarrinho(guardado), produtos),
    [guardado, produtos],
  );
  return {
    ...carrinho,
    itens: carrinho.linhas.map(({ item }) => item),
    mudar: (itens: ItemCarrinho[]) => guardar(chave, itens),
  };
}
