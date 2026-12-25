"use client";

import { Campo } from "@/app/painel/cardapio/campo";
import { Janela } from "@/componentes/janela";
import { MAXIMO_OBSERVACAO, type ItemCarrinho } from "@/lib/carrinho";
import { centavosParaTexto } from "@/lib/dinheiro";
import { traduzirRecusa } from "@/lib/pedido";
import { Quantidade } from "./quantidade";
import type { useCarrinho } from "./usar-carrinho";

type Props = {
  carrinho: ReturnType<typeof useCarrinho>;
  aoContinuar: () => void;
  aoFechar: () => void;
};

export function Carrinho({ carrinho, aoContinuar, aoFechar }: Props) {
  const { linhas, itens, subtotal, mudar } = carrinho;
  const esgotado = linhas.find(({ produto }) => !produto.disponivel);

  function mudarItem(posicao: number, parte: Partial<ItemCarrinho>) {
    mudar(itens.map((item, i) => (i === posicao ? { ...item, ...parte } : item)));
  }

  return (
    <Janela titulo="Seu carrinho" travada={false} aoFechar={aoFechar}>
      <div className="flex flex-col gap-4">
        {linhas.length === 0 && <p>Seu carrinho está vazio.</p>}
        <ul className="flex flex-col gap-4">
          {linhas.map(({ item, produto }, posicao) => (
            <li
              key={posicao}
              className="flex flex-col gap-2 border-b border-stone-200 pb-4"
            >
              <div className="flex justify-between gap-3 font-medium">
                <span className="min-w-0 wrap-anywhere">{produto.nome}</span>
                <span className="shrink-0">
                  {centavosParaTexto(produto.preco_centavos * item.quantidade)}
                </span>
              </div>
              {!produto.disponivel && (
                <p className="font-medium text-red-700">Esgotado</p>
              )}
              <Campo rotulo="Observação">
                {(props) => (
                  <input
                    {...props}
                    autoComplete="off"
                    placeholder="ex: sem cebola"
                    maxLength={MAXIMO_OBSERVACAO}
                    value={item.observacao}
                    onChange={(e) =>
                      mudarItem(posicao, { observacao: e.target.value })
                    }
                  />
                )}
              </Campo>
              <div className="flex items-center justify-between gap-2">
                <Quantidade
                  nome={produto.nome}
                  valor={item.quantidade}
                  aoMudar={(quantidade) => mudarItem(posicao, { quantidade })}
                />
                <button
                  type="button"
                  className="botao-leve"
                  aria-label={`Remover ${produto.nome}`}
                  onClick={() => mudar(itens.filter((_, i) => i !== posicao))}
                >
                  Remover
                </button>
              </div>
            </li>
          ))}
        </ul>
        {linhas.length > 0 && (
          <>
            <p className="flex justify-between text-lg font-bold">
              <span>Subtotal</span>
              <span>{centavosParaTexto(subtotal)}</span>
            </p>
            {esgotado && (
              <p role="alert" className="text-red-700">
                {traduzirRecusa({
                  erro: "produto_esgotado",
                  nome: esgotado.produto.nome,
                })}
              </p>
            )}
            <button
              type="button"
              className="botao"
              disabled={Boolean(esgotado)}
              onClick={aoContinuar}
            >
              Continuar
            </button>
          </>
        )}
        <button type="button" className="botao-leve" onClick={aoFechar}>
          Voltar ao cardápio
        </button>
      </div>
    </Janela>
  );
}
