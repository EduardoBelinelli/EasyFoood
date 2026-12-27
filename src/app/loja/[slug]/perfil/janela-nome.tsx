"use client";

import { useState, type SubmitEvent } from "react";
import { Campo } from "@/app/painel/cardapio/campo";
import { useAcao } from "@/app/painel/cardapio/usar-acao";
import { Janela } from "@/componentes/janela";
import { erroDoNome } from "@/lib/pedido";
import { salvarNome } from "../acoes-conta";

type Props = { slug: string; nome: string | null; aoFechar: () => void };

export function JanelaNome({ slug, nome, aoFechar }: Props) {
  const [digitado, setDigitado] = useState(nome ?? "");
  const { erro, salvando, executar } = useAcao();

  function enviar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (salvando) return;
    executar(async () => {
      const recusa = erroDoNome(digitado.trim());
      if (recusa) return { ok: false, erro: recusa };
      const resposta = await salvarNome(slug, digitado);
      if (resposta.ok) aoFechar();
      return resposta;
    });
  }

  return (
    <Janela titulo="Como você quer ser chamado?" travada={salvando} aoFechar={aoFechar}>
      <form
        method="post"
        noValidate
        onSubmit={enviar}
        className="flex flex-col gap-3"
      >
        <Campo rotulo="Seu nome" erro={erro}>
          {(props) => (
            <input
              {...props}
              autoComplete="name"
              readOnly={salvando}
              value={digitado}
              onChange={(e) => setDigitado(e.target.value)}
            />
          )}
        </Campo>
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="botao" disabled={salvando}>
            {salvando ? "Salvando..." : "Salvar"}
          </button>
          <button
            type="button"
            className="botao-leve"
            disabled={salvando}
            onClick={aoFechar}
          >
            Agora não
          </button>
        </div>
      </form>
    </Janela>
  );
}
