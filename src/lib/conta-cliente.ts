import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { idValido } from "./cardapio";
import { corValida, COR_PADRAO, type Cor } from "./aparencia";
import type { Etapa } from "./etapas";
import type { Escolha } from "./opcoes";
import type { TipoPedido } from "./pedido";
import { MAXIMO_PEDIDOS } from "./pedidos-navegador";
import { slugValido } from "./slug";
import { criarClienteSecreto } from "./supabase/secreta";
import { normalizarTelefone } from "./telefone";

// A conta abre só com o telefone, sem confirmar quem é o dono do número. Por isso
// nada aqui devolve nome, endereço, bairro, referência ou observação de um pedido.

const SESSAO_EM_SEGUNDOS = 180 * 24 * 60 * 60;

const nomeDoCookie = (slug: string) => `cliente-${slug}`;

export type LojaDaConta = { id: string; nome: string; cor: Cor };
export type Conta = { id: string; lojaId: string; telefone: string };

export const buscarLoja = cache(
  async (slug: string): Promise<LojaDaConta | null> => {
    if (!slugValido(slug)) return null;
    const { data, error } = await criarClienteSecreto()
      .from("lojas")
      .select("id, nome, cor")
      .eq("slug", slug)
      .maybeSingle();
    if (error) throw new Error(`Falha ao ler a loja: ${error.message}`);
    return (
      data && {
        id: data.id,
        nome: data.nome,
        cor: corValida(data.cor) ? data.cor : COR_PADRAO,
      }
    );
  },
);

/** O id que está no cookie, ainda sem conferir se é de uma conta desta loja. */
export async function idDaSessao(slug: string): Promise<string | null> {
  if (!slugValido(slug)) return null;
  const id = (await cookies()).get(nomeDoCookie(slug))?.value;
  return idValido(id) ? id : null;
}

export async function abrirSessao(slug: string, id: string) {
  (await cookies()).set(nomeDoCookie(slug), id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSAO_EM_SEGUNDOS,
    path: "/",
  });
}

export async function fecharSessao(slug: string) {
  if (slugValido(slug)) (await cookies()).delete(nomeDoCookie(slug));
}

/** Null sem conta. Cookie inválido, de outra loja ou de conta excluída também. */
export async function buscarConta(slug: string): Promise<Conta | null> {
  const id = await idDaSessao(slug);
  const loja = id && (await buscarLoja(slug));
  if (!id || !loja) return null;
  const { data, error } = await criarClienteSecreto()
    .from("clientes")
    .select("id, telefone")
    .eq("id", id)
    .eq("loja_id", loja.id)
    .maybeSingle();
  if (error) throw new Error(`Falha ao ler a conta: ${error.message}`);
  return data && { id: data.id, lojaId: loja.id, telefone: data.telefone };
}

/**
 * Cria a conta ou abre a que já existe, num comando só: dois toques ao mesmo tempo
 * recebem a mesma conta.
 */
export async function criarOuAbrirConta(
  lojaId: string,
  telefone: string,
): Promise<string> {
  const { data, error } = await criarClienteSecreto()
    .from("clientes")
    .upsert({ loja_id: lojaId, telefone }, { onConflict: "loja_id,telefone" })
    .select("id")
    .single();
  if (error) throw new Error(`Falha ao abrir a conta: ${error.message}`);
  return data.id;
}

/**
 * Liga à conta os pedidos deste navegador que são da mesma loja, ainda não têm
 * conta e têm o mesmo telefone. Devolve os códigos dos que passaram.
 */
export async function passarParaConta(
  conta: Conta,
  codigos: string[],
): Promise<string[]> {
  if (codigos.length === 0) return [];
  const supabase = criarClienteSecreto();
  const { data, error } = await supabase
    .from("pedidos")
    .select("id, cliente_telefone")
    .eq("loja_id", conta.lojaId)
    .is("cliente_id", null)
    .in("codigo", codigos);
  if (error) throw new Error(`Falha ao ler os pedidos: ${error.message}`);
  const iguais = data
    .filter((p) => normalizarTelefone(p.cliente_telefone) === conta.telefone)
    .map(({ id }) => id);
  if (iguais.length === 0) return [];

  const passados = await supabase
    .from("pedidos")
    .update({ cliente_id: conta.id })
    .eq("loja_id", conta.lojaId)
    .is("cliente_id", null)
    .in("id", iguais)
    .select("codigo");
  if (passados.error) {
    throw new Error(`Falha ao passar os pedidos: ${passados.error.message}`);
  }
  return passados.data.map(({ codigo }) => codigo);
}

export type PedidoDaLista = {
  codigo: string;
  numero: number;
  criadoEm: string;
  status: Etapa;
  pagamento: "pendente" | "pago" | "estornado";
  tipo: TipoPedido;
  totalCentavos: number;
  itens: { nome: string; quantidade: number; opcoes: Escolha[] }[];
};

/** Só códigos com jeito de código, até o limite da lista do navegador. */
export function conferirCodigos(codigos: unknown): string[] {
  return Array.isArray(codigos)
    ? codigos.filter(idValido).slice(0, MAXIMO_PEDIDOS)
    : [];
}

/** Do mais novo para o mais antigo: os da conta ou os destes códigos. */
export async function buscarPedidosDaLista(
  lojaId: string,
  de: { clienteId: string } | { codigos: string[] },
): Promise<PedidoDaLista[]> {
  if ("codigos" in de && de.codigos.length === 0) return [];
  const daLoja = criarClienteSecreto()
    .from("pedidos")
    .select(
      "codigo, numero, criado_em, status, pagamento_status, tipo, total_centavos, pedido_itens(nome, quantidade, opcoes)",
    )
    .eq("loja_id", lojaId);
  const { data, error } = await (
    "codigos" in de
      ? daLoja.in("codigo", de.codigos)
      : daLoja.eq("cliente_id", de.clienteId)
  )
    .order("criado_em", { ascending: false })
    .order("nome", { referencedTable: "pedido_itens" })
    .order("id", { referencedTable: "pedido_itens" })
    .limit(MAXIMO_PEDIDOS);
  if (error) throw new Error(`Falha ao ler os pedidos: ${error.message}`);

  return data.map((pedido) => ({
    codigo: pedido.codigo,
    numero: pedido.numero,
    criadoEm: pedido.criado_em,
    status: pedido.status,
    pagamento: pedido.pagamento_status,
    tipo: pedido.tipo,
    totalCentavos: pedido.total_centavos,
    itens: pedido.pedido_itens.map(({ nome, quantidade, opcoes }) => ({
      nome,
      quantidade,
      opcoes: (opcoes as Escolha[]).map(({ grupo, nome }) => ({ grupo, nome })),
    })),
  }));
}
