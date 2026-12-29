"use client";

import { unstable_rethrow } from "next/navigation";
import { useState, useTransition, type SubmitEvent } from "react";
import { Campo } from "@/app/painel/cardapio/campo";
import { validarLogin, type DigitadoLogin, type ErrosLogin } from "@/lib/login-cliente";
import { entrar } from "./acoes";
import { erroDaSenhaAoEntrar, ERRO_ENTRAR } from "./mensagens";

export function FormularioEntrar() {
  const [digitado, setDigitado] = useState<DigitadoLogin>({
    usuario: "",
    telefone: "",
    senha: "",
  });
  const [mostrando, setMostrando] = useState(false);
  const [erros, setErros] = useState<ErrosLogin>({});
  const [erroGeral, setErroGeral] = useState("");
  const [entrando, iniciar] = useTransition();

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
    if (entrando) return;
    setErros({});
    setErroGeral("");
    const validacao = validarLogin(digitado, erroDaSenhaAoEntrar);
    if (!validacao.ok) return recusar(validacao.erros);

    iniciar(async () => {
      try {
        const resposta = await entrar(digitado);
        recusar({}, resposta.erro);
      } catch (falha) {
        unstable_rethrow(falha); // deixa passar a ida para /painel ou /master
        recusar({}, ERRO_ENTRAR);
      }
    });
  }

  // method="post": se alguém enviar antes de a página terminar de carregar, a
  // senha não vai parar no endereço do navegador.
  return (
    <form
      method="post"
      noValidate
      onSubmit={enviar}
      className="cartao flex flex-col gap-3"
    >
      <Campo rotulo="Nome de usuário" erro={erros.usuario}>
        {(props) => (
          <input
            {...props}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            readOnly={entrando}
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
            autoComplete="tel"
            placeholder="(11) 91234-5678"
            readOnly={entrando}
            value={digitado.telefone}
            onChange={(e) => mudar({ telefone: e.target.value })}
          />
        )}
      </Campo>
      <Campo rotulo="Senha" erro={erros.senha}>
        {(props) => (
          <div className="flex gap-2">
            <input
              {...props}
              type={mostrando ? "text" : "password"}
              autoComplete="current-password"
              autoCapitalize="none"
              spellCheck={false}
              readOnly={entrando}
              value={digitado.senha}
              onChange={(e) => mudar({ senha: e.target.value })}
            />
            <button
              type="button"
              className="botao-leve shrink-0"
              aria-label={`${mostrando ? "Ocultar" : "Mostrar"} senha`}
              disabled={entrando}
              onClick={() => setMostrando(!mostrando)}
            >
              {mostrando ? "Ocultar" : "Mostrar"}
            </button>
          </div>
        )}
      </Campo>
      {erroGeral && (
        <p role="alert" className="text-red-700">
          {erroGeral}
        </p>
      )}
      <button type="submit" className="botao" disabled={entrando}>
        {entrando ? "Entrando..." : "Entrar"}
      </button>
    </form>
  );
}
