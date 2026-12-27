"use client";

import { usePathname } from "next/navigation";
import { BarraMenu } from "./barra-menu";
import {
  ICONE_COMANDA,
  ICONE_ETIQUETA,
  ICONE_FACHADA,
  ICONE_GRAFICO,
  ICONE_PESSOA,
  ICONE_TALHERES,
} from "./icones";

const ITENS = [
  { href: "/painel", nome: "Pedidos", icone: ICONE_COMANDA },
  { href: "/painel/dashboard", nome: "Dashboard", icone: ICONE_GRAFICO },
  { href: "/painel/cardapio", nome: "Cardápio", icone: ICONE_TALHERES },
  { href: "/painel/cupons", nome: "Cupons", icone: ICONE_ETIQUETA },
  { href: "/painel/loja", nome: "Loja", icone: ICONE_FACHADA },
  { href: "/painel/perfil", nome: "Perfil", icone: ICONE_PESSOA },
];

const DO_FUNCIONARIO = ITENS.filter(({ nome }) =>
  ["Pedidos", "Cardápio", "Perfil"].includes(nome),
);

export function MenuPainel({ funcionario = false }: { funcionario?: boolean }) {
  return (
    // Os 6 itens do dono e o nome da página não cabem juntos em tela estreita.
    <div className={funcionario ? undefined : "max-[26rem]:[--nome:0fr]"}>
      <BarraMenu
        rotulo="Menu do painel"
        itens={funcionario ? DO_FUNCIONARIO : ITENS}
        atual={usePathname()}
      />
    </div>
  );
}
