"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import {
  useState,
  useTransition,
  type InputHTMLAttributes,
  type SubmitEvent,
} from "react";
import { Campo } from "@/app/painel/cardapio/campo";
import { ICONE_ESTRELA } from "@/componentes/icones";
import { Janela } from "@/componentes/janela";
import { textoTaxa } from "@/lib/bairros";
import type { ContaCompleta, EnderecoFavorito } from "@/lib/conta-cliente";
import type { CardapioCliente } from "@/lib/dados-cliente";
import { centavosParaTexto } from "@/lib/dinheiro";
import {
  ERRO_ENVIAR,
  MAXIMO_ENDERECOS,
  validarPedido,
  type DigitadoPedido,
  type ErrosPedido,
} from "@/lib/pedido";
import { guardarPedido } from "@/lib/pedidos-navegador";
import { enviarPedido } from "./acoes";
import { CupomDoPedido, type CupomNoPedido } from "./cupom-do-pedido";
import { TextoEndereco } from "./texto-endereco";
import type { useCarrinho } from "./usar-carrinho";

export type ContaNoPedido = Pick<ContaCompleta, "nome" | "telefone" | "enderecos">;

const OUTRO = "outro";

export type DigitadoNaTela = DigitadoPedido & {
  /** O id do endereço favorito ou OUTRO, depois que a pessoa escolhe. */
  favorito?: string;
  /** Salvar na conta o endereço digitado. */
  favoritar?: boolean;
  cupom?: CupomNoPedido;
};

type Props = {
  cardapio: CardapioCliente;
  carrinho: ReturnType<typeof useCarrinho>;
  /** Vazia para quem não entrou. */
  conta?: ContaNoPedido | null;
  digitado: DigitadoNaTela;
  aoMudar: (parte: Partial<DigitadoNaTela>) => void;
  /** A mesma chave enquanto o conteúdo do pedido for o mesmo. */
  chaveDoEnvio: (conteudo: string) => string;
  aoVoltar: () => void;
};

