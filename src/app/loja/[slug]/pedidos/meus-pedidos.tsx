"use client";

import Link from "next/link";
import { unstable_rethrow, useRouter } from "next/navigation";
import {
  useEffect,
  useState,
  useTransition,
  type CSSProperties,
  type ReactNode,
} from "react";
import { EscolhasItem } from "@/componentes/escolhas-item";
import { CORES } from "@/lib/aparencia";
import { lerCarrinho } from "@/lib/carrinho";
import type { LojaDaConta, PedidoDaLista } from "@/lib/conta-cliente";
import { centavosParaTexto } from "@/lib/dinheiro";
import { situacaoDoPedido } from "@/lib/etapas";
import { guardar, ler } from "@/lib/guardado";
import { dataEHora } from "@/lib/horario";
import { codigosGuardados } from "@/lib/pedidos-navegador";
import { avisoFora } from "@/lib/pedir-de-novo";
import { mostrarTelefone } from "@/lib/telefone";
import { pedirDeNovo, sair } from "../acoes-conta";
import { deixarParaAbrir } from "../carrinho-repetido";
import { Entrar } from "../entrar";
import { ERRO_REPETIR } from "../mensagens-conta";
import { chaveDoCarrinho } from "../usar-carrinho";

type Props = {
  slug: string;
  loja: Omit<LojaDaConta, "id">;
  /** Null para quem não entrou: os pedidos vêm dos códigos guardados no navegador. */
  conta: { telefone: string; pedidos: PedidoDaLista[] } | null;
};

export function MeusPedidos({ slug, loja, conta }: Props) {
  return (
    <div
      style={{ "--color-destaque": CORES[loja.cor] } as CSSProperties}
      className="min-h-dvh bg-stone-100"
    >
      <main className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-4 pb-barra">
        <header>
          <p className="text-stone-600 wrap-anywhere">{loja.nome}</p>
          <h1 className="text-2xl font-bold">Meus pedidos</h1>
        </header>
        {conta ? <ComConta slug={slug} {...conta} /> : <SemConta slug={slug} />}
      </main>
    </div>
  );
}

function ComConta({
  slug,
  telefone,
  pedidos,
}: { slug: string } & NonNullable<Props["conta"]>) {
  const router = useRouter();
  const [erro, setErro] = useState<{ codigo: string; textos: string[] } | null>(null);
  const [ocupado, iniciar] = useTransition();

  function repetir(codigo: string) {
    setErro(null);
    iniciar(async () => {
      try {
        const resposta = await pedirDeNovo(slug, codigo);
        if (!resposta.ok) {
          setErro({ codigo, textos: [resposta.erro] });
          return;
        }
        if (resposta.itens.length === 0) {
          setErro({ codigo, textos: resposta.fora.map(avisoFora) });
          return;
        }
        const chave = chaveDoCarrinho(slug);
        if (
          lerCarrinho(ler(chave)).length > 0 &&
          !window.confirm("Trocar os itens do carrinho por este pedido?")
        ) {
          return;
        }
        guardar(chave, resposta.itens);
        deixarParaAbrir(slug, resposta.fora);
        router.push(`/loja/${slug}`);
      } catch (falha) {
        unstable_rethrow(falha);
        setErro({ codigo, textos: [ERRO_REPETIR] });
      }
    });
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">{mostrarTelefone(telefone)}</p>
        <button
          type="button"
          className="botao-leve"
          disabled={ocupado}
          onClick={() => iniciar(() => sair(slug))}
        >
          Sair
        </button>
      </div>
      <Lista
        slug={slug}
        pedidos={pedidos}
        acao={(codigo) => (
          <>
            <button
              type="button"
              className="botao"
              disabled={ocupado}
              onClick={() => repetir(codigo)}
            >
              Pedir de novo
            </button>
            {erro?.codigo === codigo && (
              <div role="alert" className="w-full text-red-700 wrap-anywhere">
                {erro.textos.map((texto) => (
                  <p key={texto}>{texto}</p>
                ))}
              </div>
            )}
          </>
        )}
      />
    </>
  );
}

