"use client";

import { useEffect, useRef, useState } from "react";
import { Campo } from "@/app/painel/cardapio/campo";
import type { useCupom } from "./usar-cupom";

/** O campo de cupom do carrinho. */
export function CupomDoPedido({ cupom }: { cupom: ReturnType<typeof useCupom> }) {
  const { codigo, conferindo, espera, recusa } = cupom;
  // Null enquanto a pessoa não abre o campo nem mexe nele.
  const [digitado, setDigitado] = useState<string | null>(null);
  const area = useRef<HTMLDivElement>(null);
  const usando = useRef(false);
  const aberto = digitado !== null || recusa !== null;
  const valor = digitado ?? recusa?.codigo ?? "";

  // O botão ou o campo que a pessoa estava usando sumiu: o foco vai para o que entrou no
  // lugar. O carrinho já abre com a página no computador, então nada mais move o foco.
  useEffect(() => {
    if (!usando.current) return;
    if (document.activeElement === document.body) {
      area.current
        ?.querySelector<HTMLElement>("input, button")
        ?.focus({ preventScroll: true });
    }
    usando.current = conferindo; // a resposta ainda pode trocar o que está na tela
  }, [aberto, codigo, conferindo]);

  function aplicar() {
    usando.current = true;
    setDigitado(null);
    cupom.aplicar(valor);
  }

  return (
    <div ref={area}>
      {codigo ? (
        <div className="flex items-center justify-between gap-2">
          <p role="status" className="min-w-0 wrap-anywhere">
            {conferindo ? (
              "Conferindo o cupom..."
            ) : espera ? (
              <>
                <span className="font-medium">Cupom {codigo}</span>
                <span className="block">{espera}</span>
              </>
            ) : (
              <span className="font-medium text-green-800">Cupom {codigo} aplicado</span>
            )}
          </p>
          <button
            type="button"
            className="botao-leve"
            aria-label={`Remover o cupom ${codigo}`}
            onClick={() => {
              usando.current = true;
              cupom.tirar();
            }}
          >
            Remover
          </button>
        </div>
      ) : aberto ? (
        <Campo rotulo="Código do cupom" erro={recusa?.erro}>
          {(props) => (
            <div className="flex gap-2">
              <input
                {...props}
                className={`${props.className} uppercase`}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                enterKeyHint="done"
                value={valor}
                onChange={(e) => setDigitado(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  // Sem isto, o mesmo Enter apertaria o Remover, que recebe o foco.
                  e.preventDefault();
                  aplicar();
                }}
              />
              <button
                type="button"
                className="botao-leve shrink-0 border border-stone-400"
                onClick={aplicar}
              >
                Aplicar
              </button>
            </div>
          )}
        </Campo>
      ) : (
        <button
          type="button"
          className="botao-leve border border-stone-300"
          onClick={() => {
            usando.current = true;
            setDigitado("");
          }}
        >
          Adicionar cupom
        </button>
      )}
    </div>
  );
}
