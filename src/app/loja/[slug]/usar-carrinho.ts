"use client";

import { useMemo, useSyncExternalStore } from "react";
import { lerCarrinho, montarCarrinho, type ItemCarrinho } from "@/lib/carrinho";
import type { ProdutoCliente } from "@/lib/dados-cliente";

// Cópia do que foi guardado nesta aba: mantém o carrinho funcionando mesmo se o
// navegador não deixar gravar.
const nestaAba = new Map<string, string>();
const ouvintes = new Set<() => void>();

function ler(chave: string): string | null {
  const copia = nestaAba.get(chave);
  if (copia !== undefined) return copia;
  try {
    return localStorage.getItem(chave);
  } catch {
    return null;
  }
}

function guardar(chave: string, itens: ItemCarrinho[]) {
  const texto = JSON.stringify(itens);
  nestaAba.set(chave, texto);
  try {
    localStorage.setItem(chave, texto);
  } catch {
    // Fica só nesta aba.
  }
  ouvintes.forEach((avisar) => avisar());
}

function ouvir(avisar: () => void) {
  function mudouEmOutraAba(evento: StorageEvent) {
    if (evento.key) nestaAba.delete(evento.key);
    else nestaAba.clear();
    avisar();
  }
  ouvintes.add(avisar);
  window.addEventListener("storage", mudouEmOutraAba);
  return () => {
    ouvintes.delete(avisar);
    window.removeEventListener("storage", mudouEmOutraAba);
  };
}

/** Carrinho guardado no navegador, um por loja, com os preços do cardápio atual. */
export function useCarrinho(slug: string, produtos: ProdutoCliente[]) {
  const chave = `carrinho:${slug}`;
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
