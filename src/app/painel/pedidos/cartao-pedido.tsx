"use client";

import { useTransition } from "react";
import { EscolhasItem } from "@/componentes/escolhas-item";
import { centavosParaTexto } from "@/lib/dinheiro";
import { proximoPasso, textoDaEtapa, type Etapa } from "@/lib/etapas";
import { haQuantoTempo } from "@/lib/horario";
import type { PedidoPainel } from "@/lib/pedidos-painel";
import { ChamarEntregador } from "./chamar-entregador";

type Props = {
  pedido: PedidoPainel;
  agora: number;
  aoAbrir: () => void;
  aoMudar: (para: Etapa) => Promise<void>;
};

export function CartaoPedido({ pedido, agora, aoAbrir, aoMudar }: Props) {
  const [salvando, iniciar] = useTransition();
  const passo = proximoPasso(pedido);

  return (
    <li className="overflow-hidden rounded-xl border border-stone-200 bg-white">
      <button
        type="button"
        onClick={aoAbrir}
        className="flex w-full flex-col gap-1 p-4 text-left wrap-anywhere hover:bg-stone-50"
      >
        <span className="flex w-full items-baseline justify-between gap-2">
          <span className="text-xl font-bold">Nº {pedido.numero}</span>
          <span className="text-sm text-stone-600">
            {haQuantoTempo(pedido.pago_em, agora)}
          </span>
        </span>
        <span>
          {pedido.cliente_nome} •{" "}
          <span className="font-semibold">
            {pedido.tipo === "entrega" ? "Entrega" : "Retirada"}
            {pedido.entrega_bairro && ` • ${pedido.entrega_bairro}`}
          </span>
        </span>
        {pedido.observacao && (
          <span className="w-fit rounded bg-amber-100 px-2 font-semibold text-amber-950">
            {pedido.observacao}
          </span>
        )}
        {pedido.pedido_itens.map((item, posicao) => (
          <span key={posicao}>
            <span className="font-semibold">{item.quantidade}×</span> {item.nome}
            <EscolhasItem escolhas={item.opcoes} />
            {item.observacao && (
              <span className="block w-fit rounded bg-amber-100 px-2 font-semibold text-amber-950">
                {item.observacao}
              </span>
            )}
          </span>
        ))}
        <span className="mt-1 font-semibold">
          {centavosParaTexto(pedido.total_centavos)}
        </span>
        {!passo && (
          <span className="font-semibold">
            {pedido.status === "cancelado"
              ? "Cancelado"
              : textoDaEtapa(pedido.tipo, pedido.status)}
          </span>
        )}
      </button>
      {passo && (
        <div className="flex flex-col gap-2 px-4 pb-4">
          {pedido.tipo === "entrega" && pedido.status === "pronto" && (
            <ChamarEntregador pedido={pedido} />
          )}
          <button
            type="button"
            className="botao w-full"
            aria-label={`${passo.botao}: pedido ${pedido.numero}`}
            disabled={salvando}
            onClick={() => iniciar(() => aoMudar(passo.para))}
          >
            {passo.botao}
          </button>
        </div>
      )}
    </li>
  );
}
