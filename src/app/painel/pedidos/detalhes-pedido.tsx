"use client";

import { useTransition, type ReactNode } from "react";
import { Janela } from "@/componentes/janela";
import { centavosParaTexto } from "@/lib/dinheiro";
import { podeMudar } from "@/lib/etapas";
import type { PedidoPainel } from "@/lib/pedidos-painel";

type Props = {
  pedido: PedidoPainel;
  erro: string;
  aoCancelar: () => Promise<void>;
  aoFechar: () => void;
};

export function DetalhesPedido({ pedido, erro, aoCancelar, aoFechar }: Props) {
  const [salvando, iniciar] = useTransition();

  function cancelar() {
    const pergunta = `Cancelar o pedido ${pedido.numero}? O valor não é devolvido sozinho: combine a devolução com o cliente.`;
    if (window.confirm(pergunta)) iniciar(aoCancelar);
  }

  return (
    <Janela
      titulo={`Pedido nº ${pedido.numero}`}
      travada={salvando}
      aoFechar={aoFechar}
    >
      <dl className="flex flex-col gap-3 wrap-anywhere">
        <Linha rotulo="Cliente">{pedido.cliente_nome}</Linha>
        <Linha rotulo="Telefone">
          <a
            href={`tel:${pedido.cliente_telefone.replace(/[^\d+]/g, "")}`}
            className="inline-flex min-h-11 items-center font-medium text-destaque underline"
          >
            {pedido.cliente_telefone}
          </a>
        </Linha>
        {pedido.endereco_entrega && (
          <Linha rotulo="Endereço">{pedido.endereco_entrega}</Linha>
        )}
        {pedido.entrega_referencia && (
          <Linha rotulo="Ponto de referência">{pedido.entrega_referencia}</Linha>
        )}
        {pedido.observacao && (
          <Linha rotulo="Observação do pedido">
            <span className="rounded bg-amber-100 px-2 font-semibold text-amber-950">
              {pedido.observacao}
            </span>
          </Linha>
        )}
        <Linha rotulo="Subtotal">
          {centavosParaTexto(pedido.subtotal_centavos)}
        </Linha>
        <Linha rotulo="Taxa de entrega">
          {centavosParaTexto(pedido.taxa_entrega_centavos)}
        </Linha>
        <Linha rotulo="Total">
          <strong>{centavosParaTexto(pedido.total_centavos)}</strong>
        </Linha>
      </dl>
      {erro && (
        <p role="alert" className="mt-4 text-red-700">
          {erro}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className="botao"
          disabled={salvando}
          onClick={aoFechar}
        >
          Fechar
        </button>
        {podeMudar(pedido.tipo, pedido.status, "cancelado") && (
          <button
            type="button"
            className="botao-leve text-red-700"
            disabled={salvando}
            onClick={cancelar}
          >
            Cancelar pedido
          </button>
        )}
      </div>
    </Janela>
  );
}

function Linha({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-stone-600">{rotulo}</dt>
      <dd>{children}</dd>
    </div>
  );
}
