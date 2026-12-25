"use client";

import { unstable_rethrow } from "next/navigation";
import { useState, useTransition, type SubmitEvent } from "react";
import { Janela } from "@/componentes/janela";
import { validarCategoria, type Categoria } from "@/lib/cardapio";
import { ERRO_SALVAR } from "../loja/mensagens";
import { salvarCategoria } from "./acoes";
import { BotoesFormulario, Campo } from "./campo";

type Props = {
  categoria: Categoria | null;
  aviso?: string;
  aoSalvar: () => void;
  aoFechar: () => void;
};

export function FormularioCategoria({
  categoria,
  aviso,
  aoSalvar,
  aoFechar,
}: Props) {
  const [nome, setNome] = useState(categoria?.nome ?? "");
  const [erro, setErro] = useState("");
  const [salvando, iniciar] = useTransition();

  function enviar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    const validacao = validarCategoria(nome);
    setErro(validacao.ok ? "" : validacao.erro);
    if (!validacao.ok) return;

    iniciar(async () => {
      try {
        const resposta = await salvarCategoria(categoria?.id ?? null, nome);
        if (resposta.ok) aoSalvar();
        else setErro(resposta.erro);
      } catch (falha) {
        unstable_rethrow(falha);
        setErro(ERRO_SALVAR);
      }
    });
  }

  return (
    <Janela
      titulo={categoria ? "Renomear categoria" : "Nova categoria"}
      travada={salvando}
      aoFechar={aoFechar}
    >
      <form noValidate onSubmit={enviar} className="flex flex-col gap-4">
        {aviso && <p className="text-stone-600">{aviso}</p>}
        <Campo rotulo="Nome" erro={erro}>
          {(props) => (
            <input
              {...props}
              autoFocus
              autoComplete="off"
              disabled={salvando}
              value={nome}
              onChange={(e) => setNome(e.target.value)}
            />
          )}
        </Campo>
        <BotoesFormulario salvando={salvando} aoCancelar={aoFechar} />
      </form>
    </Janela>
  );
}
