"use client";

import { useState } from "react";
import { Campo } from "@/app/painel/cardapio/campo";
import { FotoProduto } from "@/componentes/foto-produto";
import { Janela } from "@/componentes/janela";
import { MAXIMO_OBSERVACAO, type ItemCarrinho } from "@/lib/carrinho";
import type { ProdutoCliente } from "@/lib/dados-cliente";
import { centavosParaTexto } from "@/lib/dinheiro";
import { Quantidade } from "./quantidade";

type Props = {
  produto: ProdutoCliente;
  /** Por que não dá para adicionar agora, se for o caso. */
  impedimento: string | null;
  aoAdicionar: (item: ItemCarrinho) => void;
  aoFechar: () => void;
};

export function DetalhesProduto({
  produto,
  impedimento,
  aoAdicionar,
  aoFechar,
}: Props) {
  const [quantidade, setQuantidade] = useState(1);
  const [observacao, setObservacao] = useState("");

  return (
    <Janela titulo={produto.nome} travada={false} aoFechar={aoFechar}>
      <div className="flex flex-col gap-4">
        {produto.foto && <FotoProduto src={produto.foto} lado={200} />}
        {produto.descricao && (
          <p className="wrap-anywhere whitespace-pre-line text-stone-600">
            {produto.descricao}
          </p>
        )}
        <p className="font-semibold">{centavosParaTexto(produto.preco_centavos)}</p>
        {impedimento ? (
          <p role="status" className="font-medium">
            {impedimento}
          </p>
        ) : (
          <>
            <Campo rotulo="Alguma observação?">
              {(props) => (
                <input
                  {...props}
                  autoComplete="off"
                  placeholder="ex: sem cebola"
                  maxLength={MAXIMO_OBSERVACAO}
                  value={observacao}
                  onChange={(e) => setObservacao(e.target.value)}
                />
              )}
            </Campo>
            <Quantidade
              nome={produto.nome}
              valor={quantidade}
              aoMudar={setQuantidade}
            />
            <button
              type="button"
              className="botao"
              onClick={() =>
                aoAdicionar({ produtoId: produto.id, quantidade, observacao })
              }
            >
              Adicionar • {centavosParaTexto(produto.preco_centavos * quantidade)}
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
