"use client";

import { useTransition } from "react";
import { proximoPasso, type Etapa } from "@/lib/etapas";
import { haQuantoTempo } from "@/lib/horario";
import type { PedidoPainel } from "@/lib/pedidos-painel";
import { ChamarEntregador } from "./chamar-entregador";
import { ItensDoCupom, Linha, Situacao, Titulo, TRACEJADO, Valores } from "./cupom";

type Props = {
  pedido: PedidoPainel;
  agora: number;
  aoAbrir: () => void;
  aoMudar: (para: Etapa) => Promise<void>;
  /** Traz a lista de novo, depois de gravar o entregador. */
  aoGravar?: () => Promise<void>;
};

export function CartaoPedido({ pedido, agora, aoAbrir, aoMudar, aoGravar }: Props) {
  const [salvando, iniciar] = useTransition();
  const passo = proximoPasso(pedido);

  return (
    <li className="cupom w-full self-start">
      {/* O "after" cobre o papel todo: tocar em volta dos botões também abre. */}
      <button
        type="button"
        onClick={aoAbrir}
        className="flex w-full flex-col gap-1 px-2 text-left font-mono wrap-anywhere after:absolute after:inset-0"
      >
        <Titulo numero={pedido.numero} />
        <Linha rotulo="Cliente">{pedido.cliente_nome}</Linha>
        <Linha rotulo="Tipo">
          {pedido.tipo === "entrega" ? "Entrega" : "Retirada"}
        </Linha>
        {pedido.entrega_bairro && (
          <Linha rotulo="Bairro">{pedido.entrega_bairro}</Linha>
        )}
        {pedido.entregador_nome && (
          <Linha rotulo="Entregador">{pedido.entregador_nome}</Linha>
        )}
        <Linha rotulo="Pago">{haQuantoTempo(pedido.pago_em, agora)}</Linha>
        <span className={TRACEJADO} />
        <ItensDoCupom pedido={pedido} />
        <span className={TRACEJADO} />
        <Valores pedido={pedido} />
        {!passo && (
          <>
            <span className={TRACEJADO} />
            <Situacao pedido={pedido} />
          </>
        )}
      </button>
      {passo && (
        <div className="mx-2 mt-3 flex flex-col gap-2 border-t border-dashed border-stone-500 pt-3 [&>button]:relative">
          {pedido.tipo === "entrega" &&
            (pedido.status === "pronto" || pedido.status === "saiu_para_entrega") && (
              <ChamarEntregador pedido={pedido} aoGravar={aoGravar} />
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
