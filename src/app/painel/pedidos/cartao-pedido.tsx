"use client";

import { useTransition, type ReactNode } from "react";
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
    <li className="cupom w-full self-start">
      {/* O "after" cobre o papel todo: tocar em volta dos botões também abre. */}
      <button
        type="button"
        onClick={aoAbrir}
        className="flex w-full flex-col gap-1 px-2 text-left font-mono wrap-anywhere after:absolute after:inset-0"
      >
        <span className="mb-1 text-center text-2xl font-bold">
          PEDIDO Nº {pedido.numero}
        </span>
        <Linha rotulo="Cliente">{pedido.cliente_nome}</Linha>
        <Linha rotulo="Tipo">
          {pedido.tipo === "entrega" ? "Entrega" : "Retirada"}
        </Linha>
        {pedido.entrega_bairro && (
          <Linha rotulo="Bairro">{pedido.entrega_bairro}</Linha>
        )}
        <Linha rotulo="Pago">{haQuantoTempo(pedido.pago_em, agora)}</Linha>
        <span className={TRACEJADO} />
        {pedido.observacao && (
          <span className="w-fit rounded bg-amber-100 px-2 font-semibold text-amber-950">
            {pedido.observacao}
          </span>
        )}
        {pedido.pedido_itens.map((item, posicao) => (
          <span key={posicao} className="mb-1">
            <Valor centavos={item.preco_unitario_centavos * item.quantidade}>
              <span className="font-semibold">{item.quantidade}×</span> {item.nome}
            </Valor>
            <EscolhasItem escolhas={item.opcoes} />
            {item.observacao && (
              <span className="block w-fit rounded bg-amber-100 px-2 font-semibold text-amber-950">
                {item.observacao}
              </span>
            )}
          </span>
        ))}
        <span className={TRACEJADO} />
        <Valor centavos={pedido.subtotal_centavos}>Subtotal</Valor>
        {pedido.tipo === "entrega" && (
          <Valor centavos={pedido.taxa_entrega_centavos}>Taxa de entrega</Valor>
        )}
        <span className="text-xl font-bold">
          <Valor centavos={pedido.total_centavos}>TOTAL</Valor>
        </span>
        {!passo && (
          <>
            <span className={TRACEJADO} />
            <span className="text-center font-semibold">
              {pedido.status === "cancelado"
                ? "Cancelado"
                : textoDaEtapa(pedido.tipo, pedido.status)}
            </span>
          </>
        )}
      </button>
      {passo && (
        <div className="mx-2 mt-3 flex flex-col gap-2 border-t border-dashed border-stone-500 pt-3 [&>button]:relative">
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

const TRACEJADO = "my-2 border-t border-dashed border-stone-500";

/** O rótulo fica inteiro; o texto comprido quebra a linha. */
function Linha({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <span className="flex justify-between gap-2">
      <span className="shrink-0">{rotulo}</span>
      <span className="text-right">{children}</span>
    </span>
  );
}

/** O nome comprido quebra a linha; o preço fica inteiro. */
function Valor({ centavos, children }: { centavos: number; children: ReactNode }) {
  return (
    <span className="flex justify-between gap-2">
      <span>{children}</span>
      <span className="shrink-0 whitespace-nowrap">{centavosParaTexto(centavos)}</span>
    </span>
  );
}