export function Finalizar({
  cardapio,
  carrinho,
  conta,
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
  const { favorito, favoritar, cupom, ...doPedido } = digitado;
  const favoritos = conta?.enderecos ?? [];
  // O bairro pausado não está no cardápio.
  const atendido = ({ bairroId }: EnderecoFavorito) =>
    cardapio.bairros.some(({ id }) => id === bairroId);
  // Sem escolha, ou se o escolhido deixou de servir, vale o primeiro que serve.
  const escolhido =
    entrega && favorito !== OUTRO
      ? (favoritos.find((e) => e.id === favorito && atendido(e)) ??
        favoritos.find(atendido))
      : undefined;
  const { bairroId, rua, numero, referencia } = escolhido ?? digitado;
  // Se o bairro saiu da lista, volta para "Escolha o bairro".
  const bairro = cardapio.bairros.find(({ id }) => id === bairroId);
  // O desconto só vale para os produtos que o servidor conferiu.
  const conferindo = cupom !== undefined && cupom.subtotal !== subtotal;
  const desconto = cupom && !conferindo ? cupom.desconto : 0;
  const total = subtotal - desconto + (entrega && bairro ? bairro.taxaCentavos : 0);
  const minimo = cardapio.pedidoMinimoCentavos;
  const falta = entrega ? minimo - subtotal : 0;

  function enviar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    setErroGeral("");
    const pedido: DigitadoPedido = {
      ...doPedido,
      tipo: entrega ? "entrega" : "retirada",
      bairroId: bairro?.id ?? "",
      ...{ rua, numero, referencia },
    };
    const validacao = validarPedido(pedido);
    setErros(validacao.ok ? {} : validacao.erros);
    if (!validacao.ok) return;

    const chave = chaveDoEnvio(JSON.stringify([validacao.dados, itens, cupom?.codigo]));
    iniciar(async () => {
      try {
        const resposta = await enviarPedido(
          cardapio.slug,
          chave,
          pedido,
          itens,
          total,
          escolhido ? "ja-favorito" : favoritar ? "favoritar" : undefined,
          cupom?.codigo,
        );
        if (resposta.ok) {
          setEnviado(true);
          if (!resposta.naConta) guardarPedido(cardapio.slug, resposta.codigo);
          carrinho.mudar([]);
          router.push(`/pedido/${resposta.codigo}`);
        } else {
          setErros(resposta.erros ?? {});
          setErroGeral(resposta.geral ?? "");
          if (cupom && resposta.cupom) {
            const { codigo } = cupom;
            const deNovo = resposta.cupom === "confere";
            aoMudar({ cupom: deNovo ? { codigo, desconto: 0 } : undefined });
          }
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
                ["entrega", "Receber em casa"],
                ["retirada", "Retirar no local"],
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
          {entrega && favoritos.length > 0 && (
            <div role="radiogroup" aria-labelledby="titulo-enderecos">
              <p id="titulo-enderecos" className="font-medium">
                Seus endereços
              </p>
              {favoritos.map((endereco) => (
                <label
                  key={endereco.id}
                  className="flex min-h-11 items-center gap-3 py-1"
                >
                  <input
                    type="radio"
                    name="endereco"
                    className="size-5 shrink-0 accent-destaque"
                    disabled={!atendido(endereco)}
                    checked={endereco === escolhido}
                    onChange={() => aoMudar({ favorito: endereco.id })}
                  />
                  <span className="min-w-0 wrap-anywhere">
                    <TextoEndereco endereco={endereco} />
                    {!atendido(endereco) && (
                      <span className="block text-sm font-medium">
                        A loja não está entregando neste bairro.
                      </span>
                    )}
                  </span>
                </label>
              ))}
              <label className="flex min-h-11 items-center gap-3 py-1 font-medium">
                <input
                  type="radio"
                  name="endereco"
                  className="size-5 shrink-0 accent-destaque"
                  checked={!escolhido}
                  onChange={() => aoMudar({ favorito: OUTRO })}
                />
                Outro endereço
              </label>
            </div>
          )}
          {entrega && !escolhido && (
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
              {campo("referencia", "Ponto de referência (opcional)", {
                autoComplete: "off",
              })}
              {conta &&
                (favoritos.length < MAXIMO_ENDERECOS ? (
                  <label className="flex min-h-11 items-center gap-2 font-medium has-checked:[&_path]:fill-current">
                    <input
                      type="checkbox"
                      className="marcador mr-1 rounded"
                      checked={favoritar === true}
                      onChange={(e) => aoMudar({ favoritar: e.target.checked })}
                    />
                    <span className="text-destaque">{ICONE_ESTRELA}</span>
                    Favoritar este endereço
                  </label>
                ) : (
                  <p className="text-sm text-stone-600">
                    Você já tem {MAXIMO_ENDERECOS} endereços favoritos. Remova um em
                    Perfil para salvar outro.
                  </p>
                ))}
            </>
          )}
          {campo("observacao", "Observação do pedido (opcional)", {
            autoComplete: "off",
          })}
        </fieldset>

        <CupomDoPedido
          slug={cardapio.slug}
          cupom={cupom}
          subtotal={subtotal}
          telefone={digitado.telefone}
          travado={enviando}
          aoMudar={(novo) => aoMudar({ cupom: novo })}
        />

        <dl className="flex flex-col gap-1 border-t border-stone-200 pt-3">
          <Valor rotulo="Subtotal" valor={centavosParaTexto(subtotal)} />
          {cupom && (
            <Valor
              rotulo="Desconto"
              valor={conferindo ? "Conferindo..." : centavosParaTexto(-desconto)}
            />
          )}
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
            enviando ||
            conferindo ||
            !cardapio.aberta ||
            itens.length === 0 ||
            falta > 0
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
