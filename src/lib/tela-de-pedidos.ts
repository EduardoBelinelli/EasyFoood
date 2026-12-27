import type { Etapa } from "./etapas";
import type { ListaPedidos, PedidoPainel } from "./pedidos-painel";

/** Por quanto tempo, depois de um cartão sair do lugar, os botões ignoram toques. */
const PAUSA = 400;

export type Tela = ListaPedidos & {
  /** Ids dos pedidos com a etapa ainda sendo gravada. */
  salvando: string[];
};

/** "" se gravou, o aviso se falhou, ou a etapa em que o pedido já estava. */
type Resultado = string | { etapa: Etapa };

type Opcoes = {
  inicial: ListaPedidos;
  gravar: (id: string, de: Etapa, para: Etapa) => Promise<Resultado>;
  aoMudar: (tela: Tela) => void;
};

/** A última lista que esta aba mostrou, e a hora da página mais nova que ela abriu. */
let ultima: { lojaId: string; aberta: number; lista: ListaPedidos } | null = null;

export function lembrarLista(lojaId: string, aberta: number, lista: ListaPedidos) {
  const antes = ultima?.lojaId === lojaId ? ultima.aberta : 0;
  ultima = { lojaId, aberta: Math.max(aberta, antes), lista };
}

/**
 * Ao tocar em Voltar, o navegador reabre a página com a lista de quando ela foi aberta,
 * sem buscar de novo: os pedidos apareceriam em etapas por onde já passaram. Nesse
 * caso, vale a última lista mostrada.
 */
export function listaParaAbrir(lojaId: string, daPagina: ListaPedidos): ListaPedidos {
  return ultima?.lojaId === lojaId && daPagina.agora <= ultima.aberta
    ? ultima.lista
    : daPagina;
}

/**
 * O que a tela Pedidos mostra: a lista do servidor com as mudanças que ainda estão sendo
 * gravadas por cima. Assim, o cartão muda no toque, e uma lista antiga que chegue no meio
 * da gravação não o faz voltar.
 */
export function criarTelaDePedidos({ inicial, gravar, aoMudar }: Opcoes) {
  let lista = inicial;
  const mudancas = new Map<string, Pick<PedidoPainel, "status" | "atualizado_em">>();
  let ultimaMudanca = -Infinity;

  function mostrar() {
    aoMudar({
      agora: lista.agora,
      pedidos: lista.pedidos.map((pedido) => ({ ...pedido, ...mudancas.get(pedido.id) })),
      salvando: [...mudancas.keys()],
    });
  }

  function trocar(id: string, mudar: (pedido: PedidoPainel) => PedidoPainel) {
    const pedidos = lista.pedidos.map((p) => (p.id === id ? mudar(p) : p));
    lista = { ...lista, pedidos };
  }

  return {
    receber(nova: ListaPedidos) {
      lista = nova;
      mostrar();
    },

    /** Entre uma busca e outra, o "há 5 min" continua andando. */
    passarTempo(ms: number) {
      lista = { ...lista, agora: lista.agora + ms };
      mostrar();
    },

    /** Já gravado: mostra sem esperar a lista. */
    trocarEntregador(id: string, entregador: { id: string; nome: string } | null) {
      trocar(id, (pedido) => ({
        ...pedido,
        entregador_id: entregador?.id ?? null,
        entregador_nome: entregador?.nome ?? null,
      }));
      mostrar();
    },

    /**
     * Falso logo depois de uma mudança: no celular, o cartão de baixo sobe para o lugar
     * do que saiu, e um toque duplo avançaria outro pedido.
     */
    aceitaToque: () => performance.now() - ultimaMudanca >= PAUSA,

    /**
     * Muda na tela antes de gravar. Se falhar, desfaz só este pedido; se ele já estava em
     * outra etapa, vai para ela.
     */
    async mudar(pedido: PedidoPainel, para: Etapa): Promise<Resultado> {
      const { id, status: de } = pedido;
      if (mudancas.has(id)) return "";
      // O mais recente dos finalizados fica em primeiro.
      const horas = lista.pedidos.map((p) => Date.parse(p.atualizado_em) + 1);
      const atualizado_em = new Date(Math.max(lista.agora, ...horas)).toISOString();
      const mudanca = { status: para, atualizado_em };
      mudancas.set(id, mudanca);
      ultimaMudanca = performance.now();
      mostrar();

      let certa: typeof mudanca | null = null;
      try {
        const resultado = await gravar(id, de, para);
        if (typeof resultado === "object") {
          certa = { ...mudanca, status: resultado.etapa };
        } else if (!resultado) certa = mudanca;
        return resultado;
      } finally {
        mudancas.delete(id);
        // Uma lista mais nova pode já ter trazido um passo seguinte: esse vale.
        if (certa) trocar(id, (p) => (p.status === de ? { ...p, ...certa } : p));
        // O cartão saiu de novo do lugar, e outro desceu.
        if (certa !== mudanca) ultimaMudanca = performance.now();
        mostrar();
      }
    },
  };
}
