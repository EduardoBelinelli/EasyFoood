"use client";

import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Janela } from "@/componentes/janela";
import type { PedidoPainel } from "@/lib/pedidos-painel";
import { mostrarTelefone } from "@/lib/telefone";
import { linkWhatsApp, mensagemDaEntrega } from "@/lib/whatsapp";
import { ERRO_SALVAR } from "../loja/mensagens";
import { buscarParaChamar, escolherEntregador, type ParaChamar } from "./acoes";
import { ERRO_ENTREGADORES } from "./mensagens";

type Props = { pedido: PedidoPainel; aoGravar?: () => Promise<void> };

/** O botão do cartão, que abre a janela. Não muda a etapa do pedido. */
export function ChamarEntregador({ pedido, aoGravar }: Props) {
  const [dados, setDados] = useState<ParaChamar | null>(null);
  const [erro, setErro] = useState("");
  const [abrindo, iniciar] = useTransition();
  const texto = pedido.entregador_nome
    ? "Chamar ou trocar entregador"
    : "Escolher entregador";

  // Busca a cada abertura: esta tela fica aberta o dia todo, e o endereço do cliente
  // não pode ir para um número que a loja já trocou ou excluiu.
  function abrir() {
    setErro("");
    iniciar(async () => {
      try {
        const resposta = await buscarParaChamar();
        if (resposta.ok) setDados(resposta.dados);
        else setErro(resposta.erro);
      } catch (falha) {
        unstable_rethrow(falha);
        setErro(ERRO_ENTREGADORES);
      }
    });
  }

  return (
    <>
      <button
        type="button"
        className="botao-leve w-full border border-stone-400"
        aria-label={`${texto}: pedido ${pedido.numero}`}
        disabled={abrindo}
        onClick={abrir}
      >
        {texto}
      </button>
      {erro && (
        <p role="alert" className="text-sm text-red-700">
          {erro}
        </p>
      )}
      {dados && (
        <JanelaEntregador
          pedido={pedido}
          dados={dados}
          aoGravar={aoGravar}
          aoFechar={() => setDados(null)}
        />
      )}
    </>
  );
}

type PropsJanela = Props & { dados: ParaChamar; aoFechar: () => void };

export function JanelaEntregador({ pedido, dados, aoGravar, aoFechar }: PropsJanela) {
  // Null até a pessoa tocar numa opção: vale o que está no pedido.
  const [tocado, setTocado] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const [salvando, iniciar] = useTransition();
  const { entregadores, loja, podeCadastrar } = dados;
  const marcado = entregadores.find(({ id }) => id === (tocado ?? pedido.entregador_id));

  // Sem isto, o foco abre na primeira opção, e as setas partem dela, não da marcada.
  const opcoes = useRef<HTMLDivElement>(null);
  useEffect(() => {
    opcoes.current?.querySelector<HTMLInputElement>(":checked")?.focus();
  }, []);

  function gravar(id: string | null) {
    setErro("");
    iniciar(async () => {
      try {
        const resposta = await escolherEntregador(pedido.id, id);
        if (!resposta.ok) {
          setErro(resposta.erro);
          return;
        }
        setTocado(id);
        await aoGravar?.();
      } catch (falha) {
        unstable_rethrow(falha);
        setErro(ERRO_SALVAR);
      }
    });
  }

  return (
    <Janela
      titulo={`Entregador do pedido nº ${pedido.numero}`}
      travada={salvando}
      aoFechar={aoFechar}
    >
      <div className="flex flex-col gap-4">
        {entregadores.length === 0 ? (
          <>
            <p>Nenhum entregador cadastrado.</p>
            {podeCadastrar && (
              <Link href="/painel/loja" className="botao">
                Cadastrar entregador
              </Link>
            )}
          </>
        ) : (
          <>
            <div
              ref={opcoes}
              role="radiogroup"
              aria-label="Entregadores"
              className="flex flex-col gap-2"
            >
              {entregadores.map(({ id, nome, whatsapp }) => (
                <label
                  key={id}
                  className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border border-stone-300 px-4 py-2 has-checked:border-destaque has-checked:bg-destaque-claro has-disabled:cursor-not-allowed"
                >
                  <input
                    type="radio"
                    name="entregador"
                    className="marcador rounded-full"
                    checked={id === marcado?.id}
                    disabled={salvando}
                    onChange={() => {
                      setErro("");
                      setTocado(id);
                    }}
                  />
                  <span className="flex min-w-0 flex-wrap items-center gap-x-3">
                    <span className="min-w-0 font-medium wrap-anywhere">{nome}</span>
                    <span className="text-stone-600">{mostrarTelefone(whatsapp)}</span>
                  </span>
                </label>
              ))}
            </div>
            {marcado && marcado.id === pedido.entregador_id ? (
              <>
                <p role="status" className="wrap-anywhere">
                  {marcado.nome} vai fazer esta entrega.
                </p>
                <a
                  href={linkWhatsApp(marcado.whatsapp, mensagemDaEntrega(pedido, loja))}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="botao"
                >
                  Enviar corrida no WhatsApp
                </a>
              </>
            ) : (
              <button
                type="button"
                className="botao"
                disabled={salvando || !marcado}
                onClick={() => marcado && gravar(marcado.id)}
              >
                Confirmar entregador
              </button>
            )}
          </>
        )}
        {erro && (
          <p role="alert" className="text-red-700">
            {erro}
          </p>
        )}
        {pedido.entregador_nome && (
          <button
            type="button"
            className="botao-leve"
            disabled={salvando}
            onClick={() => gravar(null)}
          >
            Tirar entregador
          </button>
        )}
        <button
          type="button"
          className="botao-leve"
          disabled={salvando}
          onClick={aoFechar}
        >
          Fechar
        </button>
      </div>
    </Janela>
  );
}
