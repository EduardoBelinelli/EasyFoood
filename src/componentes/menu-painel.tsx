"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITENS = [
  { href: "/painel", texto: "Pedidos" },
  { href: "/painel/cardapio", texto: "Cardápio" },
  { href: "/painel/loja", texto: "Loja" },
] as const;

/** Embaixo no celular, na lateral no computador. */
export function MenuPainel() {
  const caminho = usePathname();

  return (
    <nav
      aria-label="Menu do painel"
      className="fixed inset-x-0 bottom-0 z-10 border-t border-stone-200 bg-white pb-[env(safe-area-inset-bottom)] md:sticky md:top-0 md:h-dvh md:w-56 md:shrink-0 md:border-t-0 md:border-r md:p-4"
    >
      <ul className="flex md:flex-col md:gap-1">
        {ITENS.map(({ href, texto }) => {
          const atual = caminho === href;
          return (
            <li key={href} className="flex-1">
              <Link
                href={href}
                aria-current={atual ? "page" : undefined}
                className={`flex min-h-14 items-center justify-center px-2 font-medium md:min-h-11 md:justify-start md:rounded-lg md:px-4 ${
                  atual
                    ? "bg-destaque-claro text-destaque"
                    : "text-stone-700 hover:bg-stone-100"
                }`}
              >
                {texto}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
