"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import {
  useRef,
  useState,
  useTransition,
  type InputHTMLAttributes,
  type SubmitEvent,
} from "react";
import { flushSync } from "react-dom";
import { Campo } from "@/app/painel/cardapio/campo";
import { ICONE_ESTRELA, ICONE_MAIS } from "@/componentes/icones";
import { Janela } from "@/componentes/janela";
import { textoTaxa } from "@/lib/bairros";
import { cepCompleto, mascararCep, perguntarCep } from "@/lib/cep";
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
import { preencherCep, type EnderecoComCep } from "./preencher-cep";
import { TextoEndereco } from "./texto-endereco";
import type { useCarrinho } from "./usar-carrinho";
import type { useCupom } from "./usar-cupom";

export type ContaNoPedido = Pick<ContaCompleta, "nome" | "telefone" | "enderecos">;

/** O CEP só ajuda a preencher: não vai no pedido nem no favorito. */
export type DigitadoNaTela = DigitadoPedido &
  EnderecoComCep & {
    /** O id do endereço favorito, depois que a pessoa escolhe. */
    favorito?: string;
    /** Usar um endereço novo, mesmo com favoritos. */
    outro?: boolean;
    /** Salvar na conta o endereço digitado. */
    favoritar?: boolean;
  };
type Mudanca = Partial<DigitadoNaTela>;

type Props = {
  cardapio: CardapioCliente;
  carrinho: ReturnType<typeof useCarrinho>;
  cupom: ReturnType<typeof useCupom>;
  /** Vazia para quem não entrou. */
  conta?: ContaNoPedido | null;
  digitado: DigitadoNaTela;
  /** A função recebe o digitado de agora: serve para a resposta que chega depois. */
  aoMudar: (parte: Mudanca | ((antes: DigitadoNaTela) => Mudanca)) => void;
  /** A mesma chave enquanto o conteúdo do pedido for o mesmo. */
  chaveDoEnvio: (conteudo: string) => string;
  aoVoltar: () => void;
};

