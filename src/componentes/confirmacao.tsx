"use client";

import { useEffect, useRef, useState } from "react";
import { Janela } from "./janela";

type Pergunta = {
  titulo: string;
  texto?: string;
  /** O botão que faz. Vermelho, a não ser que a ação não apague nem cancele nada. */
  acao: string;
  neutra?: boolean;
  /** O botão que desiste. */
  voltar?: string;
  aoConfirmar: () => void;
};

/** Pede a confirmação numa janela do sistema. Quem usa põe "confirmacao" na tela. */
export function useConfirmacao() {
  const [pergunta, perguntar] = useState<Pergunta | null>(null);
  return {
    perguntar,
    confirmacao: pergunta && (
      <Confirmacao {...pergunta} aoFechar={() => perguntar(null)} />
    ),
  };
}

export function Confirmacao({
  titulo,
  texto,
  acao,
  neutra = false,
  voltar = "Voltar",
  aoConfirmar,
  aoFechar,
}: Pergunta & { aoFechar: () => void }) {
  const botaoVoltar = useRef<HTMLButtonElement>(null);
  const confirmada = useRef(false);

  // Quem aperta Enter sem ler não confirma nada.
  useEffect(() => botaoVoltar.current?.focus(), []);

  function confirmar() {
    if (confirmada.current) return;
    confirmada.current = true;
    aoFechar();
    aoConfirmar();
  }

  return (
    <Janela titulo={titulo} travada={false} aoFechar={aoFechar}>
      {texto && <p className="mb-4 wrap-anywhere">{texto}</p>}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={neutra ? "botao" : "botao bg-red-700 hover:bg-red-800"}
          onClick={confirmar}
        >
          {acao}
        </button>
        <button
          ref={botaoVoltar}
          type="button"
          className="botao-leve border border-stone-400"
          onClick={aoFechar}
        >
          {voltar}
        </button>
      </div>
    </Janela>
  );
}
