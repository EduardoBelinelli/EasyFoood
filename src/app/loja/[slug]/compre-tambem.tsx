import type { ProdutoCliente } from "@/lib/dados-cliente";
import { FotoOuDesenho, precoNaLista } from "./cartao-produto";

type Props = {
  produtos: ProdutoCliente[];
  aoAbrir: (produto: ProdutoCliente) => void;
};

/** Carrossel no fim dos detalhes do produto. */
export function CompreTambem({ produtos, aoAbrir }: Props) {
  return (
    <section
      aria-labelledby="titulo-compre-tambem"
      className="border-t border-stone-200 py-4"
    >
      <h3 id="titulo-compre-tambem" className="px-4 text-lg font-bold">
        Compre também
      </h3>
      {/* py-2: lugar para o contorno do foco, que a rolagem cortaria. */}
      <ul className="flex scroll-px-4 gap-3 overflow-x-auto overscroll-x-contain px-4 py-2">
        {produtos.map((produto) => (
          <li
            key={produto.id}
            // Cabem 2 itens e meio (4 e meio na tela larga): a metade mostra que há mais.
            className="w-[calc((100%-0.5rem)/2.5)] shrink-0 sm:w-[calc((100%-2rem)/4.5)]"
          >
            <button
              type="button"
              className="flex size-full flex-col overflow-hidden rounded-xl border border-stone-200 bg-white text-left hover:border-destaque"
              onClick={() => aoAbrir(produto)}
              // Pelo teclado, nem todo navegador mostra inteiro o item que estava pela metade.
              onFocus={({ currentTarget }) => {
                if (currentTarget.matches(":focus-visible")) {
                  currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" });
                }
              }}
            >
              <FotoOuDesenho src={produto.foto} className="aspect-square w-full" />
              <span className="flex w-full flex-1 flex-col p-2 text-sm wrap-anywhere">
                <span className="line-clamp-2 font-medium">{produto.nome}</span>
                <span className="mt-auto pt-1 font-semibold">
                  {/* O "R$" não se separa do valor na quebra de linha. */}
                  {precoNaLista(produto).replace("R$ ", "R$\u00a0")}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
