"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Campo } from "@/app/painel/cardapio/campo";
import { ERRO_CUPOM, traduzirRecusa } from "@/lib/pedido";
import { conferirCupom, type RespostaCupom } from "./acoes";

export type CupomNoPedido = {
  codigo: string;
  /** Vem do banco. */
  desconto: number;
  /** Os produtos somavam isto na conferência. Vazio: ainda não conferido. */
  subtotal?: number;
};

type Props = {
  slug: string;
  cupom?: CupomNoPedido;
  subtotal: number;
  telefone: string;
  travado: boolean;
  /** Sem valor, tira o cupom. */
  aoMudar: (cupom?: CupomNoPedido) => void;
};

/**
 * O cupom entra sem conferir, e o efeito pergunta ao servidor. É o mesmo caminho quando
 * o carrinho muda: a conferência antiga deixa de valer.
 */
export function CupomDoPedido({
  slug,
  cupom,
  subtotal,
  telefone,
  travado,
  aoMudar,
}: Props) {
  const [aberto, setAberto] = useState(false);
  const [digitado, setDigitado] = useState("");
  const [erro, setErro] = useState("");
  const area = useRef<HTMLFieldSetElement>(null);
  const codigo = cupom?.codigo;
  const conferindo = cupom !== undefined && cupom.subtotal !== subtotal;

  const perguntar = useEffectEvent((codigo: string) =>
    conferirCupom(slug, codigo, subtotal, telefone),
  );
  const responder = useEffectEvent((resposta: RespostaCupom) => {
    if (resposta.ok) {
      aoMudar({ codigo: resposta.codigo, desconto: resposta.desconto, subtotal });
    } else {
      aoMudar(undefined);
      setDigitado(codigo ?? "");
      setErro(resposta.erro);
    }
    setAberto(!resposta.ok);
  });

  useEffect(() => {
    if (!conferindo || codigo === undefined) return;
    let vale = true; // falso se o carrinho mudou antes de a resposta chegar
    perguntar(codigo)
      .catch((): RespostaCupom => ({ ok: false, erro: ERRO_CUPOM }))
      .then((resposta) => {
        if (vale) responder(resposta);
      });
    return () => {
      vale = false;
    };
  }, [conferindo, codigo, subtotal]);

  // O botão ou o campo que estava com o foco sumiu: vai para o que entrou no lugar.
  useEffect(() => {
    if (document.activeElement === document.body) {
      area.current?.querySelector<HTMLElement>("input, button")?.focus();
    }
  }, [aberto, codigo, conferindo]);

  function aplicar() {
    const novo = digitado.trim().toUpperCase();
    setErro(novo ? "" : traduzirRecusa({ erro: "cupom_invalido" }));
    if (novo) aoMudar({ codigo: novo, desconto: 0 });
  }

  function abrir() {
    setDigitado("");
    setErro("");
    setAberto(true);
  }

  return (
    <fieldset ref={area} disabled={travado} className="min-w-0">
      {conferindo ? (
        <p role="status" className="flex min-h-11 items-center">
          Conferindo o cupom...
        </p>
      ) : cupom ? (
        <div className="flex items-center justify-between gap-2">
          <p role="status" className="min-w-0 font-medium text-green-800 wrap-anywhere">
            Cupom {cupom.codigo} aplicado
          </p>
          <button
            type="button"
            className="botao-leve"
            aria-label={`Remover o cupom ${cupom.codigo}`}
            onClick={() => {
              setAberto(false);
              aoMudar(undefined);
            }}
          >
            Remover
          </button>
        </div>
      ) : aberto ? (
        <Campo rotulo="Código do cupom" erro={erro}>
          {(props) => (
            <div className="flex gap-2">
              <input
                {...props}
                className={`${props.className} uppercase`}
                autoFocus
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                enterKeyHint="done"
                value={digitado}
                onChange={(e) => setDigitado(e.target.value)}
                onKeyDown={(e) => {
                  // Sem isto, o Enter enviaria o pedido.
                  if (e.key !== "Enter") return;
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
          onClick={abrir}
        >
          Adicionar cupom
        </button>
      )}
    </fieldset>
  );
}
