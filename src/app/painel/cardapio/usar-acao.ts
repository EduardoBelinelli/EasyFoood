import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";
import { ERRO_SALVAR } from "../loja/mensagens";
import type { Resultado } from "./acoes";

/** Executa uma ação do painel e guarda o aviso, se ela falhar. */
export function useAcao() {
  const [erro, setErro] = useState("");
  const [salvando, iniciar] = useTransition();

  function executar(acao: () => Promise<Resultado>) {
    setErro("");
    iniciar(async () => {
      try {
        const resposta = await acao();
        if (!resposta.ok) setErro(resposta.erro);
      } catch (falha) {
        unstable_rethrow(falha);
        setErro(ERRO_SALVAR);
      }
    });
  }

  return { erro, salvando, executar };
}
