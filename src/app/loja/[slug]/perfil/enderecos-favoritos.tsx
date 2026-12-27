"use client";

import { useAcao } from "@/app/painel/cardapio/usar-acao";
import { useConfirmacao } from "@/componentes/confirmacao";
import type { EnderecoFavorito } from "@/lib/conta-cliente";
import { removerEndereco } from "../acoes-conta";
import { TextoEndereco } from "../texto-endereco";

type Props = { slug: string; enderecos: EnderecoFavorito[] };

export function EnderecosFavoritos({ slug, enderecos }: Props) {
  const { erro, salvando, executar } = useAcao();
  const { perguntar, confirmacao } = useConfirmacao();

  return (
    <section className="cartao flex flex-col gap-2">
      <h2 className="text-lg font-bold">Endereços favoritos</h2>
      {enderecos.length === 0 ? (
        <p className="text-stone-600">
          Nenhum endereço salvo. Ao finalizar um pedido, marque Favoritar este endereço.
        </p>
      ) : (
        <ul>
          {enderecos.map((endereco) => (
            <li
              key={endereco.id}
              className="flex items-center justify-between gap-3 border-t border-stone-200 py-2"
            >
              <p className="min-w-0 wrap-anywhere">
                <TextoEndereco endereco={endereco} />
              </p>
              <button
                type="button"
                className="botao-leve shrink-0"
                aria-label={`Remover ${endereco.rua}, ${endereco.numero}`}
                disabled={salvando}
                onClick={() =>
                  perguntar({
                    titulo: "Remover este endereço?",
                    acao: "Remover",
                    aoConfirmar: () =>
                      executar(() => removerEndereco(slug, endereco.id)),
                  })
                }
              >
                Remover
              </button>
            </li>
          ))}
        </ul>
      )}
      {erro && (
        <p role="alert" className="text-sm text-red-700">
          {erro}
        </p>
      )}
      {confirmacao}
    </section>
  );
}
