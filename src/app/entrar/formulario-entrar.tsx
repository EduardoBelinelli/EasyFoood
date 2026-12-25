"use client";

import { unstable_rethrow } from "next/navigation";
import { useState, useTransition, type SubmitEvent } from "react";
import { entrar } from "./acoes";
import { ERRO_ENTRAR } from "./mensagens";

export function FormularioEntrar() {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [entrando, iniciar] = useTransition();

  function enviar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    setErro("");
    iniciar(async () => {
      try {
        const resposta = await entrar(email, senha);
        setErro(resposta.erro);
      } catch (falha) {
        unstable_rethrow(falha); // deixa passar a ida para /painel
        setErro(ERRO_ENTRAR);
      }
    });
  }

  // method="post": se alguém enviar antes de a página terminar de carregar, a
  // senha não vai parar no endereço do navegador.
  return (
    <form method="post" onSubmit={enviar} className="cartao flex flex-col gap-4">
      <label className="flex flex-col gap-1 font-medium">
        E-mail
        <input
          className="campo font-normal"
          type="email"
          name="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </label>
      <label className="flex flex-col gap-1 font-medium">
        Senha
        <input
          className="campo font-normal"
          type="password"
          name="senha"
          autoComplete="current-password"
          required
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
        />
      </label>
      {erro && (
        <p role="alert" className="text-red-700">
          {erro}
        </p>
      )}
      <button type="submit" className="botao" disabled={entrando}>
        {entrando ? "Entrando..." : "Entrar"}
      </button>
    </form>
  );
}
