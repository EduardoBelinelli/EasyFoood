import { adicionarItem, type ItemCarrinho } from "./carrinho";
import type { Escolha, GrupoCliente } from "./opcoes";
import { novaChaveEnvio } from "./pedido";

/** O que foi guardado no pedido. O id da opção falta nos pedidos antigos. */
export type ItemDoPedido = {
  /** Null se o produto foi excluído. */
  produto_id: string | null;
  nome: string;
  quantidade: number;
  opcoes: (Escolha & { id?: string })[];
};

/**
 * Id da opção no cardápio de hoje. Se ela saiu ou agora tem outro nome, devolve um
 * id que não existe: o carrinho vê que uma escolha se perdeu e pede para refazer.
 */
function idDeHoje(
  grupos: GrupoCliente[],
  { id, grupo, nome }: Escolha & { id?: string },
  usados: string[],
): string {
  const achada = grupos
    .flatMap((atual) => atual.opcoes.map((opcao) => ({ ...opcao, grupo: atual.nome })))
    .find(
      (opcao) =>
        opcao.nome === nome &&
        (id ? opcao.id === id : opcao.grupo === grupo) &&
        !usados.includes(opcao.id),
    );
  return achada?.id ?? novaChaveEnvio();
}

const somar = (itens: ItemCarrinho[]) =>
  itens.reduce((soma, { quantidade }) => soma + quantidade, 0);

/** Itens para o carrinho, com o cardápio de hoje, e os nomes do que ficou de fora. */
export function repetirPedido(
  antigos: ItemDoPedido[],
  produtos: { id: string; grupos: GrupoCliente[] }[],
): { itens: ItemCarrinho[]; fora: string[] } {
  let itens: ItemCarrinho[] = [];
  const fora = new Set<string>();
  for (const antigo of antigos) {
    const produto = produtos.find(({ id }) => id === antigo.produto_id);
    if (!produto) {
      fora.add(antigo.nome);
      continue;
    }
    const opcoes: string[] = [];
    for (const escolha of antigo.opcoes) {
      opcoes.push(idDeHoje(produto.grupos, escolha, opcoes));
    }
    const novo: ItemCarrinho = {
      produtoId: produto.id,
      quantidade: antigo.quantidade,
      observacao: "", // nunca copia: pode ter dado pessoal
      opcoes,
    };
    const juntos = adicionarItem(itens, novo);
    // Passaria do máximo por linha: fica em duas, para não perder quantidade.
    itens =
      somar(juntos) === somar(itens) + novo.quantidade ? juntos : [...itens, novo];
  }
  return { itens, fora: [...fora] };
}

export const avisoFora = (nome: string) => `“${nome}” não está mais no cardápio.`;
