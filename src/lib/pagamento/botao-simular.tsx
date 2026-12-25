"use client";

import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";
import { simularPagamento } from "./acoes";
import { ERRO_PAGAMENTO } from "./mensagens";

export function BotaoSimular({ codigo }: { codigo: string }) {
  const [erro, setErro] = useState("");
  const [enviando, iniciar] = useTransition();

  function simular() {
    setErro("");
    iniciar(async () => {
      try {
        const resposta = await simularPagamento(codigo);
        if (!resposta.ok) setErro(resposta.erro);
      } catch (falha) {
        unstable_rethrow(falha);
        setErro(ERRO_PAGAMENTO);
      }
    });
  }

  return (
    <>
      <button type="button" className="botao" disabled={enviando} onClick={simular}>
        Simular pagamento aprovado
      </button>
      <p className="text-sm text-stone-600">
        Modo de teste: nenhum valor é cobrado.
      </p>
      {erro && (
        <p role="alert" className="text-red-700">
          {erro}
        </p>
      )}
    </>
  );
}
