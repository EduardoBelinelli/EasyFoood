import type { SupabaseClient } from "@supabase/supabase-js";
import type { ListaPedidos } from "./pedidos-painel";

/** De quanto em quanto tempo busca tudo quando a conexão ao vivo caiu. */
const INTERVALO = 15_000;
/** Com a conexão ativa, busca a cada 4 intervalos: 60 segundos. */
const VOLTAS_CONECTADO = 4;

export type Conexao = "conectando" | "ligada" | "caiu";

type Opcoes = {
  supabase: Pick<SupabaseClient, "channel" | "removeChannel" | "realtime">;
  lojaId: string;
  /** O que já está na tela: não conta como pedido novo. */
  inicial: ListaPedidos;
  /** Devolve null se falhar; a tela fica como está. */
  buscar: () => Promise<ListaPedidos | null>;
  aoReceber: (lista: ListaPedidos, chegouNovo: boolean) => void;
  aoMudarConexao: (conexao: Conexao) => void;
};

/**
 * Mantém a lista em dia. O aviso do Realtime só diz que algo mudou: a lista vem
 * sempre inteira do servidor e substitui a anterior, então nada se duplica.
 */
export function acompanharPedidos({
  supabase,
  lojaId,
  inicial,
  buscar,
  aoReceber,
  aoMudarConexao,
}: Opcoes) {
  const conhecidos = new Set(inicial.pedidos.map(({ id }) => id));
  let encerrado = false;

  // --- Busca: uma de cada vez. Quem pede durante uma busca ganha outra logo depois.
  let emAndamento: Promise<void> | null = null;
  let repetir = false;
  let descartar = false;

  async function buscarAteFicarEmDia() {
    try {
      do {
        repetir = false;
        descartar = false;
        const lista = await buscar();
        if (encerrado) return;
        if (!lista || descartar) continue;
        const chegouNovo = lista.pedidos.some(
          ({ id, status }) => status === "novo" && !conhecidos.has(id),
        );
        for (const { id } of lista.pedidos) conhecidos.add(id);
        aoReceber(lista, chegouNovo);
      } while (repetir);
    } finally {
      emAndamento = null;
    }
  }

  /** Depois de gravar, a busca que já estava no caminho traz a etapa antiga: descarta. */
  function atualizar(depoisDeGravar = false): Promise<void> {
    if (encerrado) return Promise.resolve();
    if (emAndamento) {
      repetir = true;
      descartar ||= depoisDeGravar;
      return emAndamento;
    }
    return (emAndamento = buscarAteFicarEmDia());
  }

  // --- Conexão ao vivo
  let conexao: Conexao = "conectando";
  let canal: ReturnType<SupabaseClient["channel"]> | null = null;

  function mudarConexao(nova: Conexao) {
    if (conexao === nova) return;
    conexao = nova;
    aoMudarConexao(nova);
  }

  async function conectar() {
    // Sem o login do restaurante, o RLS esconderia todos os avisos.
    await supabase.realtime.setAuth();
    if (encerrado || canal) return;
    const novo = supabase.channel(`pedidos-${lojaId}-${Math.random()}`, {
      // Só avisa que conectou quando já está mesmo ouvindo a tabela.
      config: { postgres_changes_options: { wait: true } },
    });
    canal = novo;
    novo
      .on(
        "postgres_changes",
        {
          event: "*", // o pedido nasce pendente e vira pago numa alteração
          schema: "public",
          table: "pedidos",
          filter: `loja_id=eq.${lojaId}`,
        },
        ({ new: linha }) => {
          if ("pagamento_status" in linha && linha.pagamento_status === "pendente") {
            return;
          }
          void atualizar();
        },
      )
      .subscribe((situacao) => {
        if (encerrado || canal !== novo) return;
        if (situacao === "SUBSCRIBED") {
          mudarConexao("ligada");
          void atualizar(); // o que chegou enquanto estava sem conexão
          return;
        }
        mudarConexao("caiu");
        // Nas quedas o Supabase tenta de novo sozinho; fechado, não.
        if (situacao === "CLOSED") canal = null;
      });
  }

  function tentarConectar() {
    conectar().catch(() => {
      if (!encerrado) mudarConexao("caiu");
    });
  }

  let voltas = 0;
  const relogio = setInterval(() => {
    if (!canal) tentarConectar();
    voltas += 1;
    if (conexao !== "ligada" || voltas % VOLTAS_CONECTADO === 0) void atualizar();
  }, INTERVALO);
  tentarConectar();

  return {
    atualizar,
    encerrar() {
      encerrado = true;
      clearInterval(relogio);
      if (canal) void supabase.removeChannel(canal);
    },
  };
}
