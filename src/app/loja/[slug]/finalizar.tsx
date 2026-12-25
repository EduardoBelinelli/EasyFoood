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
import type { CardapioCliente } from "@/lib/dados-cliente";
import { centavosParaTexto } from "@/lib/dinheiro";
import {
  ERRO_ENVIAR,
  validarPedido,
  type DigitadoPedido,
  type ErrosPedido,
} from "@/lib/pedido";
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
  const taxa = entrega ? cardapio.taxaEntregaCentavos : 0;
  const total = subtotal + taxa;

  function enviar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    setErroGeral("");
    const pedido: DigitadoPedido = {
      ...digitado,
      tipo: entrega ? "entrega" : "retirada",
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
    nome: "nome" | "telefone" | "email" | "endereco" | "observacao",
    rotulo: string,
    extras: InputHTMLAttributes<HTMLInputElement>,
    ajuda?: string,
  ) => (
    <Campo rotulo={rotulo} erro={erros[nome]}>
      {(props) => (
        <>
          <input
            {...props}
            {...extras}
            aria-describedby={`${props.id}-ajuda ${props["aria-describedby"]}`}
            value={digitado[nome]}
            onChange={(e) => aoMudar({ [nome]: e.target.value })}
          />
          {ajuda && (
            <p id={`${props.id}-ajuda`} className="text-sm text-stone-600">
              {ajuda}
            </p>
          )}
        </>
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
          {campo(
            "email",
            "E-mail",
            { type: "email", autoComplete: "email" },
            "Usado só para o pagamento.",
          )}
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
                    className="flex min-h-11 items-center gap-3 font-medium"
                  >
                    <input
                      type="radio"
                      name="tipo"
                      className="size-5 accent-destaque"
                      checked={entrega === (tipo === "entrega")}
                      onChange={() => aoMudar({ tipo })}
                    />
                    {texto}
                  </label>
                ),
            )}
          </div>
          {entrega &&
            campo("endereco", "Endereço completo", {
              autoComplete: "street-address",
              placeholder: "Rua, número, complemento e bairro",
            })}
          {campo("observacao", "Observação do pedido (opcional)", {
            autoComplete: "off",
          })}
        </fieldset>

        <dl className="flex flex-col gap-1 border-t border-stone-200 pt-3">
          <Valor rotulo="Subtotal" centavos={subtotal} />
          {entrega && <Valor rotulo="Taxa de entrega" centavos={taxa} />}
          <div className="text-lg font-bold">
            <Valor rotulo="Total" centavos={total} />
          </div>
        </dl>
        {erroGeral && (
          <p role="alert" className="text-red-700">
            {erroGeral}
          </p>
        )}
        <button
          type="submit"
          className="botao"
          disabled={enviando || !cardapio.aberta || itens.length === 0}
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

function Valor({ rotulo, centavos }: { rotulo: string; centavos: number }) {
  return (
    <div className="flex justify-between gap-3">
      <dt>{rotulo}</dt>
      <dd>{centavosParaTexto(centavos)}</dd>
    </div>
  );
}