function SemConta({ slug }: { slug: string }) {
  // Null enquanto carrega.
  const [pedidos, setPedidos] = useState<PedidoDaLista[] | "falhou" | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const [entrando, setEntrando] = useState(false);

  useEffect(() => {
    const consulta = new AbortController();
    async function carregar() {
      const codigos = codigosGuardados(slug);
      if (codigos.length === 0) return [];
      const resposta = await fetch(
        `/loja/${slug}/pedidos/dados?codigos=${codigos.join(",")}`,
        { cache: "no-store", signal: consulta.signal },
      );
      if (!resposta.ok) throw new Error("Falha ao carregar os pedidos");
      return (await resposta.json()) as PedidoDaLista[];
    }
    carregar()
      .catch(() => "falhou" as const)
      .then((lista) => {
        if (!consulta.signal.aborted) setPedidos(lista);
      });
    return () => consulta.abort();
  }, [slug, tentativa]);

  return (
    <>
      <div className="cartao flex flex-col items-start gap-3">
        {pedidos !== null && pedidos.length > 0 && (
          <p>
            Estes pedidos ficam guardados neste aparelho por 12 horas. Entre com seu
            telefone para não perder.
          </p>
        )}
        <button type="button" className="botao" onClick={() => setEntrando(true)}>
          Entrar
        </button>
      </div>
      {pedidos === null ? (
        <p role="status">Carregando...</p>
      ) : pedidos === "falhou" ? (
        <div role="alert" className="cartao flex flex-col items-start gap-3">
          <p>Não consegui carregar seus pedidos.</p>
          <button
            type="button"
            className="botao-leve"
            onClick={() => {
              setPedidos(null);
              setTentativa(tentativa + 1);
            }}
          >
            Tentar de novo
          </button>
        </div>
      ) : (
        <Lista slug={slug} pedidos={pedidos} />
      )}
      {entrando && <Entrar slug={slug} aoFechar={() => setEntrando(false)} />}
    </>
  );
}

export function Lista({
  slug,
  pedidos,
  acao,
}: {
  slug: string;
  pedidos: PedidoDaLista[];
  acao?: (codigo: string) => ReactNode;
}) {
  if (pedidos.length === 0) {
    return (
      <div className="cartao flex flex-col items-start gap-3">
        <p>Você ainda não fez pedidos aqui.</p>
        <Link href={`/loja/${slug}`} className="botao">
          Ver cardápio
        </Link>
      </div>
    );
  }
  return (
    <>
      <ul className="flex flex-col gap-4">
        {pedidos.map((pedido) => (
          <li key={pedido.codigo} className="cartao flex flex-col gap-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <h2 className="text-lg font-bold">Pedido nº {pedido.numero}</h2>
              <p className="text-stone-600">{dataEHora(pedido.criadoEm)}</p>
            </div>
            {pedido.status !== "concluido" && (
              <p className="font-semibold">{situacaoDoPedido(pedido)}</p>
            )}
            <ul className="flex flex-col gap-1">
              {pedido.itens.map((item, posicao) => (
                <li key={posicao} className="wrap-anywhere">
                  {item.quantidade}× {item.nome}
                  <EscolhasItem escolhas={item.opcoes} />
                </li>
              ))}
            </ul>
            <p className="flex justify-between gap-3 border-t border-stone-200 pt-2 font-bold">
              <span>Total</span>
              <span>{centavosParaTexto(pedido.totalCentavos)}</span>
            </p>
            <div className="flex flex-wrap gap-2">
              {pedido.status === "concluido" ? (
                <p className="mr-2 flex min-h-11 items-center gap-1 font-semibold text-green-800">
                  <svg
                    aria-hidden
                    viewBox="0 0 20 20"
                    className="size-5 fill-none stroke-current stroke-3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="m5 10.5 3.5 3.5 6.5-8" />
                  </svg>
                  {situacaoDoPedido(pedido)}
                </p>
              ) : (
                <Link
                  href={`/pedido/${pedido.codigo}`}
                  className="botao-leve border border-stone-300"
                >
                  Acompanhar
                </Link>
              )}
              {acao?.(pedido.codigo)}
            </div>
          </li>
        ))}
      </ul>
      <Link href={`/loja/${slug}`} className="botao-leve self-center">
        Ver cardápio
      </Link>
    </>
  );
}
