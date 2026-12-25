"use client";

import { useState, useSyncExternalStore } from "react";

const semMudancas = () => () => {};

export function LinkCardapio({ slug }: { slug: string }) {
  // O começo do endereço só é conhecido no navegador.
  const origem = useSyncExternalStore(
    semMudancas,
    () => window.location.origin,
    () => "",
  );
  const [aviso, setAviso] = useState("");
  const link = `${origem}/loja/${slug}`;

  async function copiar() {
    try {
      await navigator.clipboard.writeText(link);
      setAviso("Link copiado");
    } catch {
      setAviso("Não consegui copiar. Selecione o link acima e copie.");
    }
  }

  return (
    <section className="cartao mb-6 flex flex-col items-start gap-2">
      <h2 className="font-medium">Link do cardápio</h2>
      <p className="wrap-anywhere text-stone-600">{link}</p>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="botao" onClick={copiar}>
          Copiar link
        </button>
        <p role="status" className="font-medium">
          {aviso}
        </p>
      </div>
    </section>
  );
}
