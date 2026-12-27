"use client";

import { useEffect, useRef } from "react";
import { useConfirmacao } from "@/componentes/confirmacao";
import { Janela } from "@/componentes/janela";
import { podeMudar, proximoPasso, type Etapa } from "@/lib/etapas";
import { dataEHora } from "@/lib/horario";
import type { PedidoPainel } from "@/lib/pedidos-painel";
import { normalizarTelefone } from "@/lib/telefone";
import { linkWhatsApp, mensagemAoCliente } from "@/lib/whatsapp";
import { ItensDoCupom, Linha, Situacao, Titulo, TRACEJADO, Valores } from "./cupom";

type Props = {
  pedido: PedidoPainel;
  nomeLoja: string;
  erro: string;
  /** Enquanto uma etapa deste pedido está sendo gravada. */
  salvando?: boolean;
  /** Falso logo depois de uma mudança de etapa. */
  aceitaToque?: () => boolean;
  aoMudar: (para: Etapa) => void;
  aoCancelar: () => void;
  aoFechar: () => void;
};

export function DetalhesPedido({
  pedido,
  nomeLoja,
  erro,
  salvando = false,
  aceitaToque = () => true,
  aoMudar,
  aoCancelar,
  aoFechar,
}: Props) {
  const { perguntar, confirmacao } = useConfirmacao();
  const passo = proximoPasso(pedido);
  const telefone = normalizarTelefone(pedido.cliente_telefone);

  // No último passo, o botão que estava com o foco some: o foco vai para "Fechar".
  const botaoFechar = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (document.activeElement === document.body) botaoFechar.current?.focus();
  }, [pedido.status]);

  const cancelar = () =>
    perguntar({
      titulo: `Cancelar o pedido nº ${pedido.numero}?`,
      texto: "O valor não é devolvido sozinho: combine a devolução com o cliente.",
      acao: "Cancelar pedido",
      aoConfirmar: aoCancelar,
    });

  return (
    <Janela
      titulo={`Pedido nº ${pedido.numero}`}
      travada={false}
      aoFechar={aoFechar}
      cupom
    >
      {/* As mesmas partes do cartão, com cada tamanho de letra um degrau maior. */}
      <div className="flex min-h-0 flex-col gap-1 overflow-y-auto overscroll-contain px-2 pb-3 -outline-offset-3 font-mono text-lg wrap-anywhere [&_.text-2xl]:text-3xl [&_.text-sm]:text-base [&_.text-xl]:text-2xl">
        <h2 className="flex flex-col">
          <Titulo numero={pedido.numero} />
        </h2>
        <Situacao pedido={pedido} />
        <Linha rotulo="Pago em">{dataEHora(pedido.pago_em)}</Linha>
        <Linha rotulo="Cliente">{pedido.cliente_nome}</Linha>
        <Linha rotulo={telefone ? "WhatsApp" : "Telefone"}>
          {/* O "after" dá a altura do toque sem afastar as linhas. */}
          <a
            {...(telefone
              ? {
                  href: linkWhatsApp(telefone, mensagemAoCliente(pedido, nomeLoja)),
                  target: "_blank",
                  rel: "noopener noreferrer",
                  "aria-label": `Abrir o WhatsApp de ${pedido.cliente_nome}`,
                }
              : { href: `tel:${pedido.cliente_telefone.replace(/[^\d+]/g, "")}` })}
            className="relative font-medium text-destaque underline after:absolute after:inset-x-0 after:-inset-y-3"
          >
            {pedido.cliente_telefone}
          </a>
        </Linha>
        <Linha rotulo="Tipo">
          {pedido.tipo === "entrega" ? "Entrega" : "Retirada"}
        </Linha>
        {pedido.entregador_nome && (
          <Linha rotulo="Entregador">{pedido.entregador_nome}</Linha>
        )}
        {pedido.tipo === "entrega" && (
          <>
            <span className={TRACEJADO} />
            <span>ENTREGAR EM</span>
            <span className="text-xl font-bold">{pedido.endereco_entrega}</span>
            {pedido.entrega_referencia && (
              <span>Ponto de referência: {pedido.entrega_referencia}</span>
            )}
          </>
        )}
        <span className={TRACEJADO} />
        <ItensDoCupom pedido={pedido} comUnidade />
        <span className={TRACEJADO} />
        <Valores pedido={pedido} />
      </div>
      <div className="mx-2 flex flex-wrap gap-2 border-t border-dashed border-stone-500 pt-3">
        {erro && (
          <p role="alert" className="w-full text-red-700">
            {erro}
          </p>
        )}
        {passo && (
          // Com "disabled", o navegador tiraria o foco daqui a cada passo.
          <button
            type="button"
            className="botao aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
            aria-disabled={salvando}
            onClick={() => {
              if (!salvando) aoMudar(passo.para);
            }}
            onKeyDown={(e) => {
              // Enter segurado não avança um passo atrás do outro.
              if (e.repeat && e.key === "Enter") e.preventDefault();
            }}
          >
            {passo.botao}
          </button>
        )}
        <button
          ref={botaoFechar}
          type="button"
          className="botao-leve border border-stone-400"
          onClick={() => {
            // No último passo, "Fechar" toma o lugar do botão tocado: o segundo toque de
            // um toque duplo não pode fechar a janela.
            if (passo || aceitaToque()) aoFechar();
          }}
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
      {confirmacao}
    </Janela>
  );
}
