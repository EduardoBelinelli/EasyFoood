"use client";

import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";

let ultimaBusca = 0;

/**
 * O botão voltar mostra a página guardada pelo Next, com os números de antes. Se esta
 * busca não é mais nova que a última que apareceu na tela, busca de novo.
 */
export function AtualizarAoVoltar({ buscadoEm }: { buscadoEm: number }) {
  const router = useRouter();
  useEffect(() => {
    if (buscadoEm > ultimaBusca) ultimaBusca = buscadoEm;
    else router.refresh();
  }, [buscadoEm, router]);
  return null;
}

export function TentarDeNovo() {
  const router = useRouter();
  const [tentando, iniciar] = useTransition();
  return (
    <button
      type="button"
      className="botao"
      disabled={tentando}
      onClick={() => iniciar(() => router.refresh())}
    >
      {tentando ? "Tentando..." : "Tentar de novo"}
    </button>
  );
}
