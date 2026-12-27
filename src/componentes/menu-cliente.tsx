"use client";

import { usePathname } from "next/navigation";
import { BarraMenu } from "./barra-menu";
import {
  ICONE_COMANDA,
  ICONE_ETIQUETA,
  ICONE_PESSOA,
  ICONE_TALHERES,
} from "./icones";

/** Na loja e na tela do pedido, que conta como "Meus pedidos". */
export function MenuCliente({ slug }: { slug: string }) {
  const cardapio = `/loja/${slug}`;
  const cupons = `${cardapio}/cupons`;
  const pedidos = `${cardapio}/pedidos`;
  const perfil = `${cardapio}/perfil`;
  const caminho = usePathname();
  return (
    // No centro ou, com o botão do carrinho na tela, à esquerda (globals.css).
    <div className="lugar-do-menu">
      <BarraMenu
        rotulo="Menu da loja"
        itens={[
          { href: cardapio, nome: "Cardápio", icone: ICONE_TALHERES },
          { href: cupons, nome: "Cupons", icone: ICONE_ETIQUETA },
          { href: pedidos, nome: "Meus pedidos", icone: ICONE_COMANDA },
          { href: perfil, nome: "Perfil", icone: ICONE_PESSOA },
        ]}
        atual={[cardapio, cupons, perfil].includes(caminho) ? caminho : pedidos}
        lugar="pointer-events-auto col-start-2 min-w-0"
      />
    </div>
  );
}
