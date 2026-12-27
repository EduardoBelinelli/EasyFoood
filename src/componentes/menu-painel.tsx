"use client";

import { usePathname } from "next/navigation";
import { BarraMenu } from "./barra-menu";
import {
  ICONE_COMANDA,
  ICONE_ETIQUETA,
  ICONE_FACHADA,
  ICONE_GRAFICO,
  ICONE_TALHERES,
} from "./icones";

const ITENS = [
  { href: "/painel", nome: "Pedidos", icone: ICONE_COMANDA },
  { href: "/painel/dashboard", nome: "Dashboard", icone: ICONE_GRAFICO },
  { href: "/painel/cardapio", nome: "Cardápio", icone: ICONE_TALHERES },
  { href: "/painel/cupons", nome: "Cupons", icone: ICONE_ETIQUETA },
  { href: "/painel/loja", nome: "Loja", icone: ICONE_FACHADA },
];

const DO_FUNCIONARIO = ITENS.filter(({ nome }) =>
  ["Pedidos", "Cardápio"].includes(nome),
);

export function MenuPainel({ funcionario = false }: { funcionario?: boolean }) {
  return (
    // Os 5 itens do dono e o nome da página não cabem juntos em tela estreita.
    <div className={funcionario ? undefined : "max-[22.5rem]:[--nome:0fr]"}>
      <BarraMenu
        rotulo="Menu do painel"
        itens={funcionario ? DO_FUNCIONARIO : ITENS}
        atual={usePathname()}
      />
    </div>
  );
}
