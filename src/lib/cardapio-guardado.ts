import "server-only";
import { unstable_cache, updateTag } from "next/cache";
import { slugValido } from "./slug";

// O que o cliente vê da loja fica guardado no servidor. Só dados públicos entram aqui:
// conta, sessão, pedido e carrinho, nunca. Quem decide preço, estoque e loja aberta
// continua sendo o banco, na hora do pedido.

const SEGUNDOS = 60;

const etiqueta = (slug: string) => `cardapio:${slug}`;

/** O Next não guarda o que termina em erro: assim, "não existe" também não fica. */
class LojaNaoExiste extends Error {}

/**
 * Guarda por endereço da loja o que "ler" devolve. Null (a loja não existe) e falha do
 * banco nunca são guardados.
 */
export function guardarPorSlug<T extends object>(
  nome: string,
  ler: (slug: string) => Promise<T | null>,
): (slug: string) => Promise<T | null> {
  async function lerComHora(slug: string) {
    const lidoEm = Date.now();
    const dados = await ler(slug);
    if (!dados) throw new LojaNaoExiste(slug);
    return { dados, lidoEm };
  }

  return async (slug) => {
    if (!slugValido(slug)) return null;
    const guardado = unstable_cache(lerComHora, [nome], {
      tags: [etiqueta(slug)],
      revalidate: SEGUNDOS,
    });
    try {
      const { dados, lidoEm } = await guardado(slug);
      // Vencido, o Next ainda devolve o valor antigo uma vez, e só depois lê de novo.
      // Pode ser de horas atrás: aqui, quem abre espera o de agora.
      return Date.now() - lidoEm < SEGUNDOS * 1000 ? dados : await ler(slug);
    } catch (falha) {
      if (falha instanceof LojaNaoExiste) return null;
      throw falha;
    }
  };
}

/** Só em ações do servidor: a próxima leitura desta loja vem do banco. */
export function vencerCardapio(slug: string) {
  if (slugValido(slug)) updateTag(etiqueta(slug));
}
