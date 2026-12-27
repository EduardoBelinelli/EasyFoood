"use client";

import { unstable_rethrow } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { mudarAberta } from "@/app/painel/acoes";
import { Interruptor } from "@/app/painel/cardapio/interruptor";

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
      <Interruptor
        ligado={mostrada}
        texto={mostrada ? "Loja aberta" : "Loja fechada"}
        desativado={salvando}
        aoTocar={alternar}
        className="gap-3"
      />
      {erro && (
        <p role="alert" className="pb-1 text-sm text-red-700">
          {erro}
        </p>
      )}
    </div>
  );
}
