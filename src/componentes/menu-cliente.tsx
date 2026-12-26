"use client";

import { usePathname } from "next/navigation";
import { BarraMenu } from "./barra-menu";
import { ICONE_COMANDA, ICONE_TALHERES } from "./icones";

/** Na loja e na tela do pedido, que conta como "Meus pedidos". */
export function MenuCliente({ slug }: { slug: string }) {
  const cardapio = `/loja/${slug}`;
  const pedidos = `${cardapio}/pedidos`;
  return (
    <BarraMenu
      rotulo="Menu da loja"
      itens={[
        { href: cardapio, nome: "Cardápio", icone: ICONE_TALHERES },
        { href: pedidos, nome: "Meus pedidos", icone: ICONE_COMANDA },
      ]}
      atual={usePathname() === cardapio ? cardapio : pedidos}
    />
  );
}
