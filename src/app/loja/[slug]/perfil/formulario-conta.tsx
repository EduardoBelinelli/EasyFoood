"use client";

import { unstable_rethrow } from "next/navigation";
import { useState, useTransition, type SubmitEvent } from "react";
import { Campo } from "@/app/painel/cardapio/campo";
import { validarLogin, type DigitadoLogin, type ErrosLogin } from "@/lib/login-cliente";
import { codigosGuardados, esquecerPedidos } from "@/lib/pedidos-navegador";
import { criar, entrar } from "../acoes-conta";
import { ERRO_ENTRAR } from "../mensagens-conta";

/** Entrar ou criar a conta. Quando dá certo, o servidor refaz a página já com ela. */
export function FormularioConta({
  slug,
  aoEntrar,
}: {
  slug: string;
  aoEntrar: () => void;
}) {
  const [criando, setCriando] = useState(false);
  const [digitado, setDigitado] = useState<DigitadoLogin>({
    usuario: "",
    telefone: "",
    senha: "",
  });
  const [mostrando, setMostrando] = useState(false);
  const [erros, setErros] = useState<ErrosLogin>({});
  const [erroGeral, setErroGeral] = useState("");
  const [enviando, iniciar] = useTransition();

  function mudar(parte: Partial<DigitadoLogin>) {
    setDigitado((antes) => ({ ...antes, ...parte }));
  }

  /** Depois de um erro fica tudo na tela, menos a senha. */
  function recusar(novos: ErrosLogin = {}, geral = "") {
    setErros(novos);
    setErroGeral(geral);
    mudar({ senha: "" });
  }

  function enviar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando) return;
    setErros({});
    setErroGeral("");
    const validacao = validarLogin(digitado);
    if (!validacao.ok) return recusar(validacao.erros);

    iniciar(async () => {
      try {
        const abrir = criando ? criar : entrar;
        const resposta = await abrir(slug, digitado, codigosGuardados(slug));
        if (resposta.ok) {
          esquecerPedidos(slug, resposta.passados);
          aoEntrar();
        } else recusar(resposta.erros, resposta.geral);
      } catch (falha) {
        unstable_rethrow(falha);
        recusar({}, ERRO_ENTRAR);
      }
    });
  }

  // method="post": se alguém enviar antes de a página terminar de carregar, a
  // senha não vai parar no endereço do navegador.
  return (
    <>
      {!criando && (
        <p>Entre para guardar seus pedidos e pedir de novo quando quiser.</p>
      )}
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
              readOnly={enviando}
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
              readOnly={enviando}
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
                autoComplete={criando ? "new-password" : "current-password"}
                autoCapitalize="none"
                spellCheck={false}
                readOnly={enviando}
                value={digitado.senha}
                onChange={(e) => mudar({ senha: e.target.value })}
              />
              <button
                type="button"
                className="botao-leve shrink-0"
                aria-label={`${mostrando ? "Ocultar" : "Mostrar"} senha`}
                disabled={enviando}
                onClick={() => setMostrando(!mostrando)}
              >
                {mostrando ? "Ocultar" : "Mostrar"}
              </button>
            </div>
          )}
        </Campo>
        {criando && (
          <p className="text-sm text-stone-600">
            Guarde sua senha: ainda não dá para recuperar.
          </p>
        )}
        {erroGeral && (
          <p role="alert" className="text-red-700">
            {erroGeral}
          </p>
        )}
        <button type="submit" className="botao" disabled={enviando}>
          {criando
            ? enviando
              ? "Criando..."
              : "Criar conta"
            : enviando
              ? "Entrando..."
              : "Entrar"}
        </button>
      </form>
      <div className="flex flex-wrap items-center gap-x-2">
        <p>{criando ? "Já tem conta?" : "Ainda não tem conta?"}</p>
        <button
          type="button"
          className="botao-leve text-destaque"
          disabled={enviando}
          onClick={() => {
            setCriando(!criando);
            recusar();
          }}
        >
          {criando ? "Entrar" : "Criar conta"}
        </button>
      </div>
    </>
  );
}
