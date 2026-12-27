"use client";

import { unstable_rethrow } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  type ReactNode,
} from "react";
import { buscarPedidos } from "@/lib/busca-pedidos";
import { colunaDoPedido, COLUNAS, type Coluna, type Etapa } from "@/lib/etapas";
import { acompanharPedidos, type Conexao } from "@/lib/pedidos-ao-vivo";
import type { ListaPedidos, PedidoPainel } from "@/lib/pedidos-painel";
import { ativarSom, ouvirSom, somLigado, tocarAviso } from "@/lib/som";
import { criarClienteNavegador } from "@/lib/supabase/navegador";
import {
  criarTelaDePedidos,
  lembrarLista,
  listaParaAbrir,
  type Tela,
} from "@/lib/tela-de-pedidos";
import { MINUTOS_PARA_URGENCIA, pedidosUrgentes } from "@/lib/urgencia";
import { linkDaRetirada } from "@/lib/whatsapp";
import { ERRO_SALVAR } from "../loja/mensagens";
import { mudarEtapa } from "./acoes";
import { CartaoPedido } from "./cartao-pedido";
import { DetalhesPedido } from "./detalhes-pedido";
import { avisoNaoCancelado } from "./mensagens";

async function buscar(): Promise<ListaPedidos | null> {
  try {
    const resposta = await fetch("/painel/pedidos/dados", {
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (resposta.redirected) {
      window.location.assign(resposta.url); // o login venceu
      return null;
    }
    return resposta.ok ? await resposta.json() : null;
  } catch {
    return null;
  }
}

async function gravar(id: string, de: Etapa, para: Etapa) {
  try {
    const resposta = await mudarEtapa(id, de, para);
    if (resposta.ok) return "";
    return "etapa" in resposta ? { etapa: resposta.etapa } : resposta.erro;
  } catch (falha) {
    unstable_rethrow(falha);
    return ERRO_SALVAR;
  }
}

type Props = { lojaId: string; nomeLoja: string; inicial: ListaPedidos };
/** "completo" diz de qual pedido é, para fora da janela dele. */
type Falha = { id: string; texto: string; completo: string };

export function PainelPedidos({ lojaId, nomeLoja, inicial }: Props) {
  const [primeira] = useState(() => listaParaAbrir(lojaId, inicial));
  const [{ pedidos, agora, salvando }, setTela] = useState<Tela>({
    ...primeira,
    salvando: [],
  });
  const [tela] = useState(() =>
    criarTelaDePedidos({
      inicial: primeira,
      gravar,
      aoMudar(nova) {
        lembrarLista(lojaId, inicial.agora, nova);
        setTela(nova);
      },
    }),
  );
  const [conexao, setConexao] = useState<Conexao>("conectando");
  const [aba, setAba] = useState<Coluna | "urgencia" | "finalizados">("novo");
  const [busca, setBusca] = useState("");
  const campoBusca = useRef<HTMLInputElement>(null);
  const [abertoId, setAbertoId] = useState<string | null>(null);
  // Uma por pedido: o aviso de um não esconde o do outro.
  const [falhas, setFalhas] = useState<Falha[]>([]);
  const [, iniciar] = useTransition();
  const aoVivo = useRef<ReturnType<typeof acompanharPedidos>>(null);
  // No servidor, conta como ligado: o botão só aparece se faltar mesmo.
  const comSom = useSyncExternalStore(ouvirSom, somLigado, () => true);

  useEffect(() => {
    const acompanhamento = acompanharPedidos({
      supabase: criarClienteNavegador(),
      lojaId,
      inicial: primeira,
      buscar,
      aoReceber(lista, chegouNovo) {
        tela.receber(lista);
        if (chegouNovo) tocarAviso();
      },
      aoMudarConexao: setConexao,
    });
    aoVivo.current = acompanhamento;

    function voltou() {
      if (document.visibilityState === "visible") void acompanhamento.atualizar();
    }
    document.addEventListener("visibilitychange", voltou);
    return () => {
      document.removeEventListener("visibilitychange", voltou);
      acompanhamento.encerrar();
    };
  }, [lojaId, primeira, tela]);

  useEffect(() => {
    const passo = 30_000;
    const relogio = setInterval(() => tela.passarTempo(passo), passo);
    return () => clearInterval(relogio);
  }, [tela]);

  const naColuna = (coluna: Coluna) =>
    pedidos.filter((pedido) => colunaDoPedido(pedido) === coluna);
  const urgentes = pedidosUrgentes(pedidos, agora);
  const finalizados = pedidos
    .filter(({ status }) => status === "concluido" || status === "cancelado")
    .sort((a, b) => b.atualizado_em.localeCompare(a.atualizado_em));
  const novos = naColuna("novo").length;
  const aberto = pedidos.find(({ id }) => id === abertoId);
  const vendoFinalizados = aba === "finalizados";
  const vendoUrgentes = aba === "urgencia";
  const buscando = busca.trim() !== "";
  const achados = buscando ? buscarPedidos(pedidos, busca) : [];

  useEffect(() => {
    document.title = novos > 0 ? `(${novos}) Pedidos` : "Pedidos";
  }, [novos]);

  function mudar(pedido: PedidoPainel, para: Etapa) {
    const { id, numero } = pedido;
    setFalhas((antes) => antes.filter((falha) => falha.id !== id));
    // Fora da transição: o cartão muda já neste toque.
    const gravacao = tela.mudar(pedido, para);
    // Dentro dela: se o login venceu, a ida para /entrar chega ao Next.
    iniciar(async () => {
      const resultado = await gravacao;
      if (typeof resultado === "string" && resultado) {
        const completo = `Pedido nº ${numero}: ${resultado}`;
        setFalhas((antes) => [...antes, { id, texto: resultado, completo }]);
      } else if (resultado && para === "cancelado") {
        // Nas outras mudanças, basta o cartão ir para a etapa certa.
        const texto = avisoNaoCancelado(numero);
        setFalhas((antes) => [...antes, { id, texto, completo: texto }]);
      }
      void aoVivo.current?.atualizar(true);
    });
  }

  /** O próximo passo, no cartão e na janela, que fecha sem esperar a gravação. */
  function avancar(pedido: PedidoPainel, para: Etapa) {
    if (!tela.aceitaToque()) return;
    mudar(pedido, para);
    setAbertoId(null);
  }

  const cartao = (pedido: PedidoPainel) => (
    <CartaoPedido
      key={pedido.id}
      pedido={pedido}
      agora={agora}
      salvando={salvando.includes(pedido.id)}
      urgente={urgentes.includes(pedido)}
      comEtapa={vendoUrgentes || buscando}
      linkAvisar={linkDaRetirada(pedido, nomeLoja)}
      aceitaToque={tela.aceitaToque}
      aoAbrir={() => {
        setFalhas([]);
        setAbertoId(pedido.id);
      }}
      aoMudar={(para) => avancar(pedido, para)}
      aoGravar={(entregador) => {
        tela.trocarEntregador(pedido.id, entregador);
        void aoVivo.current?.atualizar(true);
      }}
    />
  );

  return (
    <div
      data-tela-larga
      // O layout pinta o fundo de vermelho. Sem urgência, seria alarme falso.
      data-urgencia={(vendoUrgentes && urgentes.length > 0 && !buscando) || undefined}
      className="group"
    >
      <div className="mb-4 flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="text-2xl font-bold group-data-urgencia:text-white">Pedidos</h1>
        <input
          ref={campoBusca}
          type="search"
          aria-label="Buscar por número ou nome"
          placeholder="Buscar por número ou nome"
          autoComplete="off"
          enterKeyHint="search"
          className="campo w-auto min-w-48 flex-1 placeholder:text-sm placeholder:text-stone-600 group-data-urgencia:focus-visible:outline-white sm:max-w-xs"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
        {!comSom && (
          <button
            type="button"
            className="botao-leve ml-auto border border-stone-400 group-data-urgencia:bg-white group-data-urgencia:focus-visible:outline-white"
            onClick={() => void ativarSom()}
          >
            Ativar som
          </button>
        )}
      </div>
      {conexao === "caiu" && (
        <p
          role="status"
          className="mb-4 rounded-lg bg-amber-100 p-3 font-medium text-amber-950"
        >
          Sem conexão ao vivo. Atualizando a cada 15 segundos.
        </p>
      )}

      <div role="group" aria-label="Etapas" className="-mx-4 mb-4 flex gap-1 overflow-x-auto px-4 py-1 group-data-urgencia:[scrollbar-color:var(--color-red-300)_transparent] md:mx-0 md:px-1">
        <Aba
          className="grow xl:grow-0"
          atual={vendoUrgentes}
          alerta={urgentes.length > 0}
          aoTocar={() => setAba("urgencia")}
        >
          Urgência ({urgentes.length})
        </Aba>
        <Aba
          className="hidden xl:block"
          atual={!vendoFinalizados && !vendoUrgentes}
          aoTocar={() => setAba("novo")}
        >
          Em andamento
        </Aba>
        {COLUNAS.map(({ coluna, titulo }) => (
          <Aba
            key={coluna}
            className="grow xl:hidden"
            atual={aba === coluna}
            aoTocar={() => setAba(coluna)}
          >
            {titulo} ({naColuna(coluna).length})
          </Aba>
        ))}
        <Aba
          className="grow xl:grow-0"
          atual={vendoFinalizados}
          aoTocar={() => setAba("finalizados")}
        >
          Finalizados
        </Aba>
      </div>

      <div role="status">
        {buscando && achados.length === 0 && (
          <div className="cartao flex flex-col items-start gap-2">
            <p className="wrap-anywhere">
              Nenhum pedido encontrado para “{busca.trim()}”.
            </p>
            <button
              type="button"
              className="botao"
              onClick={() => {
                setBusca("");
                campoBusca.current?.focus();
              }}
            >
              Limpar busca
            </button>
          </div>
        )}
      </div>
      {buscando ? (
        <ul className="grid gap-3 lg:grid-cols-3">{achados.map(cartao)}</ul>
      ) : vendoFinalizados ? (
        finalizados.length === 0 ? (
          <p className="cartao text-stone-600">Nenhum pedido finalizado hoje.</p>
        ) : (
          <ul className="grid gap-3 lg:grid-cols-3">{finalizados.map(cartao)}</ul>
        )
      ) : vendoUrgentes ? (
        urgentes.length === 0 ? (
          <p className="cartao text-stone-600">
            Nenhum pedido parado há mais de {MINUTOS_PARA_URGENCIA} minutos.
          </p>
        ) : (
          <ul className="grid gap-3 lg:grid-cols-3">{urgentes.map(cartao)}</ul>
        )
      ) : pedidos.length === finalizados.length ? (
        <p className="cartao text-stone-600">
          Nenhum pedido ainda. Quando um cliente pagar, ele aparece aqui.
        </p>
      ) : (
        <div className="xl:grid xl:grid-cols-5 xl:gap-4">
          {COLUNAS.map(({ coluna, titulo }) => {
            const daColuna = naColuna(coluna);
            return (
              <section
                key={coluna}
                aria-label={titulo}
                className={`min-w-0 xl:block ${aba === coluna ? "" : "hidden"}`}
              >
                <h2 className="mb-3 hidden text-lg font-bold xl:block">
                  {titulo} ({daColuna.length})
                </h2>
                {daColuna.length === 0 ? (
                  <p className="text-stone-600">Nenhum pedido nesta etapa.</p>
                ) : (
                  <ul className="flex flex-col gap-3">{daColuna.map(cartao)}</ul>
                )}
              </section>
            );
          })}
        </div>
      )}

      {aberto && (
        <DetalhesPedido
          pedido={aberto}
          nomeLoja={nomeLoja}
          erro={falhas
            .map((falha) => (falha.id === aberto.id ? falha.texto : falha.completo))
            .join(" ")}
          salvando={salvando.includes(aberto.id)}
          aceitaToque={tela.aceitaToque}
          aoMudar={(para) => avancar(aberto, para)}
          aoCancelar={() => mudar(aberto, "cancelado")}
          aoFechar={() => {
            setFalhas([]);
            setAbertoId(null);
          }}
        />
      )}
      {/* Preso na tela: o cartão pode ter mudado de coluna. */}
      {falhas.length > 0 && !aberto && (
        <div
          role="alert"
          className="fixed inset-x-4 bottom-barra z-20 mx-auto flex max-w-lg items-center justify-between gap-2 rounded-lg border border-red-700 bg-white p-3 text-red-700"
        >
          <div>
            {falhas.map((falha) => (
              <p key={falha.id}>{falha.completo}</p>
            ))}
          </div>
          <button
            type="button"
            className="botao-leve"
            onClick={() => setFalhas([])}
          >
            Fechar
          </button>
        </div>
      )}
    </div>
  );
}

function Aba({
  atual,
  alerta = false,
  className,
  aoTocar,
  children,
}: {
  atual: boolean;
  /** Texto vermelho. */
  alerta?: boolean;
  className: string;
  aoTocar: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={atual}
      onClick={aoTocar}
      className={`min-h-11 shrink-0 rounded-lg px-3 py-2 text-sm font-semibold whitespace-nowrap xl:px-4 xl:text-base ${className} ${
        atual
          ? "bg-destaque-claro"
          : "hover:bg-stone-100 group-data-urgencia:hover:bg-red-900"
      } ${
        alerta
          ? "text-red-700"
          : atual
            ? "text-destaque"
            : "text-stone-700 group-data-urgencia:text-white"
      } group-data-urgencia:focus-visible:outline-white`}
    >
      {children}
    </button>
  );
}
