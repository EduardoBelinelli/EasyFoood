"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition, type CSSProperties } from "react";
import { CORES } from "@/lib/aparencia";
import { lerCarrinho } from "@/lib/carrinho";
import type { LojaDaConta } from "@/lib/conta-cliente";
import { regrasDoCupom, textoDoDesconto, type CupomDoCliente } from "@/lib/cupons";
import { ler } from "@/lib/guardado";
import { deixarParaAbrir } from "../carrinho-repetido";
import { chaveDoCarrinho } from "../usar-carrinho";
import { guardarCupom } from "../usar-cupom";

type Props = {
  slug: string;
  loja: Omit<LojaDaConta, "id">;
  entrou: boolean;
  cupons: CupomDoCliente[];
};

export function CuponsDaLoja({ slug, loja, entrou, cupons }: Props) {
  const router = useRouter();
  const [ocupado, iniciar] = useTransition();

  function usar(codigo: string) {
    guardarCupom(slug, codigo);
    // Vazio, o carrinho não abre: o cardápio avisa que o cupom está guardado.
    if (lerCarrinho(ler(chaveDoCarrinho(slug))).length > 0) deixarParaAbrir(slug, []);
    iniciar(() => router.push(`/loja/${slug}`));
  }

  return (
    <div
      style={{ "--color-destaque": CORES[loja.cor] } as CSSProperties}
      className="min-h-dvh bg-stone-100"
    >
      <main className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-4 pb-barra">
        <header>
          <p className="text-stone-600 wrap-anywhere">{loja.nome}</p>
          <h1 className="text-2xl font-bold">Cupons</h1>
        </header>
        {cupons.length === 0 ? (
          <p className="cartao">Nenhum cupom disponível no momento.</p>
        ) : (
          <>
            <ul className="flex flex-col gap-4">
              {cupons.map((cupom) => {
                const { codigo, ja_usado } = cupom;
                return (
                  <li
                    key={codigo}
                    className={`cartao flex flex-col items-start gap-3 ${ja_usado ? "bg-stone-100 text-stone-600" : ""}`}
                  >
                    <div className="wrap-anywhere">
                      <h2
                        className={`text-2xl font-bold ${ja_usado ? "" : "text-destaque"}`}
                      >
                        {textoDoDesconto(cupom)}
                      </h2>
                      <p>
                        Código: <strong>{codigo}</strong>
                      </p>
                    </div>
                    <ul className="text-stone-600">
                      {regrasDoCupom(cupom).map((regra) => (
                        <li key={regra}>{regra}</li>
                      ))}
                    </ul>
                    {ja_usado ? (
                      <p className="font-medium">Você já usou este cupom.</p>
                    ) : cupom.publico === "com_conta" && !entrou ? (
                      <>
                        <p className="font-medium">Só para quem tem conta</p>
                        <Link href={`/loja/${slug}/perfil`} className="botao">
                          Entrar ou criar conta
                        </Link>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="botao"
                        aria-label={`Usar cupom ${codigo}`}
                        disabled={ocupado}
                        onClick={() => usar(codigo)}
                      >
                        Usar cupom
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
            <p className="text-sm text-stone-600">
              O desconto não vale para a taxa de entrega.
            </p>
          </>
        )}
      </main>
    </div>
  );
}
