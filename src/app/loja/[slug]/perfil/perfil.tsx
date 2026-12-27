"use client";

import { useState, useTransition, type CSSProperties } from "react";
import { CORES } from "@/lib/aparencia";
import type { ContaCompleta, LojaDaConta } from "@/lib/conta-cliente";
import { mostrarTelefone } from "@/lib/telefone";
import { sair } from "../acoes-conta";
import { EnderecosFavoritos } from "./enderecos-favoritos";
import { FormularioConta } from "./formulario-conta";
import { JanelaNome } from "./janela-nome";

type Props = {
  slug: string;
  loja: Omit<LojaDaConta, "id">;
  /** Null para quem não entrou. */
  conta: Omit<ContaCompleta, "id" | "lojaId"> | null;
};

export function Perfil({ slug, loja, conta }: Props) {
  // Quem acabou de entrar só é perguntado se a conta ainda não tem nome.
  const [janela, setJanela] = useState<"entrou" | "editar" | null>(null);
  return (
    <div
      style={{ "--color-destaque": CORES[loja.cor] } as CSSProperties}
      className="min-h-dvh bg-stone-100"
    >
      <main className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-4 pb-barra">
        <header>
          <p className="text-stone-600 wrap-anywhere">{loja.nome}</p>
          <h1 className="text-2xl font-bold">Perfil</h1>
          {conta?.nome && (
            <p className="mt-1 text-lg wrap-anywhere">Olá, {conta.nome}!</p>
          )}
        </header>
        {conta ? (
          <>
            <ComConta slug={slug} conta={conta} aoEditar={() => setJanela("editar")} />
            <EnderecosFavoritos slug={slug} enderecos={conta.enderecos} />
          </>
        ) : (
          <FormularioConta slug={slug} aoEntrar={() => setJanela("entrou")} />
        )}
      </main>
      {conta && (janela === "editar" || (janela === "entrou" && !conta.nome)) && (
        <JanelaNome slug={slug} nome={conta.nome} aoFechar={() => setJanela(null)} />
      )}
    </div>
  );
}

function ComConta({
  slug,
  conta: { nome, usuario, telefone },
  aoEditar,
}: {
  slug: string;
  conta: NonNullable<Props["conta"]>;
  aoEditar: () => void;
}) {
  const [saindo, iniciar] = useTransition();
  return (
    <div className="cartao flex flex-col items-start gap-4">
      <dl className="flex w-full flex-col gap-3">
        <div>
          <dt className="text-stone-600">Nome</dt>
          <dd className="flex items-center justify-between gap-3 font-semibold">
            {nome && <span className="min-w-0 wrap-anywhere">{nome}</span>}
            <button
              type="button"
              className="botao-leve shrink-0 border border-stone-300"
              aria-label={nome ? "Editar nome" : undefined}
              onClick={aoEditar}
            >
              {nome ? "Editar" : "Adicionar nome"}
            </button>
          </dd>
        </div>
        <div>
          <dt className="text-stone-600">Nome de usuário</dt>
          <dd className="font-semibold wrap-anywhere">{usuario}</dd>
        </div>
        <div>
          <dt className="text-stone-600">Telefone</dt>
          <dd className="font-semibold">{mostrarTelefone(telefone)}</dd>
        </div>
      </dl>
      <button
        type="button"
        className="botao-leve border border-stone-300"
        disabled={saindo}
        onClick={() => iniciar(() => sair(slug))}
      >
        Sair
      </button>
    </div>
  );
}
