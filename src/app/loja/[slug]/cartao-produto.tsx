import Image from "next/image";
import type { ProdutoCliente } from "@/lib/dados-cliente";
import { centavosParaTexto } from "@/lib/dinheiro";
import { menorPreco } from "@/lib/opcoes";

const FOTO =
  "size-24 shrink-0 rounded-lg md:aspect-4/3 md:h-auto md:w-full md:rounded-none";

export function precoNaLista({ preco_centavos, grupos }: ProdutoCliente): string {
  const menor = menorPreco(preco_centavos, grupos);
  const texto = centavosParaTexto(menor);
  return menor > preco_centavos ? `A partir de ${texto}` : texto;
}

/** A foto inteira, com branco no que sobrar, ou um desenho. O tamanho vem de quem usa. */
export function FotoOuDesenho({
  src,
  ja = false,
  className,
}: {
  src: string | null;
  /** Não espera a rolagem. */
  ja?: boolean;
  className: string;
}) {
  if (src) {
    return (
      // unoptimized: a foto já foi reduzida antes do envio.
      <Image
        unoptimized
        src={src}
        alt=""
        width={480}
        height={360}
        loading={ja ? "eager" : "lazy"}
        className={`${className} bg-white object-contain`}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={`${className} flex items-center justify-center bg-stone-100 text-stone-400`}
    >
      <svg
        viewBox="0 0 24 24"
        className="size-10"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21v-7M17 14c-2 0-3-2.5-3-5.5S15.5 3 17 3s3 2.5 3 5.5-1 5.5-3 5.5" />
      </svg>
    </span>
  );
}

type Props = {
  produto: ProdutoCliente;
  /** Nos primeiros da tela: a foto não espera a rolagem. */
  fotoJa?: boolean;
  aoAbrir: () => void;
};

/** No celular, texto à esquerda e foto à direita; a partir de 768px, foto em cima. */
export function CartaoProduto({ produto, fotoJa = false, aoAbrir }: Props) {
  return (
    <button
      type="button"
      disabled={!produto.disponivel}
      onClick={aoAbrir}
      className="flex size-full flex-row-reverse gap-3 overflow-hidden rounded-xl border border-stone-200 bg-white p-3 text-left enabled:hover:border-destaque disabled:cursor-not-allowed disabled:opacity-60 md:flex-col md:gap-0 md:p-0"
    >
      <FotoOuDesenho src={produto.foto} ja={fotoJa} className={FOTO} />
      <span className="flex min-w-0 flex-1 flex-col wrap-anywhere md:w-full md:p-4">
        <span className="font-medium">{produto.nome}</span>
        {produto.descricao && (
          <span className="line-clamp-2 text-sm text-stone-600">
            {produto.descricao}
          </span>
        )}
        <span className="font-semibold md:mt-auto md:pt-2">
          {precoNaLista(produto)}
        </span>
        {!produto.disponivel && <span className="font-semibold">Esgotado</span>}
      </span>
    </button>
  );
}
