"use client";

import { useState, type ReactNode } from "react";

type Props = { produtos: ReactNode; grupos: ReactNode };

export function Abas({ produtos, grupos }: Props) {
  const [aberta, setAberta] = useState("produtos");
  const abas = [
    { id: "produtos", nome: "Produtos", conteudo: produtos },
    { id: "grupos", nome: "Adicionais e opções", conteudo: grupos },
  ];

  return (
    <>
      <div
        role="tablist"
        aria-label="Partes do cardápio"
        className="mb-6 flex border-b border-stone-300"
      >
        {abas.map(({ id, nome }) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`aba-${id}`}
            aria-selected={aberta === id}
            aria-controls={`painel-${id}`}
            onClick={() => setAberta(id)}
            className="-mb-px min-h-11 border-b-2 border-transparent px-4 font-medium text-stone-700 aria-selected:border-destaque aria-selected:text-destaque"
          >
            {nome}
          </button>
        ))}
      </div>
      {abas.map(({ id, conteudo }) => (
        <div
          key={id}
          role="tabpanel"
          id={`painel-${id}`}
          aria-labelledby={`aba-${id}`}
          hidden={aberta !== id}
        >
          {conteudo}
        </div>
      ))}
    </>
  );
}
