"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Campo } from "@/app/painel/cardapio/campo";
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
    <Janela
      titulo={produto.nome}
      travada={false}
      aoFechar={aoFechar}
      cheia={
        produto.foto
          ? "md:min-h-[min(32rem,calc(var(--altura,100dvh)*0.9))] md:max-w-[900px] md:pl-[min(50%-2rem,450px)]"
          : "md:max-w-lg"
      }
    >
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-stone-200 py-1 pr-1 pl-4">
        <h2 className="font-semibold">Detalhes do produto</h2>
        <button
          type="button"
          aria-label="Fechar"
          className="flex size-11 items-center justify-center rounded-lg hover:bg-stone-100"
          onClick={aoFechar}
        >
          <svg
            aria-hidden
            viewBox="0 0 24 24"
            className="size-6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>

      {/* Sem "relative" aqui: a partir de 768px, a foto se prende à janela, e não
          a esta parte. Por isso ela fica parada ao lado enquanto o resto rola. */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {produto.foto && (
          // unoptimized: a foto já foi reduzida antes do envio.
          <Image
            unoptimized
            src={produto.foto}
            alt=""
            width={1200}
            height={1200}
            loading="eager"
            className="h-[40dvh] w-full bg-white object-contain md:absolute md:inset-y-0 md:left-0 md:h-full md:w-1/2 md:p-4"
          />
        )}
        <div className="relative flex flex-col gap-4 p-4">
          <h3 className="text-xl font-bold wrap-anywhere">{produto.nome}</h3>
          {produto.descricao && (
            <p className="wrap-anywhere whitespace-pre-line text-stone-600">
              {produto.descricao}
            </p>
          )}
          <p className="text-lg font-semibold">
            {centavosParaTexto(produto.preco_centavos)}
          </p>
          {!impedimento && (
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
            </>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 border-t border-stone-200 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {impedimento ? (
          <p role="status" className="flex min-h-11 items-center px-1 font-medium">
            {impedimento}
          </p>
        ) : (
          <>
            <Quantidade
              nome={produto.nome}
              valor={quantidade}
              aoMudar={setQuantidade}
            />
            <button
              type="button"
              className="botao min-w-0 flex-1 flex-wrap justify-between gap-x-2 px-4"
              onClick={salvar}
            >
              <span>{item ? "Salvar" : "Adicionar"}</span>
              <span className="whitespace-nowrap">
                {centavosParaTexto(preco * quantidade)}
              </span>
            </button>
          </>
        )}
      </div>
    </Janela>
  );
}
