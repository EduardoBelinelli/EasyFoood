import { idValido } from "./cardapio";
import { guardar, ler } from "./guardado";

const DOZE_HORAS = 12 * 60 * 60 * 1000;
export const MAXIMO_PEDIDOS = 30;

/** O resto do pedido não fica no navegador: vem do servidor, pelo código. */
type PedidoGuardado = { codigo: string; hora: number };

const chaveDosPedidos = (slug: string) => `pedidos:${slug}`;

/** Deixa de fora o que venceu e o que for inválido. */
export function pedidosQueValem(
  guardado: string | null,
  agora: number,
): PedidoGuardado[] {
  if (!guardado) return [];
  try {
    const lista: unknown = JSON.parse(guardado);
    if (!Array.isArray(lista)) return [];
    return lista
      .filter(
        (pedido) =>
          idValido(pedido?.codigo) &&
          typeof pedido.hora === "number" &&
          // Também vale para hora no futuro: o relógio do aparelho foi acertado.
          Math.abs(agora - pedido.hora) < DOZE_HORAS,
      )
      .map(({ codigo, hora }) => ({ codigo, hora }));
  } catch {
    return [];
  }
}

function mudar(
  slug: string,
  mudanca: (pedidos: PedidoGuardado[]) => PedidoGuardado[],
): string[] {
  const antes = ler(chaveDosPedidos(slug));
  const pedidos = mudanca(pedidosQueValem(antes, Date.now()));
  if (JSON.stringify(pedidos) !== (antes ?? "[]")) {
    guardar(chaveDosPedidos(slug), pedidos);
  }
  return pedidos.map(({ codigo }) => codigo);
}

/** Códigos dos pedidos das últimas 12 horas. Apaga da lista os que venceram. */
export const codigosGuardados = (slug: string) => mudar(slug, (antes) => antes);

export function guardarPedido(slug: string, codigo: string) {
  mudar(slug, (antes) =>
    [
      { codigo, hora: Date.now() },
      ...antes.filter((pedido) => pedido.codigo !== codigo),
    ].slice(0, MAXIMO_PEDIDOS),
  );
}

export function esquecerPedidos(slug: string, codigos: string[]) {
  mudar(slug, (antes) => antes.filter(({ codigo }) => !codigos.includes(codigo)));
}
