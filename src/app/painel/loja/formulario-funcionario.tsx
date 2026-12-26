"use client";

import { unstable_rethrow } from "next/navigation";
import { useState, useTransition, type SubmitEvent } from "react";
import { Janela } from "@/componentes/janela";
import { erroDaSenha } from "@/lib/funcionarios";
import { validarLogin, type DigitadoLogin, type ErrosLogin } from "@/lib/login-cliente";
import { BotoesFormulario, Campo } from "../cardapio/campo";
import { cadastrarFuncionario, trocarSenha } from "./acoes-funcionario";
import { ERRO_SALVAR } from "./mensagens";

type Props = {
  /** Troca a senha de quem já está cadastrado, em vez de cadastrar. */
  soSenha: boolean;
  aoFechar: () => void;
};

export function FormularioFuncionario({ soSenha, aoFechar }: Props) {
  const [digitado, setDigitado] = useState<DigitadoLogin>({
    usuario: "",
    telefone: "",
    senha: "",
  });
  const [mostrando, setMostrando] = useState(false);
  const [erros, setErros] = useState<ErrosLogin>({});
  const [erroGeral, setErroGeral] = useState("");
  const [salvando, iniciar] = useTransition();

  function mudar(parte: Partial<DigitadoLogin>) {
    setDigitado((antes) => ({ ...antes, ...parte }));
  }

  /** Depois de um erro fica tudo na tela, menos a senha. */
  function recusar(novos: ErrosLogin, geral = "") {
    setErros(novos);
    setErroGeral(geral);
    mudar({ senha: "" });
  }

  function enviar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (salvando) return;
    setErros({});
    setErroGeral("");
    const { senha } = digitado;
    if (soSenha) {
      const erro = erroDaSenha(senha);
      if (erro) return recusar({ senha: erro });
    } else {
      const validacao = validarLogin(digitado);
      if (!validacao.ok) return recusar(validacao.erros);
    }

    iniciar(async () => {
      try {
        const resposta = await (soSenha
          ? trocarSenha(senha)
          : cadastrarFuncionario(digitado));
        if (resposta.ok) aoFechar();
        else recusar(resposta.erros, resposta.geral);
      } catch (falha) {
        unstable_rethrow(falha);
        recusar({}, ERRO_SALVAR);
      }
    });
  }

  return (
    <Janela
      titulo={soSenha ? "Trocar senha" : "Adicionar funcionário"}
      travada={salvando}
      aoFechar={aoFechar}
    >
      <form noValidate onSubmit={enviar} className="flex flex-col gap-3">
        {!soSenha && (
          <>
            <Campo rotulo="Nome de usuário" erro={erros.usuario}>
              {(props) => (
                <input
                  {...props}
                  autoFocus
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  readOnly={salvando}
                  value={digitado.usuario}
                  onChange={(e) => mudar({ usuario: e.target.value })}
                />
              )}
            </Campo>
            <Campo rotulo="Telefone com DDD" erro={erros.telefone}>
              {(props) => (
                <input
                  {...props}
                  type="tel"
                  autoComplete="off"
                  placeholder="(11) 91234-5678"
                  readOnly={salvando}
                  value={digitado.telefone}
                  onChange={(e) => mudar({ telefone: e.target.value })}
                />
              )}
            </Campo>
          </>
        )}
        <Campo rotulo="Senha" erro={erros.senha}>
          {(props) => (
            <div className="flex gap-2">
              <input
                {...props}
                autoFocus={soSenha}
                type={mostrando ? "text" : "password"}
                autoComplete="new-password"
                autoCapitalize="none"
                spellCheck={false}
                readOnly={salvando}
                value={digitado.senha}
                onChange={(e) => mudar({ senha: e.target.value })}
              />
              <button
                type="button"
                className="botao-leve shrink-0"
                aria-label={`${mostrando ? "Ocultar" : "Mostrar"} senha`}
                onClick={() => setMostrando(!mostrando)}
              >
                {mostrando ? "Ocultar" : "Mostrar"}
              </button>
            </div>
          )}
        </Campo>
        <p className="text-sm text-stone-600">
          Passe o nome de usuário, o telefone e a senha ao funcionário. Ele entra na mesma
          página que você.
        </p>
        {erroGeral && (
          <p role="alert" className="text-red-700">
            {erroGeral}
          </p>
        )}
        <BotoesFormulario salvando={salvando} aoCancelar={aoFechar} />
      </form>
    </Janela>
  );
}
