"use client";

import Link from "next/link";
import { startTransition, useOptimistic, type ReactNode } from "react";

type Props = {
  /** Para leitor de tela. */
  rotulo: string;
  itens: { href: string; nome: string; icone: ReactNode }[];
  /** O href do item da página aberta. */
  atual: string;
  /** Classes de posição, para quem não a quer no centro. */
  lugar?: string;
};

// O "right" conta a barra de rolagem: a pílula não anda quando uma janela a esconde.
const NO_CENTRO =
  "fixed right-[calc(100%-100vw)] bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-0 z-10 mx-auto w-fit max-w-[calc(100vw-1.5rem)]";

/**
 * Pílula escura presa embaixo. Fica no layout: remontada, ela não anima. O que vai no
 * fim da página, ou logo acima dela, usa "barra" (globals.css) como distância.
 */
export function BarraMenu({ rotulo, itens, atual, lugar = NO_CENTRO }: Props) {
  // Muda já no toque. Quando a navegação termina, ou falha, volta a valer "atual".
  const [aberto, setAberto] = useOptimistic(atual);

  return (
    <nav
      aria-label={rotulo}
      className={`${lugar} rounded-full border border-[#333] bg-[#181818] p-1.5 shadow-lg`}
    >
      <ul className="flex gap-0.5">
        {itens.map(({ href, nome, icone }) => {
          const destacado = href === aberto;
          return (
            <li key={href} className={destacado ? "min-w-0" : "shrink-0"}>
              <Link
                href={href}
                title={destacado ? undefined : nome}
                aria-current={destacado ? "page" : undefined}
                onNavigate={() => startTransition(() => setAberto(href))}
                className={`grid h-11 items-center overflow-hidden rounded-full transition-[grid-template-columns,background-color,color] duration-300 ease-in-out focus-visible:outline-offset-0 focus-visible:outline-white motion-reduce:transition-none ${
                  destacado
                    ? "grid-cols-[2.75rem_var(--nome,1fr)] bg-[#3a3a3a] text-white"
                    : "grid-cols-[2.75rem_0fr] text-stone-300 hover:text-white"
                }`}
              >
                <span className="justify-self-center">{icone}</span>
                {/* Fechado, o nome fica fora do recorte, mas o leitor de tela o lê. */}
                <span className="min-w-0">
                  <span className="pr-4 text-sm font-semibold whitespace-nowrap">
                    {nome}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
