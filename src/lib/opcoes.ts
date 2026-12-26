import type { Grupo, Opcao } from "./cardapio";

/** O que o cliente recebe de cada opção. */
export type OpcaoCliente = Opcao & { descricao: string; foto: string | null };

/** O que o cliente recebe de cada grupo do produto. As regras só usam a Opcao. */
export type GrupoCliente<O extends Opcao = Opcao> = Pick<
  Grupo,
  "id" | "nome" | "minimo" | "maximo"
> & { opcoes: O[] };

/** Cópia guardada no pedido e mostrada nas telas. */
export type Escolha = { grupo: string; nome: string };

/** A regra do grupo em palavras, para o painel. */
export function regraDoGrupo({ minimo, maximo }: Pick<Grupo, "minimo" | "maximo">) {
  return `${minimo > 0 ? "Obrigatório" : "Opcional"}, ${
    maximo === 1 ? "escolhe 1" : `até ${maximo}`
  }`;
}

/** A mesma regra, para o cliente. */
export function textoEscolha(maximo: number): string {
  return maximo === 1 ? "Escolha 1 opção" : `Escolha até ${maximo} opções`;
}

/** Algum grupo obrigatório está sem nenhuma opção disponível: não dá para pedir. */
export function faltaOpcao(grupos: GrupoCliente[]): boolean {
  return grupos.some(
    ({ minimo, opcoes }) =>
      minimo > 0 && !opcoes.some(({ disponivel }) => disponivel),
  );
}

/** Produto mais a opção disponível mais barata de cada grupo obrigatório. */
export function menorPreco(precoProduto: number, grupos: GrupoCliente[]): number {
  return grupos.reduce((soma, { minimo, opcoes }) => {
    const precos = opcoes
      .filter(({ disponivel }) => disponivel)
      .map(({ preco_centavos }) => preco_centavos);
    return minimo > 0 && precos.length > 0 ? soma + Math.min(...precos) : soma;
  }, precoProduto);
}

/** Quantas opções deste grupo já foram escolhidas. */
export function quantasEscolhidas(grupo: GrupoCliente, escolhidas: string[]) {
  return grupo.opcoes.filter(({ id }) => escolhidas.includes(id)).length;
}

/** O que muda ao tocar numa opção. Devolve a mesma lista se não puder mudar. */
export function tocarOpcao(
  grupo: GrupoCliente,
  escolhidas: string[],
  id: string,
): string[] {
  if (escolhidas.includes(id)) {
    // Obrigatório de uma só: dá para trocar, não para ficar sem.
    return grupo.minimo > 0 && grupo.maximo === 1
      ? escolhidas
      : escolhidas.filter((escolhida) => escolhida !== id);
  }
  if (!grupo.opcoes.some((opcao) => opcao.id === id && opcao.disponivel)) {
    return escolhidas;
  }
  if (grupo.maximo === 1) {
    const doGrupo = grupo.opcoes.map((opcao) => opcao.id);
    return [...escolhidas.filter((escolhida) => !doGrupo.includes(escolhida)), id];
  }
  return quantasEscolhidas(grupo, escolhidas) < grupo.maximo
    ? [...escolhidas, id]
    : escolhidas;
}

/** O primeiro grupo obrigatório ainda sem escolha. */
export function grupoSemEscolha<G extends GrupoCliente>(grupos: G[], escolhidas: string[]) {
  return grupos.find(
    (grupo) => quantasEscolhidas(grupo, escolhidas) < grupo.minimo,
  );
}

/** Ao editar, só volta marcado o que ainda pode ser pedido. */
export function escolhasQueValem(grupos: GrupoCliente[], ids: string[]): string[] {
  return grupos.flatMap((grupo) => {
    const doGrupo = grupo.opcoes.filter(({ id }) => ids.includes(id));
    // O limite diminuiu: não dá para adivinhar com quais o cliente quer ficar.
    if (doGrupo.length > grupo.maximo) return [];
    return doGrupo.filter(({ disponivel }) => disponivel).map(({ id }) => id);
  });
}

/** Confere ids guardados com o cardápio atual e soma o preço das opções. */
export function conferirEscolhas(grupos: GrupoCliente[], ids: string[]) {
  const escolhas = grupos.flatMap((grupo) =>
    grupo.opcoes
      .filter(({ id }) => ids.includes(id))
      .map(({ nome, preco_centavos }) => ({
        grupo: grupo.nome,
        nome,
        preco_centavos,
      })),
  );
  return {
    escolhas,
    adicional: escolhas.reduce((soma, escolha) => soma + escolha.preco_centavos, 0),
    validas:
      escolhasQueValem(grupos, ids).length === ids.length &&
      !grupoSemEscolha(grupos, ids),
  };
}

/** Junta as escolhas do mesmo grupo, na ordem em que vieram. */
export function agruparEscolhas(escolhas: Escolha[]) {
  const nomes = new Map<string, string[]>();
  for (const { grupo, nome } of escolhas) {
    nomes.set(grupo, [...(nomes.get(grupo) ?? []), nome]);
  }
  return Array.from(nomes, ([grupo, lista]) => ({ grupo, nomes: lista.join(", ") }));
}
