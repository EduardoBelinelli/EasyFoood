import type { Etapa } from "./etapas";
import type { ListaPedidos, PedidoPainel } from "./pedidos-painel";

/** Por quanto tempo, depois de um cartão sair do lugar, os botões ignoram toques. */
const PAUSA = 400;

export type Tela = ListaPedidos & {
  /** Ids dos pedidos com a etapa ainda sendo gravada. */
  salvando: string[];
};

type Opcoes = {
  inicial: ListaPedidos;
  /** Devolve o aviso para a pessoa, ou "" se gravou. */
  gravar: (id: string, de: Etapa, para: Etapa) => Promise<string>;
  aoMudar: (tela: Tela) => void;
};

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

    /** Muda na tela antes de gravar. Se falhar, desfaz só este pedido e devolve o aviso. */
    async mudar(pedido: PedidoPainel, para: Etapa): Promise<string> {
      const { id, status: de } = pedido;
      if (mudancas.has(id)) return "";
      // O mais recente dos finalizados fica em primeiro.
      const horas = lista.pedidos.map((p) => Date.parse(p.atualizado_em) + 1);
      const atualizado_em = new Date(Math.max(lista.agora, ...horas)).toISOString();
      const mudanca = { status: para, atualizado_em };
      mudancas.set(id, mudanca);
      ultimaMudanca = performance.now();
      mostrar();

      let gravou = false;
      try {
        const aviso = await gravar(id, de, para);
        gravou = !aviso;
        return aviso;
      } finally {
        mudancas.delete(id);
        // Uma lista mais nova pode já ter trazido um passo seguinte: esse vale.
        if (gravou) trocar(id, (p) => (p.status === de ? { ...p, ...mudanca } : p));
        else ultimaMudanca = performance.now(); // o cartão voltou, e outro desceu
        mostrar();
      }
    },
  };
}
