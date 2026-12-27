"use client";

import type { Entregador } from "@/lib/entregadores";
import { proximoPasso, textoDaEtapa, type Etapa } from "@/lib/etapas";
import { haQuantoTempo } from "@/lib/horario";
import type { PedidoPainel } from "@/lib/pedidos-painel";
import { ChamarEntregador } from "./chamar-entregador";
import { Endereco, ItensDoCupom, Linha, Situacao, Titulo, TRACEJADO, Valores } from "./cupom";

type Props = {
  pedido: PedidoPainel;
  agora: number;
  /** Enquanto a etapa deste pedido está sendo gravada. */
  salvando?: boolean;
  /** Parado há tempo demais (urgencia.ts): papel avermelhado. */
  urgente?: boolean;
  /** Fora das colunas: mostra a etapa e, se for urgente, há quanto tempo está nela. */
  comEtapa?: boolean;
  /** O WhatsApp do cliente, com o aviso de que já pode retirar. */
  linkAvisar?: string | null;
  /** Falso logo depois de uma mudança de etapa: a ficha ignora o toque. */
  aceitaToque?: () => boolean;
  aoAbrir: () => void;
  aoMudar: (para: Etapa) => void;
  /** Recebe o entregador que acabou de ser gravado, ou null se foi tirado. */
  aoGravar?: (entregador: Entregador | null) => void;
};

export function CartaoPedido({
  pedido,
  agora,
  salvando = false,
  urgente = false,
  comEtapa = false,
  linkAvisar,
  aceitaToque = () => true,
  aoAbrir,
  aoMudar,
  aoGravar,
}: Props) {
  const passo = proximoPasso(pedido);

  return (
    <li
      className="cupom w-full self-start"
      data-urgente={urgente || undefined}
      onClickCapture={(e) => {
        // O segundo toque de um toque duplo cai na ficha que ficou embaixo do dedo.
        if (aceitaToque()) return;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {/* O "after" cobre o papel todo: tocar em volta dos botões também abre. */}
      <button
        type="button"
        onClick={aoAbrir}
        onKeyDown={(e) => {
          // Enter segurado na janela não a abre de novo quando ela fecha.
          if (e.repeat && e.key === "Enter") e.preventDefault();
        }}
        className="flex w-full flex-col gap-1 px-2 text-left font-mono wrap-anywhere after:absolute after:inset-0"
      >
        {pedido.status === "em_preparo" && (
          <span className="-mx-4 mb-1 flex items-center justify-center gap-2 bg-yellow-300 py-1 font-bold">
            <span className="size-2.5 animate-pulse rounded-full bg-stone-900 motion-reduce:animate-none" />
            EM PREPARO
          </span>
        )}
        {urgente && (
          <span className="text-center text-lg font-bold text-red-800">URGENTE</span>
        )}
        <Titulo numero={pedido.numero} />
        {comEtapa && (
          <Linha rotulo="Etapa">{textoDaEtapa(pedido.tipo, pedido.status)}</Linha>
        )}
        {comEtapa && urgente && (
          <Linha rotulo="Parado">{haQuantoTempo(pedido.atualizado_em, agora)}</Linha>
        )}
        <Linha rotulo="Cliente">{pedido.cliente_nome}</Linha>
        <Linha rotulo="Tipo">
          {pedido.tipo === "entrega" ? "Entrega" : "Retirada"}
        </Linha>
        {pedido.entregador_nome && (
          <Linha rotulo="Entregador">{pedido.entregador_nome}</Linha>
        )}
        <Linha rotulo="Pago">{haQuantoTempo(pedido.pago_em, agora)}</Linha>
        <Endereco pedido={pedido} />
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
          {linkAvisar && (
            <a
              href={linkAvisar}
              target="_blank"
              rel="noopener noreferrer"
              className="botao-leve relative w-full border border-stone-400"
              aria-label={`Avisar ${pedido.cliente_nome}: pedido ${pedido.numero}`}
            >
              Avisar
            </a>
          )}
          <button
            type="button"
            className="botao w-full px-3"
            aria-label={`${passo.botao}: pedido ${pedido.numero}`}
            disabled={salvando}
            onClick={() => aoMudar(passo.para)}
          >
            {passo.botao}
          </button>
        </div>
      )}
    </li>
  );
}
