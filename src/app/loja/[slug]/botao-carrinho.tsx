import { ICONE_CARRINHO } from "@/componentes/icones";
import { centavosParaTexto } from "@/lib/dinheiro";

type Props = { quantidade: number; subtotal: number; aoAbrir: () => void };

/** Ao lado do menu, só onde o carrinho não aparece junto dos produtos. */
export function BotaoCarrinho({ quantidade, subtotal, aoAbrir }: Props) {
  const valor = centavosParaTexto(subtotal);
  return (
    <button
      type="button"
      // O menu procura por isto para abrir espaço (globals.css). "Longo": de R$ 100 para cima.
      data-ver-carrinho={subtotal < 10_000 ? "curto" : "longo"}
      aria-label={`Ver carrinho, ${quantidade} ${quantidade === 1 ? "item" : "itens"}, ${valor}`}
      className="fixed right-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-10 flex h-[calc(3.5rem+2px)] items-center gap-3 rounded-full bg-destaque px-3.5 text-sm font-semibold whitespace-nowrap text-white shadow-lg hover:bg-destaque-forte lg:hidden aperto:flex-col aperto:justify-center aperto:gap-0.5 aperto:px-2.5 aperto:text-[0.6875rem] aperto:leading-none"
      onClick={aoAbrir}
    >
      <span className="relative">
        {ICONE_CARRINHO}
        <span className="absolute -top-2 -right-2 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-white px-1 text-xs font-bold text-destaque">
          {quantidade}
        </span>
      </span>
      {valor}
    </button>
  );
}
