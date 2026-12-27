"use client";

import { EscolhasItem } from "@/componentes/escolhas-item";
import { REFAZER_ESCOLHAS, type ItemCarrinho } from "@/lib/carrinho";
import { centavosParaTexto } from "@/lib/dinheiro";
import { traduzirRecusa } from "@/lib/pedido";
import { avisoFora } from "@/lib/pedir-de-novo";
import { FotoOuDesenho } from "./cartao-produto";
import { CupomDoPedido } from "./cupom-do-pedido";
import { Quantidade } from "./quantidade";
import type { useCarrinho } from "./usar-carrinho";
import type { useCupom } from "./usar-cupom";

type Props = {
  carrinho: ReturnType<typeof useCarrinho>;
  cupom: ReturnType<typeof useCupom>;
  /** Produtos de "Pedir de novo" que saíram do cardápio. */
  fora?: string[];
  /** Por que não dá para continuar agora, se for o caso. */
  impedimento?: string | null;
  aoEditar: (posicao: number) => void;
  aoContinuar: () => void;
  /** Só na janela: ao lado dos produtos, não há o que fechar. */
  aoFechar?: () => void;
};

/** O conteúdo do carrinho, igual na janela e ao lado dos produtos. */
export function Carrinho({
  carrinho,
  cupom,
  fora = [],
  impedimento,
  aoEditar,
  aoContinuar,
  aoFechar,
}: Props) {
  const { linhas, itens, subtotal, mudar } = carrinho;
  const esgotado = linhas.find(({ produto }) => !produto.disponivel);
  const impedido = Boolean(esgotado) || linhas.some(({ refazer }) => refazer);

  function mudarItem(posicao: number, parte: Partial<ItemCarrinho>) {
    mudar(itens.map((item, i) => (i === posicao ? { ...item, ...parte } : item)));
  }

  return (
    <div className="flex flex-col gap-4">
      {fora.length > 0 && (
        <div role="status" className="font-medium text-red-700 wrap-anywhere">
          {fora.map((nome) => (
            <p key={nome}>{avisoFora(nome)}</p>
          ))}
        </div>
      )}
      {linhas.length === 0 && <p>Seu carrinho está vazio.</p>}
      <ul className="flex flex-col gap-4">
        {linhas.map(({ item, produto, escolhas, preco, refazer }, posicao) => (
          <li
            key={posicao}
            className="flex flex-col gap-2 border-b border-stone-200 pb-4"
          >
            <div className="flex gap-3 font-medium">
              <FotoOuDesenho
                src={produto.foto}
                className="size-16 shrink-0 rounded-lg"
              />
              <span className="min-w-0 flex-1 wrap-anywhere">
                {produto.nome}
                <EscolhasItem escolhas={escolhas} />
              </span>
              <span className="shrink-0">
                {centavosParaTexto(preco * item.quantidade)}
              </span>
            </div>
            {!produto.disponivel ? (
              <p className="font-medium text-red-700">Esgotado</p>
            ) : (
              refazer && (
                <p role="alert" className="font-medium text-red-700">
                  {REFAZER_ESCOLHAS}
                </p>
              )
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Quantidade
                nome={produto.nome}
                valor={item.quantidade}
                aoMudar={(quantidade) => mudarItem(posicao, { quantidade })}
              />
              <div className="flex">
                <button
                  type="button"
                  className="botao-leve disabled:opacity-40"
                  aria-label={`Editar ${produto.nome}`}
                  disabled={!produto.disponivel}
                  onClick={() => aoEditar(posicao)}
                >
                  Editar
                </button>
                <button
                  type="button"
                  className="botao-leve"
                  aria-label={`Remover ${produto.nome}`}
                  onClick={() => mudar(itens.filter((_, i) => i !== posicao))}
                >
                  Remover
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      {linhas.length > 0 && (
        <>
          <CupomDoPedido cupom={cupom} />
          <div className="flex flex-col gap-1 *:flex *:justify-between *:last:text-lg *:last:font-bold">
            <p>
              <span>Subtotal</span>
              <span>{centavosParaTexto(subtotal)}</span>
            </p>
            {cupom.comDesconto && (
              <>
                <p>
                  <span>Desconto</span>
                  <span>
                    {cupom.conferindo
                      ? "Conferindo..."
                      : centavosParaTexto(-cupom.desconto)}
                  </span>
                </p>
                <p>
                  <span>Total dos produtos</span>
                  <span>{centavosParaTexto(subtotal - cupom.desconto)}</span>
                </p>
              </>
            )}
          </div>
          {esgotado && (
            <p role="alert" className="text-red-700">
              {traduzirRecusa({
                erro: "produto_esgotado",
                nome: esgotado.produto.nome,
              })}
            </p>
          )}
          {impedimento && <p className="font-medium">{impedimento}</p>}
          <button
            type="button"
            className="botao"
            disabled={impedido || Boolean(impedimento)}
            onClick={aoContinuar}
          >
            Continuar
          </button>
        </>
      )}
      {aoFechar && (
        <button type="button" className="botao-leve" onClick={aoFechar}>
          Voltar ao cardápio
        </button>
      )}
    </div>
  );
}