export function Finalizar({
  cardapio,
  carrinho,
  cupom,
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
  const campoCep = useRef<HTMLInputElement>(null);

  const { itens, subtotal } = carrinho;
  const entrega = cardapio.aceitaEntrega && digitado.tipo === "entrega";
  const { favorito, favoritar } = digitado;
  // O nome da conta não muda. O servidor também usa o dela, e não o que vai daqui.
  const nome = conta?.nome ?? digitado.nome;
  const favoritos = conta?.enderecos ?? [];
  // O bairro pausado não está no cardápio.
  const atendido = ({ bairroId }: EnderecoFavorito) =>
    cardapio.bairros.some(({ id }) => id === bairroId);
  // Sem escolha, ou se o escolhido deixou de servir, vale o primeiro que serve.
  const serve =
    favoritos.find((e) => e.id === favorito && atendido(e)) ?? favoritos.find(atendido);
  const escolhido = entrega && !digitado.outro ? serve : undefined;
  const { bairroId, rua, numero, referencia } = escolhido ?? digitado;
  // Se o bairro saiu da lista, volta para "Escolha o bairro".
  const bairro = cardapio.bairros.find(({ id }) => id === bairroId);
  const total = subtotal - cupom.desconto + (entrega && bairro ? bairro.taxaCentavos : 0);
  const minimo = cardapio.pedidoMinimoCentavos;
  const falta = entrega ? minimo - subtotal : 0;

  function enviar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    setErroGeral("");
    const pedido: DigitadoPedido = {
      ...{ nome, telefone: digitado.telefone, observacao: digitado.observacao },
      tipo: entrega ? "entrega" : "retirada",
      bairroId: bairro?.id ?? "",
      ...{ rua, numero, referencia },
    };
    const validacao = validarPedido(pedido);
    setErros(validacao.ok ? {} : validacao.erros);
    if (!validacao.ok) return;

    // Sem chegar ao valor mínimo do cupom, o pedido vai sem ele.
    const codigo = (cupom.aplicado && cupom.codigo) || undefined;
    const chave = chaveDoEnvio(JSON.stringify([validacao.dados, itens, codigo]));
    iniciar(async () => {
      try {
        const resposta = await enviarPedido(
          cardapio.slug,
          chave,
          pedido,
          itens,
          total,
          escolhido ? "ja-favorito" : favoritar ? "favoritar" : undefined,
          codigo,
        );
        if (resposta.ok) {
          setEnviado(true);
          if (!resposta.naConta) guardarPedido(cardapio.slug, resposta.codigo);
          carrinho.mudar([]);
          cupom.tirar();
          router.push(`/pedido/${resposta.codigo}`);
        } else {
          setErros(resposta.erros ?? {});
          setErroGeral(resposta.geral ?? "");
          if (resposta.cupom === "sai") cupom.tirar();
          if (resposta.cupom === "confere") cupom.conferirDeNovo();
        }
      } catch (falha) {
        unstable_rethrow(falha);
        setErroGeral(ERRO_ENVIAR);
      }
    });
  }

  async function mudarCep(texto: string) {
    const cep = mascararCep(texto);
    if (cep === digitado.cep) return;
    const buscandoCep = cepCompleto(cep);
    aoMudar({ cep, buscandoCep, sobreCep: undefined, bairroFora: undefined });
    if (!buscandoCep) return;
    const pedido = { ...digitado, cep };
    const resposta = await perguntarCep(cep);
    aoMudar((antes) => preencherCep(antes, pedido, resposta, cardapio.bairros));
  }

  function trocarEndereco() {
    // Na hora, e não depois: o iPhone só abre o teclado se o foco vier junto do toque.
    flushSync(() => aoMudar({ outro: !digitado.outro }));
    campoCep.current?.focus(); // vazio ao voltar para o favorito
  }

  if (enviado) {
    return (
      <Janela titulo="Pedido enviado" travada aoFechar={aoVoltar}>
        <p role="status">Abrindo o pagamento...</p>
      </Janela>
    );
  }

  const campo = (
    qual: Exclude<keyof DigitadoPedido, "tipo" | "bairroId">,
    rotulo: string,
    extras: InputHTMLAttributes<HTMLInputElement>,
  ) => (
    <Campo rotulo={rotulo} erro={erros[qual]}>
      {(props) => (
        <input
          {...props}
          value={digitado[qual]}
          onChange={(e) => aoMudar({ [qual]: e.target.value })}
          {...extras}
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
          {campo(
            "nome",
            "Seu nome",
            conta?.nome
              ? { value: nome, readOnly: true, className: "campo bg-stone-100" }
              : { autoComplete: "name" },
          )}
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
            <div>
              <div className="flex min-h-11 items-center justify-between gap-3">
                <p id="titulo-enderecos" className="font-medium">
                  Seus endereços
                </p>
                {/* Se nenhum favorito serve, os campos já estão abertos e não há para
                    onde voltar. */}
                {serve && (
                  <button
                    type="button"
                    aria-label="Usar outro endereço"
                    aria-expanded={!escolhido}
                    className="flex size-11 shrink-0 items-center justify-center rounded-full border border-stone-300 text-destaque hover:bg-stone-100 aria-expanded:border-destaque aria-expanded:bg-destaque-claro"
                    onClick={trocarEndereco}
                  >
                    {ICONE_MAIS}
                  </button>
                )}
              </div>
              <div role="radiogroup" aria-labelledby="titulo-enderecos">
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
                      onChange={() => aoMudar({ favorito: endereco.id, outro: false })}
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
              </div>
            </div>
          )}
          {entrega && !escolhido && (
            <>
              <Campo rotulo="CEP (opcional)">
                {(props) => (
                  <>
                    <input
                      {...props}
                      ref={campoCep}
                      aria-describedby={`${props.id}-lugar`}
                      inputMode="numeric"
                      autoComplete="postal-code"
                      placeholder="00000-000"
                      value={digitado.cep}
                      onChange={(e) => mudarCep(e.target.value)}
                    />
                    <p
                      id={`${props.id}-lugar`}
                      role="status"
                      className="text-sm wrap-anywhere text-stone-600"
                    >
                      {digitado.buscandoCep ? "Buscando o CEP..." : digitado.sobreCep}
                      {digitado.bairroFora && !bairro && (
                        <span className="block font-medium text-amber-800">
                          Não achamos o bairro {digitado.bairroFora} na lista desta loja.
                          Escolha o bairro.
                        </span>
                      )}
                    </p>
                  </>
                )}
              </Campo>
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

        <dl className="flex flex-col gap-1 border-t border-stone-200 pt-3">
          <Valor rotulo="Subtotal" valor={centavosParaTexto(subtotal)} />
          {(cupom.conferindo || cupom.aplicado) && (
            <Valor
              rotulo={`Desconto (${cupom.codigo})`}
              valor={
                cupom.conferindo ? "Conferindo..." : centavosParaTexto(-cupom.desconto)
              }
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
        {cupom.recusa && (
          <p role="alert" className="text-red-700">
            {cupom.recusa.erro}
          </p>
        )}
        <button
          type="submit"
          className="botao"
          disabled={
            enviando ||
            cupom.conferindo ||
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
      <dt className="min-w-0 wrap-anywhere">{rotulo}</dt>
      <dd className="shrink-0">{valor}</dd>
    </div>
  );
}
