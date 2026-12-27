"use client";

import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Janela } from "@/componentes/janela";
import type { Entregador } from "@/lib/entregadores";
import type { PedidoPainel } from "@/lib/pedidos-painel";
import { mostrarTelefone } from "@/lib/telefone";
import { linkWhatsApp, mensagemDaEntrega } from "@/lib/whatsapp";
import { ERRO_SALVAR } from "../loja/mensagens";
import { buscarParaChamar, escolherEntregador, type ParaChamar } from "./acoes";
import { ERRO_ENTREGADORES } from "./mensagens";

type Props = {
  pedido: PedidoPainel;
  /** Recebe o entregador que acabou de ser gravado, ou null se foi tirado. */
  aoGravar?: (entregador: Entregador | null) => void;
};

/** O botão do cartão, que abre a janela. Não muda a etapa do pedido. */
export function ChamarEntregador({ pedido, aoGravar }: Props) {
  const [aberta, setAberta] = useState(false);
  const [dados, setDados] = useState<ParaChamar | null>(null);
  const [erro, setErro] = useState("");
  const [, iniciar] = useTransition();
  // Quem fecha e abre de novo não recebe a resposta da vez anterior.
  const vez = useRef(0);
  const texto = pedido.entregador_nome
    ? "Chamar ou trocar entregador"
    : "Escolher entregador";

  // Busca a cada abertura: esta tela fica aberta o dia todo, e o endereço do cliente
  // não pode ir para um número que a loja já trocou ou excluiu.
  function abrir() {
    const esta = ++vez.current;
    setAberta(true);
    setDados(null);
    setErro("");
    iniciar(async () => {
      let resposta: Awaited<ReturnType<typeof buscarParaChamar>>;
      try {
        resposta = await buscarParaChamar();
      } catch (falha) {
        unstable_rethrow(falha);
        resposta = { ok: false, erro: ERRO_ENTREGADORES };
      }
      if (vez.current !== esta) return;
      if (resposta.ok) setDados(resposta.dados);
      else setErro(resposta.erro);
    });
  }

  return (
    <>
      <button
        type="button"
        className="botao-leve w-full border border-stone-400"
        aria-label={`${texto}: pedido ${pedido.numero}`}
        onClick={abrir}
      >
        {texto}
      </button>
      {aberta && (
        <JanelaEntregador
          pedido={pedido}
          dados={dados}
          erroAoCarregar={erro}
          aoGravar={aoGravar}
          aoFechar={() => setAberta(false)}
        />
      )}
    </>
  );
}

type PropsJanela = Props & {
  /** Null enquanto carrega, ou se não carregou. */
  dados: ParaChamar | null;
  erroAoCarregar?: string;
  aoFechar: () => void;
};

export function JanelaEntregador({
  pedido,
  dados,
  erroAoCarregar = "",
  aoGravar,
  aoFechar,
}: PropsJanela) {
  // Null até a pessoa tocar numa opção: vale o que está no pedido.
  const [tocado, setTocado] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const [salvando, iniciar] = useTransition();
  const marcado = dados?.entregadores.find(
    ({ id }) => id === (tocado ?? pedido.entregador_id),
  );

  // Quando a lista chega, o foco vai para a opção marcada: as setas partem dela.
  const opcoes = useRef<HTMLDivElement>(null);
  const carregou = dados !== null;
  useEffect(() => {
    if (!carregou) return;
    const lista = opcoes.current;
    (lista?.querySelector<HTMLInputElement>(":checked") ?? lista?.querySelector("input"))
      ?.focus();
  }, [carregou]);

  function gravar(entregador: Entregador | null) {
    setErro("");
    iniciar(async () => {
      try {
        const resposta = await escolherEntregador(pedido.id, entregador?.id ?? null);
        if (!resposta.ok) {
          setErro(resposta.erro);
          return;
        }
        setTocado(entregador?.id ?? null);
        aoGravar?.(entregador);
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
        {!dados ? (
          !erroAoCarregar && <p role="status">Carregando...</p>
        ) : dados.entregadores.length === 0 ? (
          <>
            <p>Nenhum entregador cadastrado.</p>
            {dados.podeCadastrar && (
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
              {dados.entregadores.map(({ id, nome, whatsapp }) => (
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
                  href={linkWhatsApp(marcado.whatsapp, mensagemDaEntrega(pedido, dados.loja))}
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
                onClick={() => marcado && gravar(marcado)}
              >
                Confirmar entregador
              </button>
            )}
          </>
        )}
        {(erro || erroAoCarregar) && (
          <p role="alert" className="text-red-700">
            {erro || erroAoCarregar}
          </p>
        )}
        {dados && pedido.entregador_nome && (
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
