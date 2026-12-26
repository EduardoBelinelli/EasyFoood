"use client";

import { unstable_rethrow } from "next/navigation";
import { useState, useTransition, type SubmitEvent } from "react";
import { Campo } from "@/app/painel/cardapio/campo";
import { Janela } from "@/componentes/janela";
import { codigosGuardados, esquecerPedidos } from "@/lib/pedidos-navegador";
import { ERRO_TELEFONE, normalizarTelefone } from "@/lib/telefone";
import { entrar } from "./acoes-conta";
import { ERRO_ENTRAR } from "./mensagens-conta";

type Props = {
  slug: string;
  /** Recebe o telefone, só com os números. */
  aoEntrar?: (telefone: string) => void;
  aoFechar: () => void;
};

export function Entrar({ slug, aoEntrar, aoFechar }: Props) {
  const [digitado, setDigitado] = useState("");
  const [erro, setErro] = useState("");
  const [entrando, iniciar] = useTransition();

  function enviar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    const telefone = normalizarTelefone(digitado);
    setErro(telefone ? "" : ERRO_TELEFONE);
    if (!telefone || entrando) return;
    iniciar(async () => {
      try {
        const resposta = await entrar(slug, telefone, codigosGuardados(slug));
        if (!resposta.ok) {
          setErro(resposta.erro);
          return;
        }
        esquecerPedidos(slug, resposta.passados);
        aoEntrar?.(telefone);
        aoFechar();
      } catch (falha) {
        unstable_rethrow(falha);
        setErro(ERRO_ENTRAR);
      }
    });
  }

  return (
    <Janela titulo="Entrar" travada={entrando} aoFechar={aoFechar}>
      <form
        method="post"
        noValidate
        onSubmit={enviar}
        className="flex flex-col gap-3"
      >
        <Campo rotulo="Telefone com DDD" erro={erro}>
          {(props) => (
            <input
              {...props}
              type="tel"
              autoComplete="tel"
              placeholder="(11) 91234-5678"
              disabled={entrando}
              value={digitado}
              onChange={(e) => setDigitado(e.target.value)}
            />
          )}
        </Campo>
        <p className="text-stone-600">
          Se você ainda não tem conta, ela é criada na hora.
        </p>
        <button type="submit" className="botao" disabled={entrando}>
          {entrando ? "Entrando..." : "Entrar"}
        </button>
        <button
          type="button"
          className="botao-leve"
          disabled={entrando}
          onClick={aoFechar}
        >
          Cancelar
        </button>
      </form>
    </Janela>
  );
}
