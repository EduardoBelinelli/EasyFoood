"use client";

import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Campo } from "@/app/painel/cardapio/campo";
import { FotoProduto } from "@/componentes/foto-produto";
import { Janela } from "@/componentes/janela";
import {
  MAXIMO_OBSERVACAO,
  REFAZER_ESCOLHAS,
  type ItemCarrinho,
} from "@/lib/carrinho";
import type { ProdutoCliente } from "@/lib/dados-cliente";
import { centavosParaTexto } from "@/lib/dinheiro";
import {
  conferirEscolhas,
  escolhasQueValem,
  grupoSemEscolha,
  tocarOpcao,
} from "@/lib/opcoes";
import { GrupoOpcoes } from "./grupo-opcoes";
import { Quantidade } from "./quantidade";

type Props = {
  produto: ProdutoCliente;
  /** A linha do carrinho, quando está editando. */
  item?: ItemCarrinho;
  /** Por que não dá para adicionar agora, se for o caso. */
  impedimento: string | null;
  aoSalvar: (item: ItemCarrinho) => void;
  aoFechar: () => void;
};

export function DetalhesProduto({
  produto,
  item,
  impedimento,
  aoSalvar,
  aoFechar,
}: Props) {
  const { grupos } = produto;
  const [quantidade, setQuantidade] = useState(item?.quantidade ?? 1);
  const [observacao, setObservacao] = useState(item?.observacao ?? "");
  const [escolhidas, setEscolhidas] = useState(() =>
    escolhasQueValem(grupos, item?.opcoes ?? []),
  );
  // O que não vale mais volta desmarcado, e o cliente é avisado.
  const [refazer] = useState(
    () => item !== undefined && !conferirEscolhas(grupos, item.opcoes).validas,
  );
  const [faltando, setFaltando] = useState<string | null>(null);
  const areaGrupos = useRef<HTMLDivElement>(null);
  const preco =
    produto.preco_centavos + conferirEscolhas(grupos, escolhidas).adicional;

  function salvar() {
    const grupo = grupoSemEscolha(grupos, escolhidas);
    if (!grupo) {
      aoSalvar({
        produtoId: produto.id,
        quantidade,
        observacao,
        opcoes: escolhidas,
      });
      return;
    }
    // O aviso entra na tela antes, para a rolagem parar no lugar certo.
    flushSync(() => setFaltando(grupo.id));
    const area = areaGrupos.current?.children[grupos.indexOf(grupo)];
    area?.scrollIntoView({ block: "start" });
    area
      ?.querySelector<HTMLInputElement>("input:enabled")
      ?.focus({ preventScroll: true });
  }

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
            {refazer && (
              <p role="status" className="font-medium text-red-700">
                {REFAZER_ESCOLHAS}
              </p>
            )}
            {grupos.length > 0 && (
              <div ref={areaGrupos} className="flex flex-col gap-4">
                {grupos.map((grupo) => (
                  <GrupoOpcoes
                    key={grupo.id}
                    grupo={grupo}
                    escolhidas={escolhidas}
                    faltando={faltando === grupo.id}
                    aoTocar={(id) => {
                      setEscolhidas((antes) => tocarOpcao(grupo, antes, id));
                      if (faltando === grupo.id) setFaltando(null);
                    }}
                  />
                ))}
              </div>
            )}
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
              onClick={salvar}
            >
              {item ? "Salvar" : "Adicionar"} •{" "}
              {centavosParaTexto(preco * quantidade)}
            </button>
          </>
        )}
        <button type="button" className="botao-leve" onClick={aoFechar}>
          {item ? "Voltar ao carrinho" : "Voltar ao cardápio"}
        </button>
      </div>
    </Janela>
  );
}
