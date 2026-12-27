import type { ReactNode } from "react";
import { EscolhasItem } from "@/componentes/escolhas-item";
import { centavosParaTexto } from "@/lib/dinheiro";
import { textoDaEtapa } from "@/lib/etapas";
import type { PedidoPainel } from "@/lib/pedidos-painel";

// As partes do cupom, iguais no cartão e na janela do pedido. Só usam <span>, porque
// no cartão ficam dentro de um botão. Quem usa empilha com "flex flex-col gap-1".

export const TRACEJADO = "my-2 border-t border-dashed border-stone-500";

export function Titulo({ numero }: { numero: number }) {
  return (
    <span className="mb-1 text-center text-2xl font-bold">PEDIDO Nº {numero}</span>
  );
}

export function Situacao({ pedido: { tipo, status } }: { pedido: PedidoPainel }) {
  return (
    <span className="text-center font-semibold">
      {status === "cancelado" ? "Cancelado" : textoDaEtapa(tipo, status)}
    </span>
  );
}

/** O rótulo fica inteiro; o texto comprido quebra a linha. */
export function Linha({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <span className="flex justify-between gap-2">
      <span className="shrink-0">{rotulo}</span>
      <span className="text-right">{children}</span>
    </span>
  );
}

/** Para onde levar, com o tracejado de cima. Nada na retirada. */
export function Endereco({ pedido }: { pedido: PedidoPainel }) {
  if (pedido.tipo !== "entrega") return null;
  return (
    <>
      <span className={TRACEJADO} />
      <span>ENTREGAR EM</span>
      <span className="text-xl font-bold">{pedido.endereco_entrega}</span>
      {pedido.entrega_referencia && (
        <span>Ponto de referência: {pedido.entrega_referencia}</span>
      )}
    </>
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

type PropsItens = {
  pedido: PedidoPainel;
  /** Mostra também o preço de cada unidade, quando há mais de uma. */
  comUnidade?: boolean;
};

/** A observação do pedido e os itens. */
export function ItensDoCupom({ pedido, comUnidade = false }: PropsItens) {
  return (
    <>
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
          {comUnidade && item.quantidade > 1 && (
            <span className="block text-sm text-stone-700">
              {centavosParaTexto(item.preco_unitario_centavos)} cada
            </span>
          )}
          <EscolhasItem escolhas={item.opcoes} />
          {item.observacao && (
            <span className="block w-fit rounded bg-amber-100 px-2 font-semibold text-amber-950">
              {item.observacao}
            </span>
          )}
        </span>
      ))}
    </>
  );
}

/** Como estão no banco: nada é recalculado aqui. */
export function Valores({ pedido }: { pedido: PedidoPainel }) {
  return (
    <>
      <Valor centavos={pedido.subtotal_centavos}>Subtotal</Valor>
      {pedido.cupom_codigo && (
        <Valor centavos={-pedido.desconto_centavos}>
          Desconto ({pedido.cupom_codigo})
        </Valor>
      )}
      {pedido.tipo === "entrega" && (
        <Valor centavos={pedido.taxa_entrega_centavos}>Taxa de entrega</Valor>
      )}
      <span className="text-xl font-bold">
        <Valor centavos={pedido.total_centavos}>TOTAL</Valor>
      </span>
    </>
  );
}
