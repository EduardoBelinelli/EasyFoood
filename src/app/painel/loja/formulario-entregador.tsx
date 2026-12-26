"use client";

import { unstable_rethrow } from "next/navigation";
import { useRef, useState, useTransition, type SubmitEvent } from "react";
import { Janela } from "@/componentes/janela";
import {
  validarEntregador,
  type DigitadoEntregador,
  type Entregador,
  type ErrosEntregador,
} from "@/lib/entregadores";
import { mostrarTelefone } from "@/lib/telefone";
import { BotoesFormulario, Campo } from "../cardapio/campo";
import { salvarEntregador } from "./acoes";
import { ERRO_SALVAR } from "./mensagens";

const VAZIO: DigitadoEntregador = { nome: "", whatsapp: "" };

type Props =
  | { entregador: null; aoFechar?: undefined }
  | { entregador: Entregador; aoFechar: () => void };

/** Sem entregador, cadastra vários seguidos no próprio bloco; com um, edita numa janela. */
export function FormularioEntregador({ entregador, aoFechar }: Props) {
  const [digitado, setDigitado] = useState<DigitadoEntregador>(
    entregador
      ? { nome: entregador.nome, whatsapp: mostrarTelefone(entregador.whatsapp) }
      : VAZIO,
  );
  const [erros, setErros] = useState<ErrosEntregador>({});
  const [erroGeral, setErroGeral] = useState("");
  const [salvando, iniciar] = useTransition();
  const campoNome = useRef<HTMLInputElement>(null);

  function mudar(parte: Partial<DigitadoEntregador>) {
    setDigitado((antes) => ({ ...antes, ...parte }));
  }

  function enviar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    setErroGeral("");
    const validacao = validarEntregador(digitado);
    setErros(validacao.ok ? {} : validacao.erros);
    if (!validacao.ok) return;

    iniciar(async () => {
      try {
        const resposta = await salvarEntregador(entregador?.id ?? null, digitado);
        if (!resposta.ok) {
          setErros(resposta.erros);
          setErroGeral(resposta.geral ?? "");
        } else if (aoFechar) {
          aoFechar();
        } else {
          setDigitado(VAZIO);
          campoNome.current?.focus();
        }
      } catch (falha) {
        unstable_rethrow(falha);
        setErroGeral(ERRO_SALVAR);
      }
    });
  }

  const formulario = (
    <form noValidate onSubmit={enviar} className="flex flex-col gap-3">
      {/* readOnly, e não disabled: assim o teclado do celular não fecha entre um e outro. */}
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Campo rotulo="Nome" erro={erros.nome}>
          {(props) => (
            <input
              {...props}
              ref={campoNome}
              autoFocus={entregador !== null}
              autoComplete="off"
              readOnly={salvando}
              value={digitado.nome}
              onChange={(e) => mudar({ nome: e.target.value })}
            />
          )}
        </Campo>
        <Campo rotulo="WhatsApp com DDD" erro={erros.whatsapp}>
          {(props) => (
            <input
              {...props}
              type="tel"
              autoComplete="off"
              placeholder="(11) 91234-5678"
              readOnly={salvando}
              value={digitado.whatsapp}
              onChange={(e) => mudar({ whatsapp: e.target.value })}
            />
          )}
        </Campo>
      </div>
      {erroGeral && (
        <p role="alert" className="text-red-700">
          {erroGeral}
        </p>
      )}
      {aoFechar ? (
        <BotoesFormulario salvando={salvando} aoCancelar={aoFechar} />
      ) : (
        <button type="submit" className="botao self-start" disabled={salvando}>
          {salvando ? "Salvando..." : "Adicionar entregador"}
        </button>
      )}
    </form>
  );

  return aoFechar ? (
    <Janela titulo="Editar entregador" travada={salvando} aoFechar={aoFechar}>
      {formulario}
    </Janela>
  ) : (
    formulario
  );
}
