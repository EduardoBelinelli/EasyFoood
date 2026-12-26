"use client";

import { useTransition, type CSSProperties } from "react";
import { CORES } from "@/lib/aparencia";
import type { LojaDaConta } from "@/lib/conta-cliente";
import { mostrarTelefone } from "@/lib/telefone";
import { sair } from "../acoes-conta";
import { FormularioConta } from "./formulario-conta";

type Props = {
  slug: string;
  loja: Omit<LojaDaConta, "id">;
  /** Null para quem não entrou. */
  conta: { usuario: string; telefone: string } | null;
};

export function Perfil({ slug, loja, conta }: Props) {
  return (
    <div
      style={{ "--color-destaque": CORES[loja.cor] } as CSSProperties}
      className="min-h-dvh bg-stone-100"
    >
      <main className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-4 pb-barra">
        <header>
          <p className="text-stone-600 wrap-anywhere">{loja.nome}</p>
          <h1 className="text-2xl font-bold">Perfil</h1>
        </header>
        {conta ? <ComConta slug={slug} {...conta} /> : <FormularioConta slug={slug} />}
      </main>
    </div>
  );
}

function ComConta({
  slug,
  usuario,
  telefone,
}: { slug: string } & NonNullable<Props["conta"]>) {
  const [saindo, iniciar] = useTransition();
  return (
    <div className="cartao flex flex-col items-start gap-4">
      <dl className="flex flex-col gap-3">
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
