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
  // Ao entrar ou em "Adicionar nome". Com nome na conta, a janela nunca aparece.
  const [perguntando, setPerguntando] = useState(false);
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
            <ComConta slug={slug} conta={conta} aoAdicionar={() => setPerguntando(true)} />
            <EnderecosFavoritos slug={slug} enderecos={conta.enderecos} />
          </>
        ) : (
          <FormularioConta slug={slug} aoEntrar={() => setPerguntando(true)} />
        )}
      </main>
      {conta && !conta.nome && perguntando && (
        <JanelaNome slug={slug} aoFechar={() => setPerguntando(false)} />
      )}
    </div>
  );
}

export function ComConta({
  slug,
  conta: { nome, usuario, telefone },
  aoAdicionar,
}: {
  slug: string;
  conta: NonNullable<Props["conta"]>;
  aoAdicionar: () => void;
}) {
  const [saindo, iniciar] = useTransition();
  return (
    <div className="cartao flex flex-col items-start gap-4">
      <dl className="flex w-full flex-col gap-3">
        <div>
          <dt className="text-stone-600">Nome</dt>
          <dd className="font-semibold wrap-anywhere">
            {nome ?? (
              <button
                type="button"
                className="botao-leve border border-stone-300"
                onClick={aoAdicionar}
              >
                Adicionar nome
              </button>
            )}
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
