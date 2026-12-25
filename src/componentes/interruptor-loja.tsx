"use client";

import { unstable_rethrow } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { mudarAberta } from "@/app/painel/acoes";

export function InterruptorLoja({ aberta }: { aberta: boolean }) {
  // Se a gravação falhar, o valor volta sozinho para o que está no banco.
  const [mostrada, mostrar] = useOptimistic(aberta);
  const [erro, setErro] = useState("");
  const [salvando, iniciar] = useTransition();

  function alternar() {
    const nova = !aberta;
    setErro("");
    iniciar(async () => {
      mostrar(nova);
      let ok = false;
      try {
        ok = (await mudarAberta(nova)).ok;
      } catch (falha) {
        unstable_rethrow(falha);
      }
      if (!ok) {
        setErro(
          `Não consegui ${nova ? "abrir" : "fechar"} a loja. Tente de novo.`,
        );
      }
    });
  }

  return (
    <div className="w-full sm:w-auto">
      <button
        type="button"
        role="switch"
        aria-checked={mostrada}
        disabled={salvando}
        onClick={alternar}
        className="flex min-h-11 items-center gap-3 font-medium"
      >
        <span
          aria-hidden
          className={`flex h-7 w-12 items-center rounded-full p-1 ${
            mostrada ? "justify-end bg-green-700" : "justify-start bg-stone-500"
          }`}
        >
          <span className="size-5 rounded-full bg-white" />
        </span>
        {mostrada ? "Loja aberta" : "Loja fechada"}
      </button>
      {erro && (
        <p role="alert" className="pb-1 text-sm text-red-700">
          {erro}
        </p>
      )}
    </div>
  );
}
