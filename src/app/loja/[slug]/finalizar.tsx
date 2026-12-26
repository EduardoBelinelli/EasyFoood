"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import {
  useState,
  useTransition,
  type InputHTMLAttributes,
  type SubmitEvent,
} from "react";
import { Campo } from "@/app/painel/cardapio/campo";
import { Janela } from "@/componentes/janela";
import { textoTaxa } from "@/lib/bairros";
import type { CardapioCliente } from "@/lib/dados-cliente";
import { centavosParaTexto } from "@/lib/dinheiro";
import {
  ERRO_ENVIAR,
  validarPedido,
  type DigitadoPedido,
  type ErrosPedido,
} from "@/lib/pedido";
import { guardarPedido } from "@/lib/pedidos-navegador";
import { enviarPedido } from "./acoes";
import type { useCarrinho } from "./usar-carrinho";

type Props = {
  cardapio: CardapioCliente;
  carrinho: ReturnType<typeof useCarrinho>;
  digitado: DigitadoPedido;
  aoMudar: (parte: Partial<DigitadoPedido>) => void;
  /** A mesma chave enquanto o conteúdo do pedido for o mesmo. */
  chaveDoEnvio: (conteudo: string) => string;
  aoVoltar: () => void;
};

export function Finalizar({
  cardapio,
  carrinho,
  digitado,
  aoMudar,
  chaveDoEnvio,
  aoVoltar,
}: Props) {
  const router = useRouter();
  const [erros, setErros] = useState<ErrosPedido>({});
  const [erroGeral, setErroGeral] = useState("");
  const [enviado, setEnviado] = useState(false);
  const [enviando, iniciar] = useTransition();

  const { itens, subtotal } = carrinho;
  const entrega = cardapio.aceitaEntrega && digitado.tipo === "entrega";
  // Se o bairro saiu da lista, volta para "Escolha o bairro".
  const bairro = cardapio.bairros.find(({ id }) => id === digitado.bairroId);
  const total = subtotal + (entrega && bairro ? bairro.taxaCentavos : 0);
  const minimo = cardapio.pedidoMinimoCentavos;
  const falta = entrega ? minimo - subtotal : 0;

  function enviar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    setErroGeral("");
    const pedido: DigitadoPedido = {
      ...digitado,
      tipo: entrega ? "entrega" : "retirada",
      bairroId: bairro?.id ?? "",
    };
    const validacao = validarPedido(pedido);
    setErros(validacao.ok ? {} : validacao.erros);
    if (!validacao.ok) return;

    const chave = chaveDoEnvio(JSON.stringify([validacao.dados, itens]));
    iniciar(async () => {
      try {
        const resposta = await enviarPedido(
          cardapio.slug,
          chave,
          pedido,
          itens,
          total,
        );
        if (resposta.ok) {
          setEnviado(true);
          if (!resposta.naConta) guardarPedido(cardapio.slug, resposta.codigo);
          carrinho.mudar([]);
          router.push(`/pedido/${resposta.codigo}`);
        } else {
          setErros(resposta.erros ?? {});
          setErroGeral(resposta.geral ?? "");
        }
      } catch (falha) {
        unstable_rethrow(falha);
        setErroGeral(ERRO_ENVIAR);
      }
    });
  }

  if (enviado) {
    return (
      <Janela titulo="Pedido enviado" travada aoFechar={aoVoltar}>
        <p role="status">Abrindo o pagamento...</p>
      </Janela>
    );
  }

  const campo = (
    nome: Exclude<keyof DigitadoPedido, "tipo" | "bairroId">,
    rotulo: string,
    extras: InputHTMLAttributes<HTMLInputElement>,
  ) => (
    <Campo rotulo={rotulo} erro={erros[nome]}>
      {(props) => (
        <input
          {...props}
          {...extras}
          value={digitado[nome]}
          onChange={(e) => aoMudar({ [nome]: e.target.value })}
        />
      )}
    </Campo>
  );

  return (
    <Janela titulo="Finalizar pedido" travada={enviando} aoFechar={aoVoltar}>
      <form
        method="post"
        noValidate
        onSubmit={enviar}
        className="flex flex-col gap-4"
      >
        {/* Trava os campos durante o envio, para nada digitado ficar de fora. */}
        <fieldset disabled={enviando} className="flex min-w-0 flex-col gap-3">
          {campo("nome", "Seu nome", { autoComplete: "name" })}
          {campo("telefone", "Telefone", {
            type: "tel",
            autoComplete: "tel",
            placeholder: "(11) 91234-5678",
          })}
          <div role="radiogroup" aria-label="Como receber">
            {(
              [
                ["retirada", "Retirar no local"],
                ["entrega", "Receber em casa"],
              ] as const
            ).map(
              ([tipo, texto]) =>
                (tipo === "retirada" || cardapio.aceitaEntrega) && (
                  <label
                    key={tipo}
                    className="flex min-h-11 items-center gap-3 py-1 font-medium"
                  >
                    <input
                      type="radio"
                      name="tipo"
                      className="size-5 shrink-0 accent-destaque"
                      checked={entrega === (tipo === "entrega")}
                      onChange={() => aoMudar({ tipo })}
                    />
                    <span className="min-w-0 wrap-anywhere">
                      {texto}
                      {tipo === "retirada" && cardapio.endereco && (
                        <span className="block text-sm font-normal text-stone-600">
                          {cardapio.endereco}
                        </span>
                      )}
                    </span>
                  </label>
                ),
            )}
          </div>
          {entrega && (
            <>
              <Campo rotulo="Bairro" erro={erros.bairroId}>
                {(props) => (
                  <>
                    <select
                      {...props}
                      aria-describedby={`${props.id}-ajuda ${props["aria-describedby"]}`}
                      value={bairro?.id ?? ""}
                      onChange={(e) => aoMudar({ bairroId: e.target.value })}
                    >
                      <option value="" disabled>
                        Escolha o bairro
                      </option>
                      {cardapio.bairros.map(({ id, nome, taxaCentavos }) => (
                        <option key={id} value={id}>
                          {nome} • {textoTaxa(taxaCentavos)}
                        </option>
                      ))}
                    </select>
                    <p id={`${props.id}-ajuda`} className="text-sm text-stone-600">
                      Seu bairro não aparece? A loja ainda não entrega nele.
                    </p>
                  </>
                )}
              </Campo>
              {campo("rua", "Rua", { autoComplete: "address-line1" })}
              {campo("numero", "Número", { autoComplete: "off" })}
              {campo("complemento", "Complemento (opcional)", {
                autoComplete: "off",
              })}
              {campo("referencia", "Ponto de referência (opcional)", {
                autoComplete: "off",
              })}
            </>
          )}
          {campo("observacao", "Observação do pedido (opcional)", {
            autoComplete: "off",
          })}
        </fieldset>

        <dl className="flex flex-col gap-1 border-t border-stone-200 pt-3">
          <Valor rotulo="Subtotal" valor={centavosParaTexto(subtotal)} />
          {entrega && (
            <Valor
              rotulo="Taxa de entrega"
              valor={
                bairro
                  ? centavosParaTexto(bairro.taxaCentavos)
                  : "Escolha o bairro"
              }
            />
          )}
          <div className="text-lg font-bold">
            <Valor rotulo="Total" valor={centavosParaTexto(total)} />
          </div>
        </dl>
        {falta > 0 && (
          <p role="status" className="font-medium text-red-700">
            Faltam {centavosParaTexto(falta)} para o pedido mínimo de entrega, que é{" "}
            {centavosParaTexto(minimo)}.
          </p>
        )}
        {erroGeral && (
          <p role="alert" className="text-red-700">
            {erroGeral}
          </p>
        )}
        <button
          type="submit"
          className="botao"
          disabled={
            enviando || !cardapio.aberta || itens.length === 0 || falta > 0
          }
        >
          {enviando ? "Enviando..." : "Ir para o pagamento"}
        </button>
        <button
          type="button"
          className="botao-leve"
          disabled={enviando}
          onClick={aoVoltar}
        >
          Voltar ao carrinho
        </button>
      </form>
    </Janela>
  );
}

function Valor({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt>{rotulo}</dt>
      <dd>{valor}</dd>
    </div>
  );
}
