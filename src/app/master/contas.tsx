"use client";

import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";
import type { Conta, LoginDoDono } from "@/lib/contas";
import { mostrarTelefone } from "@/lib/telefone";
import { abrirPainel } from "./acoes";
import { FormularioConta, type Aberta } from "./formulario-conta";
import { ERRO_ABRIR } from "./mensagens";

type Props = { busca: { contas: Conta[]; semLoja: LoginDoDono[] } | null };

export function Contas({ busca }: Props) {
  const [aberta, setAberta] = useState<Aberta | null>(null);
  const [aviso, setAviso] = useState("");

  function abrir(nova: Aberta) {
    setAviso("");
    setAberta(nova);
  }

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">Lojas</h1>
        <button type="button" className="botao" onClick={() => abrir({ tipo: "conta" })}>
          Criar conta
        </button>
      </div>
      <p role="status" className="font-medium wrap-anywhere text-green-800 not-empty:mb-4">
        {aviso}
      </p>
      {!busca ? (
        <p role="alert" className="cartao text-red-700">
          Não consegui carregar as lojas. Recarregue a página.
        </p>
      ) : (
        <>
          {busca.contas.length === 0 && (
            <p className="cartao text-stone-600">Nenhuma loja criada.</p>
          )}
          <ul className="flex flex-col gap-4">
            {busca.contas.map((conta) => (
              <LinhaConta key={conta.id} conta={conta} aoAbrir={abrir} />
            ))}
          </ul>
          {busca.semLoja.length > 0 && (
            <section className="mt-8">
              <h2 className="mb-4 text-lg font-bold">Logins sem loja</h2>
              <ul className="flex flex-col gap-4">
                {busca.semLoja.map((login) => (
                  <li key={login.id} className="cartao">
                    <DadosDoLogin login={login} />
                    <button
                      type="button"
                      className="botao mt-3"
                      onClick={() => abrir({ tipo: "loja", login })}
                    >
                      Criar loja
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      {aberta && (
        <FormularioConta
          aberta={aberta}
          aoFechar={() => setAberta(null)}
          aoSalvar={(feito) => {
            setAviso(feito);
            setAberta(null);
          }}
        />
      )}
    </>
  );
}

function DadosDoLogin({ login: { usuario, telefone } }: { login: LoginDoDono }) {
  return (
    <p className="wrap-anywhere text-stone-600">
      {usuario ?? "Sem nome de usuário"}
      {" · "}
      <span className="whitespace-nowrap">
        {telefone ? mostrarTelefone(telefone) : "Sem telefone"}
      </span>
    </p>
  );
}

type PropsLinha = { conta: Conta; aoAbrir: (aberta: Aberta) => void };

function LinhaConta({ conta, aoAbrir }: PropsLinha) {
  const { id, nome, slug, aberta } = conta;
  const [erro, setErro] = useState("");
  const [abrindo, iniciar] = useTransition();

  function abrirLoja() {
    setErro("");
    iniciar(async () => {
      try {
        const resposta = await abrirPainel(id);
        if (!resposta.ok) return setErro(resposta.erro);
        // Carga inteira, e não uma troca de tela: ver abrirPainel.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign("/painel");
        await new Promise(() => {}); // "Abrindo..." até a página sair
      } catch (falha) {
        unstable_rethrow(falha);
        setErro(ERRO_ABRIR);
      }
    });
  }

  return (
    <li className="cartao">
      <div className="flex items-start justify-between gap-3">
        <h2 className="min-w-0 text-lg font-bold wrap-anywhere">{nome}</h2>
        <p
          className={`shrink-0 rounded-full px-3 py-1 text-sm font-semibold ${
            aberta ? "bg-green-100 text-green-900" : "bg-stone-200 text-stone-700"
          }`}
        >
          {aberta ? "Aberta" : "Fechada"}
        </p>
      </div>
      <a
        href={`/loja/${slug}`}
        target="_blank"
        className="inline-flex min-h-11 items-center underline wrap-anywhere"
      >
        /loja/{slug}
      </a>
      <DadosDoLogin login={conta} />
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          className="botao"
          aria-label={`Abrir painel de ${nome}`}
          disabled={abrindo}
          onClick={abrirLoja}
        >
          {abrindo ? "Abrindo..." : "Abrir painel"}
        </button>
        <button
          type="button"
          className="botao-leve border border-stone-300"
          aria-label={`Mudar endereço de ${nome}`}
          disabled={abrindo}
          onClick={() => aoAbrir({ tipo: "endereco", conta })}
        >
          Mudar endereço
        </button>
        <button
          type="button"
          className="botao-leve border border-stone-300"
          aria-label={`Trocar senha de ${nome}`}
          disabled={abrindo}
          onClick={() => aoAbrir({ tipo: "senha", conta })}
        >
          Trocar senha
        </button>
      </div>
      {erro && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {erro}
        </p>
      )}
    </li>
  );
}
