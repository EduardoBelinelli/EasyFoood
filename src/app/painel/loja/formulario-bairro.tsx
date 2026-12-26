"use client";

import { unstable_rethrow } from "next/navigation";
import { useRef, useState, useTransition, type SubmitEvent } from "react";
import { Janela } from "@/componentes/janela";
import {
  validarBairro,
  type Bairro,
  type DigitadoBairro,
  type ErrosBairro,
} from "@/lib/bairros";
import { centavosParaTexto, textoParaCentavos } from "@/lib/dinheiro";
import { BotoesFormulario, Campo } from "../cardapio/campo";
import { salvarBairro } from "./acoes";
import { ERRO_SALVAR } from "./mensagens";

const VAZIO: DigitadoBairro = { nome: "", taxa: "" };

type Props =
  | { bairro: null; aoFechar?: undefined }
  | { bairro: Bairro; aoFechar: () => void };

/** Sem bairro, cadastra vários seguidos no próprio bloco; com bairro, edita numa janela. */
export function FormularioBairro({ bairro, aoFechar }: Props) {
  const [digitado, setDigitado] = useState<DigitadoBairro>(
    bairro
      ? {
          nome: bairro.nome,
          taxa: bairro.taxa_centavos ? centavosParaTexto(bairro.taxa_centavos) : "",
        }
      : VAZIO,
  );
  const [erros, setErros] = useState<ErrosBairro>({});
  const [erroGeral, setErroGeral] = useState("");
  const [salvando, iniciar] = useTransition();
  const campoNome = useRef<HTMLInputElement>(null);

  function mudar(parte: Partial<DigitadoBairro>) {
    setDigitado((antes) => ({ ...antes, ...parte }));
  }

  function enviar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    setErroGeral("");
    const validacao = validarBairro(digitado);
    setErros(validacao.ok ? {} : validacao.erros);
    if (!validacao.ok) return;

    iniciar(async () => {
      try {
        const resposta = await salvarBairro(bairro?.id ?? null, digitado);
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
      {/* readOnly, e não disabled: assim o teclado do celular não fecha entre um bairro e outro. */}
      <div className="grid gap-x-3 sm:grid-cols-[2fr_1fr]">
        <Campo rotulo="Bairro" erro={erros.nome}>
          {(props) => (
            <input
              {...props}
              ref={campoNome}
              autoFocus={bairro !== null}
              autoComplete="off"
              readOnly={salvando}
              value={digitado.nome}
              onChange={(e) => mudar({ nome: e.target.value })}
            />
          )}
        </Campo>
        <Campo rotulo="Taxa" erro={erros.taxa}>
          {(props) => (
            <input
              {...props}
              inputMode="decimal"
              autoComplete="off"
              placeholder="Grátis"
              readOnly={salvando}
              value={digitado.taxa}
              onChange={(e) => mudar({ taxa: e.target.value })}
              // Parte do estado, e não do campo: ao gravar, o cursor sai daqui
              // antes de a tela limpar, e a taxa iria para o próximo bairro.
              onBlur={() =>
                setDigitado((antes) => {
                  const centavos = textoParaCentavos(antes.taxa);
                  return centavos
                    ? { ...antes, taxa: centavosParaTexto(centavos) }
                    : antes;
                })
              }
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
          {salvando ? "Salvando..." : "Adicionar bairro"}
        </button>
      )}
    </form>
  );

  return aoFechar ? (
    <Janela titulo="Editar bairro" travada={salvando} aoFechar={aoFechar}>
      {formulario}
    </Janela>
  ) : (
    formulario
  );
}
