"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { EscolhasItem } from "@/componentes/escolhas-item";
import type { PedidoCliente } from "@/lib/dados-cliente";
import { centavosParaTexto } from "@/lib/dinheiro";
import { etapaDoCliente, etapasDoCliente } from "@/lib/etapas";
import { normalizarTelefone } from "@/lib/telefone";
import { linkWhatsApp, mensagemDoComprovante } from "@/lib/whatsapp";

const INTERVALO = 10_000;

type Props = { codigo: string; inicial: PedidoCliente; pagamento: ReactNode };

export function Acompanhamento({ codigo, inicial, pagamento }: Props) {
  const [recebido, setRecebido] = useState(inicial);
  const [pedido, setPedido] = useState(inicial);
  // O servidor refez a página, por exemplo depois do pagamento.
  if (recebido !== inicial) {
    setRecebido(inicial);
    setPedido(inicial);
  }

  const { status } = pedido;
  const terminou = status === "concluido" || status === "cancelado";
  useEffect(() => {
    if (terminou) return;
    let consulta = new AbortController();

    async function atualizar() {
      if (document.visibilityState !== "visible") return;
      consulta.abort(); // desiste da anterior, se ela ainda não respondeu
      const atual = (consulta = new AbortController());
      try {
        const resposta = await fetch(`/pedido/${codigo}/dados`, {
          cache: "no-store",
          signal: atual.signal,
        });
        if (!resposta.ok) return;
        const novo: PedidoCliente = await resposta.json();
        if (!atual.signal.aborted) setPedido(novo);
      } catch {
        // Mantém o que está na tela; tenta de novo no próximo intervalo.
      }
    }

    const relogio = setInterval(atualizar, INTERVALO);
    // Ao voltar para a aba, não espera o próximo intervalo.
    document.addEventListener("visibilitychange", atualizar);
    return () => {
      consulta.abort();
      clearInterval(relogio);
      document.removeEventListener("visibilitychange", atualizar);
    };
    // "inicial": depois do pagamento, descarta uma consulta antiga em andamento.
  }, [codigo, terminou, inicial]);

  const etapaAtual = etapaDoCliente(pedido);
  const whatsapp = normalizarTelefone(pedido.loja.telefone);

  return (
    <main className="mx-auto flex w-full max-w-lg flex-col gap-4 p-4 pb-28">
      <header>
        <p className="text-stone-600 wrap-anywhere">{pedido.loja.nome}</p>
        <h1 className="text-2xl font-bold">Pedido nº {pedido.numero}</h1>
      </header>

      {status === "cancelado" ? (
        <section role="status" className="cartao">
          <p className="font-semibold">Pedido cancelado. Fale com a loja.</p>
          {pedido.loja.telefone && (
            <a
              href={`tel:${pedido.loja.telefone.replace(/[^\d+]/g, "")}`}
              className="flex min-h-11 items-center font-medium text-destaque underline"
            >
              {pedido.loja.telefone}
            </a>
          )}
        </section>
      ) : (
        <>
          {pedido.pagamento === "pendente" && (
            <section className="cartao flex flex-col items-start gap-3">
              <h2 className="text-lg font-bold">
                Total a pagar: {centavosParaTexto(pedido.totalCentavos)}
              </h2>
              {pagamento}
            </section>
          )}
          {pedido.pagamento === "pago" && (
            <p role="status" className="cartao font-medium text-green-800">
              Pagamento aprovado
            </p>
          )}
          {whatsapp && pedido.pagamento !== "estornado" && (
            <section className="cartao flex flex-col items-start gap-1">
              <a
                href={linkWhatsApp(
                  whatsapp,
                  mensagemDoComprovante(pedido.numero, pedido.totalCentavos),
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="botao-leve border border-stone-300"
              >
                Enviar comprovante
              </a>
              <p className="text-sm text-stone-600">
                Anexe a foto ou o PDF na conversa.
              </p>
            </section>
          )}
          <section className="cartao">
            <h2 className="mb-3 text-lg font-bold">Andamento</h2>
            {pedido.pagamento === "pendente" && (
              <p className="mb-3 font-bold">Aguardando pagamento</p>
            )}
            <ol className="flex flex-col gap-3">
              {etapasDoCliente(pedido.tipo).map(({ status: etapa, texto }, posicao) => (
                <li
                  key={etapa}
                  aria-current={posicao === etapaAtual ? "step" : undefined}
                  className={`flex items-center gap-3 ${
                    posicao === etapaAtual
                      ? "font-bold"
                      : posicao > etapaAtual
                        ? "text-stone-500"
                        : ""
                  }`}
                >
                  <span
                    aria-hidden
                    className={`size-4 shrink-0 rounded-full border-2 ${
                      posicao <= etapaAtual
                        ? "border-green-700 bg-green-700"
                        : "border-stone-400"
                    }`}
                  />
                  {texto}
                </li>
              ))}
            </ol>
          </section>
        </>
      )}

      <section className="cartao">
        <h2 className="mb-2 text-lg font-bold">
          {pedido.tipo === "entrega" ? "Entrega" : "Retirada no local"}
        </h2>
        <ul className="flex flex-col gap-2">
          {pedido.itens.map((item, posicao) => (
            <li key={posicao} className="flex justify-between gap-3">
              <div className="min-w-0 wrap-anywhere">
                {item.quantidade}× {item.nome}
                <EscolhasItem escolhas={item.opcoes} />
              </div>
              <span className="shrink-0">
                {centavosParaTexto(item.precoCentavos * item.quantidade)}
              </span>
            </li>
          ))}
          {pedido.tipo === "entrega" && (
            <li className="flex justify-between gap-3">
              <span>Taxa de entrega</span>
              <span>{centavosParaTexto(pedido.taxaEntregaCentavos)}</span>
            </li>
          )}
          <li className="flex justify-between gap-3 border-t border-stone-200 pt-2 font-bold">
            <span>Total</span>
            <span>{centavosParaTexto(pedido.totalCentavos)}</span>
          </li>
        </ul>
      </section>

      <nav className="fixed inset-x-0 bottom-0 border-t border-stone-200 bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-lg justify-between gap-2">
          <Link href={`/loja/${pedido.loja.slug}/pedidos`} className="botao-leve">
            Meus pedidos
          </Link>
          <Link
            href={`/loja/${pedido.loja.slug}`}
            className={
              pedido.pagamento === "pago"
                ? "botao"
                : "botao-leve border border-stone-300"
            }
          >
            Voltar para a loja
          </Link>
        </div>
      </nav>
    </main>
  );
}
