"use client";

import { useSyncExternalStore } from "react";

// O mesmo ponto do "lg:" do Tailwind, que mostra o carrinho ao lado.
const TELA_LARGA = "(min-width: 64rem)";

function ouvir(avisar: () => void) {
  const consulta = window.matchMedia(TELA_LARGA);
  consulta.addEventListener("change", avisar);
  return () => consulta.removeEventListener("change", avisar);
}

/** Verdadeiro quando o carrinho cabe ao lado dos produtos. */
export function useTelaLarga(): boolean {
  return useSyncExternalStore(
    ouvir,
    () => window.matchMedia(TELA_LARGA).matches,
    () => false,
  );
}
