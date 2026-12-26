"use client";

import { usePathname } from "next/navigation";
import { BarraMenu } from "./barra-menu";
import { ICONE_COMANDA, ICONE_FACHADA, ICONE_TALHERES } from "./icones";

const ITENS = [
  { href: "/painel", nome: "Pedidos", icone: ICONE_COMANDA },
  { href: "/painel/cardapio", nome: "Cardápio", icone: ICONE_TALHERES },
  { href: "/painel/loja", nome: "Loja", icone: ICONE_FACHADA },
];

export function MenuPainel() {
  return <BarraMenu rotulo="Menu do painel" itens={ITENS} atual={usePathname()} />;
}
