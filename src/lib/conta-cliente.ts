import "server-only";
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { after } from "next/server";
import { cache } from "react";
import { idValido } from "./cardapio";
import { guardarPorSlug } from "./cardapio-guardado";
import { corValida, COR_PADRAO, type Cor } from "./aparencia";
import type { Etapa } from "./etapas";
import type { Escolha } from "./opcoes";
import type { EnderecoEntrega, TipoPedido } from "./pedido";
import { mesmoUsuario, type DigitadoLogin } from "./login-cliente";
import { MAXIMO_PEDIDOS } from "./pedidos-navegador";
import { protegerSenha, senhaConfere } from "./senha-cliente";
import { slugValido } from "./slug";
import { criarClienteSecreto } from "./supabase/secreta";
import { normalizarTelefone } from "./telefone";

// A conta abre com usuário, telefone e senha, mas ninguém confirma por SMS quem é o
// dono do número. Por isso nada aqui devolve nome, endereço, bairro, referência ou
// observação de um pedido. O nome e os endereços da conta são só os que a pessoa salvou
// já dentro dela, e só vão para a tela de quem está com a conta aberta.

const SESSAO_EM_SEGUNDOS = 180 * 24 * 60 * 60;

const nomeDoCookie = (slug: string) => `cliente-${slug}`;

export type LojaDaConta = { id: string; nome: string; cor: Cor };
export type Conta = { id: string; lojaId: string; usuario: string; telefone: string };
export type EnderecoFavorito = {
  id: string;
  bairroId: string;
  bairro: string;
  rua: string;
  numero: string;
  /** Vazio se a pessoa não escreveu. */
  referencia: string;
};
/** Com o que a pessoa salvou: o nome, se já disse, e os endereços, do último usado ao mais antigo. */
export type ContaCompleta = Conta & {
  nome: string | null;
  enderecos: EnderecoFavorito[];
};
/** A sessão é o que o cookie guarda. Ela e o id nunca vão para a tela. */
export type ContaAberta = { conta: Conta; sessao: string };

export const buscarLoja = cache(
  guardarPorSlug("loja", async (slug): Promise<LojaDaConta | null> => {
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
  }),
);

export async function abrirSessao(slug: string, sessao: string) {
  (await cookies()).set(nomeDoCookie(slug), sessao, {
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

type ContaLida = Pick<ContaCompleta, "id" | "usuario" | "telefone" | "nome"> & {
  enderecos_favoritos: (Pick<EnderecoFavorito, "id" | "rua" | "numero" | "referencia"> & {
    bairro: { id: string; nome: string };
  })[];
};

/** Null sem conta. Cookie inválido, de outra loja ou de conta sem senha também. */
export async function buscarConta(slug: string): Promise<ContaCompleta | null> {
  if (!slugValido(slug)) return null;
  const sessao = (await cookies()).get(nomeDoCookie(slug))?.value;
  const loja = idValido(sessao) && (await buscarLoja(slug));
  if (!loja) return null;
  const { data, error } = await criarClienteSecreto()
    .from("clientes")
    .select(
      "id, usuario, telefone, nome, enderecos_favoritos(id, rua, numero, referencia, bairro:bairros_entrega(id, nome))",
    )
    .eq("sessao", sessao)
    .eq("loja_id", loja.id)
    .not("senha_hash", "is", null)
    .order("usado_em", { referencedTable: "enderecos_favoritos", ascending: false })
    .order("id", { referencedTable: "enderecos_favoritos" })
    .maybeSingle()
    .overrideTypes<ContaLida, { merge: false }>();
  if (error) throw new Error(`Falha ao ler a conta: ${error.message}`);
  return (
    data && {
      id: data.id,
      lojaId: loja.id,
      usuario: data.usuario,
      telefone: data.telefone,
      nome: data.nome,
      enderecos: data.enderecos_favoritos.map(
        ({ id, rua, numero, referencia, bairro }) => ({
          ...{ id, bairroId: bairro.id, bairro: bairro.nome },
          ...{ rua, numero, referencia },
        }),
      ),
    }
  );
}

/**
 * Null se o telefone já tem conta com senha. São dois comandos que o banco não deixa
 * passar duas vezes: criar a conta que não existe, ou completar a antiga enquanto a
 * senha está vazia. Uma senha já definida nunca é trocada aqui.
 */
export async function criarConta(
  lojaId: string,
  { usuario, telefone, senha }: DigitadoLogin,
): Promise<ContaAberta | null> {
  const sessao = randomUUID();
  const login = { usuario, senha_hash: await protegerSenha(senha), sessao };
  const clientes = () => criarClienteSecreto().from("clientes");

  const nova = await clientes()
    .upsert(
      { loja_id: lojaId, telefone, ...login },
      { onConflict: "loja_id,telefone", ignoreDuplicates: true },
    )
    .select("id")
    .maybeSingle();
  if (nova.error) throw new Error(`Falha ao criar a conta: ${nova.error.message}`);
  const { data, error } = nova.data
    ? nova
    : await clientes()
        .update(login)
        .eq("loja_id", lojaId)
        .eq("telefone", telefone)
        .is("senha_hash", null)
        .select("id")
        .maybeSingle();
  if (error) throw new Error(`Falha ao completar a conta: ${error.message}`);
  return data && { conta: { id: data.id, lojaId, usuario, telefone }, sessao };
}

/** Null se algum dos três não bate, sem dizer qual. */
export async function entrarNaConta(
  lojaId: string,
  { usuario, telefone, senha }: DigitadoLogin,
): Promise<ContaAberta | "bloqueada" | null> {
  const supabase = criarClienteSecreto();
  // Já conta como tentativa: ver sql/012_login_cliente.sql.
  const { data, error } = await supabase.rpc("tentar_entrar", {
    p_loja_id: lojaId,
    p_telefone: telefone,
  });
  if (error) throw new Error(`Falha ao contar a tentativa: ${error.message}`);
  if (data?.bloqueada) return "bloqueada";
  const confere = await senhaConfere(senha, data?.senha_hash ?? null);
  if (!confere || !mesmoUsuario(usuario, data.usuario)) return null;

  const zerada = await supabase
    .from("clientes")
    .update({ tentativas: 0, bloqueado_ate: null })
    .eq("id", data.id);
  if (zerada.error) {
    throw new Error(`Falha ao zerar as tentativas: ${zerada.error.message}`);
  }
  return {
    conta: { id: data.id, lojaId, usuario: data.usuario, telefone },
    sessao: data.sessao,
  };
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

/**
 * Para depois de o pedido ser criado, sem o cliente esperar: o favorito ganha a data de
 * agora e, com "favoritar", o endereço novo entra na conta (sql/016). Se falhar, fica só
 * no registro, sem o endereço.
 */
export function usarEnderecoDepois(
  conta: Conta,
  { bairro_id, rua, numero, referencia }: EnderecoEntrega,
  favoritar: boolean,
) {
  after(async () => {
    const { error } = await criarClienteSecreto().rpc("usar_endereco", {
      p_loja_id: conta.lojaId,
      p_cliente_id: conta.id,
      p_bairro_id: bairro_id,
      p_rua: rua,
      p_numero: numero,
      p_referencia: referencia,
      p_favoritar: favoritar,
    });
    if (error) {
      console.error("Falha ao salvar o endereço favorito:", error.code, error.message);
    }
  });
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
