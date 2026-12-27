"use server";

import { revalidatePath } from "next/cache";
import { buscarLojaDoDono, exigirDono, exigirUsuario, type Loja } from "@/lib/acesso";
import { corValida, type Cor, type ImagemLoja } from "@/lib/aparencia";
import {
  validarBairro,
  type DigitadoBairro,
  type ErrosBairro,
} from "@/lib/bairros";
import { buscarCep } from "@/lib/buscar-cep";
import { idValido } from "@/lib/cardapio";
import { vencerCardapio } from "@/lib/cardapio-guardado";
import type { LugarDoCep } from "@/lib/cep";
import { validarCupom, type DigitadoCupom, type ErrosCupom } from "@/lib/cupons";
import {
  montarEndereco,
  SEM_ENDERECO,
  validarDadosLoja,
  type ColunasDoEndereco,
  type DigitadoLoja,
  type ErrosLoja,
} from "@/lib/dados-loja";
import {
  validarEntregador,
  type DigitadoEntregador,
  type ErrosEntregador,
} from "@/lib/entregadores";
import { ERRO_ENVIAR_FOTO } from "@/lib/foto";
import {
  apagarFoto,
  apagarFotoDepois,
  conferirFoto,
  enviarFoto,
} from "@/lib/guardar-foto";
import { criarClienteServidor } from "@/lib/supabase/servidor";
import type { Resultado } from "../cardapio/acoes";
import { ERRO_CEP, ERRO_CEP_NAO_EXISTE, ERRO_SALVAR } from "./mensagens";

/** lugar: o que o CEP respondeu agora, para a tela mostrar o mesmo que o servidor usou. */
type ResultadoSalvar = { lugar?: LugarDoCep } & (
  | { ok: true }
  | { ok: false; erros: ErrosLoja; geral?: string }
);
type ResultadoBairro =
  | { ok: true }
  | { ok: false; erros: ErrosBairro; geral?: string };
type ResultadoEntregador =
  | { ok: true }
  | { ok: false; erros: ErrosEntregador; geral?: string };
type ResultadoCupom =
  | { ok: true }
  | { ok: false; erros: ErrosCupom; geral?: string };

const FALHA: Resultado = { ok: false, erro: ERRO_SALVAR };
const FALHA_BAIRRO: ResultadoBairro = { ok: false, erros: {}, geral: ERRO_SALVAR };

/**
 * O que gravar do endereço. Se algo mudou, a rua, o bairro, a cidade e o estado vêm do
 * CEP, buscado de novo aqui: o que a pessoa digitou só entra onde o CEP não traz nada.
 */
async function conferirEndereco(
  loja: Loja | null,
  digitado: Extract<ReturnType<typeof validarDadosLoja>, { ok: true }>["endereco"],
): Promise<
  | { ok: true; colunas: Partial<ColunasDoEndereco>; lugar?: LugarDoCep }
  | Extract<ResultadoSalvar, { ok: false }>
> {
  // Sem CEP, só muda a loja que tinha um. O endereço de antes do CEP fica como está.
  if (!digitado) return { ok: true, colunas: loja?.cep ? SEM_ENDERECO : {} };
  const { cep, numero, rua, bairro } = digitado;
  if (
    cep === loja?.cep &&
    numero === loja.endereco_numero &&
    rua === loja.endereco_rua &&
    bairro === loja.endereco_bairro
  ) {
    return { ok: true, colunas: {} };
  }

  const busca = await buscarCep(cep);
  if (!busca.ok) {
    return busca.motivo === "falha"
      ? { ok: false, erros: {}, geral: ERRO_CEP }
      : { ok: false, erros: { cep: ERRO_CEP_NAO_EXISTE } };
  }
  const { lugar } = busca;
  const completo = { ...lugar, rua: lugar.rua || rua, bairro: lugar.bairro || bairro };
  if (!completo.rua) return { ok: false, erros: { rua: "Escreva a rua." }, lugar };
  return { ok: true, colunas: montarEndereco(cep, numero, completo), lugar };
}

/** Cria a loja no primeiro acesso; depois, edita. */
export async function salvarLoja(
  digitado: DigitadoLoja,
): Promise<ResultadoSalvar> {
  const usuario = await exigirUsuario();
  const loja = await buscarLojaDoDono();
  const validacao = validarDadosLoja(digitado);
  if (!validacao.ok) return validacao;
  const endereco = await conferirEndereco(loja, validacao.endereco);
  if (!endereco.ok) return endereco;
  const dados = { ...validacao.dados, ...endereco.colunas };

  const supabase = await criarClienteServidor();
  const tabela = supabase.from("lojas");
  // O single() acusa erro se nenhuma linha foi gravada.
  const { error } = await (loja
    ? tabela.update(dados).eq("id", loja.id)
    : tabela.insert({ ...dados, dono_id: usuario.id })
  )
    .select("id")
    .single();

  if (error) {
    // 23505: valor repetido em coluna única.
    if (error.code === "23505" && error.message.includes("lojas_slug_key")) {
      return {
        ok: false,
        erros: { slug: "Esse endereço já está em uso. Escolha outro." },
      };
    }
    console.error("Falha ao salvar a loja:", error.code, error.message);
    return { ok: false, erros: {}, geral: ERRO_SALVAR };
  }

  // Se o endereço mudou, vence o antigo e o novo.
  if (loja) vencerCardapio(loja.slug);
  vencerCardapio(dados.slug);
  revalidatePath("/painel", "layout");
  return { ok: true, lugar: endereco.lugar };
}

/** Sem id, cadastra; com id, edita. */
export async function salvarBairro(
  id: string | null,
  digitado: DigitadoBairro,
): Promise<ResultadoBairro> {
  const loja = await exigirDono();
  if (id !== null && !idValido(id)) return FALHA_BAIRRO;
  const validacao = validarBairro(digitado);
  if (!validacao.ok) return validacao;
  const { dados } = validacao;

  const supabase = await criarClienteServidor();
  const tabela = supabase.from("bairros_entrega");
  // O single() acusa erro se nenhuma linha foi gravada.
  const { error } = await (id
    ? tabela.update(dados).eq("id", id).eq("loja_id", loja.id)
    : tabela.insert({ ...dados, loja_id: loja.id })
  )
    .select("id")
    .single();
  if (error) {
    // 23505: o banco não deixa repetir o nome na mesma loja.
    if (error.code === "23505") {
      return { ok: false, erros: { nome: "Você já cadastrou esse bairro." } };
    }
    console.error("Falha ao salvar o bairro:", error.code, error.message);
    return FALHA_BAIRRO;
  }
  vencerCardapio(loja.slug);
  revalidatePath("/painel/loja");
  return { ok: true };
}

export async function mudarBairroAtivo(
  id: string,
  ativo: boolean,
): Promise<Resultado> {
  const loja = await exigirDono();
  if (!idValido(id) || typeof ativo !== "boolean") return FALHA;

  const supabase = await criarClienteServidor();
  const { error } = await supabase
    .from("bairros_entrega")
    .update({ ativo })
    .eq("id", id)
    .eq("loja_id", loja.id)
    .select("id")
    .single();
  if (error) {
    console.error("Falha ao mudar o bairro:", error.code, error.message);
    return FALHA;
  }
  vencerCardapio(loja.slug);
  revalidatePath("/painel/loja");
  return { ok: true };
}

export async function excluirBairro(id: string): Promise<Resultado> {
  const loja = await exigirDono();
  if (!idValido(id)) return FALHA;

  const supabase = await criarClienteServidor();
  const { error } = await supabase
    .from("bairros_entrega")
    .delete()
    .eq("id", id)
    .eq("loja_id", loja.id);
  if (error) {
    console.error("Falha ao excluir o bairro:", error.code, error.message);
    return FALHA;
  }
  vencerCardapio(loja.slug);
  revalidatePath("/painel/loja");
  return { ok: true };
}

/** Sem id, cadastra; com id, edita. */
export async function salvarEntregador(
  id: string | null,
  digitado: DigitadoEntregador,
): Promise<ResultadoEntregador> {
  const loja = await exigirDono();
  const falha: ResultadoEntregador = { ok: false, erros: {}, geral: ERRO_SALVAR };
  if (id !== null && !idValido(id)) return falha;
  const validacao = validarEntregador(digitado);
  if (!validacao.ok) return validacao;
  const { dados } = validacao;

  const supabase = await criarClienteServidor();
  const tabela = supabase.from("entregadores");
  // O single() acusa erro se nenhuma linha foi gravada.
  const { error } = await (id
    ? tabela.update(dados).eq("id", id).eq("loja_id", loja.id)
    : tabela.insert({ ...dados, loja_id: loja.id })
  )
    .select("id")
    .single();
  if (error) {
    // 23505: o banco não deixa repetir o número na mesma loja.
    if (error.code === "23505") {
      return { ok: false, erros: { whatsapp: "Você já cadastrou esse número." } };
    }
    console.error("Falha ao salvar o entregador:", error.code, error.message);
    return falha;
  }
  revalidatePath("/painel/loja");
  return { ok: true };
}

export async function excluirEntregador(id: string): Promise<Resultado> {
  const loja = await exigirDono();
  if (!idValido(id)) return FALHA;

  const supabase = await criarClienteServidor();
  const { error } = await supabase
    .from("entregadores")
    .delete()
    .eq("id", id)
    .eq("loja_id", loja.id);
  if (error) {
    console.error("Falha ao excluir o entregador:", error.code, error.message);
    return FALHA;
  }
  revalidatePath("/painel/loja");
  return { ok: true };
}

/** Sem id, cria; com id, edita. Os cupons não ficam no cardápio guardado. */
export async function salvarCupom(
  id: string | null,
  digitado: DigitadoCupom,
): Promise<ResultadoCupom> {
  const loja = await exigirDono();
  const falha: ResultadoCupom = { ok: false, erros: {}, geral: ERRO_SALVAR };
  if (id !== null && !idValido(id)) return falha;
  const validacao = validarCupom(digitado);
  if (!validacao.ok) return validacao;
  const { dados } = validacao;

  const supabase = await criarClienteServidor();
  const tabela = supabase.from("cupons");
  // O single() acusa erro se nenhuma linha foi gravada.
  const { error } = await (id
    ? tabela.update(dados).eq("id", id).eq("loja_id", loja.id)
    : tabela.insert({ ...dados, loja_id: loja.id })
  )
    .select("id")
    .single();
  if (error) {
    // 23505: o banco não deixa repetir o código na mesma loja.
    if (error.code === "23505") {
      return { ok: false, erros: { codigo: "Você já tem um cupom com este código." } };
    }
    console.error("Falha ao salvar o cupom:", error.code, error.message);
    return falha;
  }
  revalidatePath("/painel/cupons");
  return { ok: true };
}

export async function mudarCupomAtivo(
  id: string,
  ativo: boolean,
): Promise<Resultado> {
  const loja = await exigirDono();
  if (!idValido(id) || typeof ativo !== "boolean") return FALHA;

  const supabase = await criarClienteServidor();
  const { error } = await supabase
    .from("cupons")
    .update({ ativo })
    .eq("id", id)
    .eq("loja_id", loja.id)
    .select("id")
    .single();
  if (error) {
    console.error("Falha ao mudar o cupom:", error.code, error.message);
    return FALHA;
  }
  revalidatePath("/painel/cupons");
  return { ok: true };
}

export async function excluirCupom(id: string): Promise<Resultado> {
  const loja = await exigirDono();
  if (!idValido(id)) return FALHA;

  const supabase = await criarClienteServidor();
  const { error } = await supabase
    .from("cupons")
    .delete()
    .eq("id", id)
    .eq("loja_id", loja.id);
  if (error) {
    console.error("Falha ao excluir o cupom:", error.code, error.message);
    return FALHA;
  }
  revalidatePath("/painel/cupons");
  return { ok: true };
}

/** Troca o banner ou o logo. Com null, remove. */
export async function salvarImagem(
  qual: ImagemLoja,
  foto: File | null,
): Promise<Resultado> {
  const loja = await exigirDono();
  if (qual !== "banner" && qual !== "logo") return FALHA;
  const coluna = `${qual}_caminho` as const;
  const antiga = loja[coluna];

  const supabase = await criarClienteServidor();
  let nova: string | null = null;
  if (foto !== null) {
    const conferida = await conferirFoto(foto);
    if (!conferida.ok) return conferida;
    // A imagem vai antes: se falhar, nada muda no banco.
    nova = await enviarFoto(supabase, loja.id, conferida);
    if (!nova) return { ok: false, erro: ERRO_ENVIAR_FOTO };
  }

  const { error } = await supabase
    .from("lojas")
    .update({ [coluna]: nova })
    .eq("id", loja.id)
    .select("id")
    .single();
  if (error) {
    // Sem código, a resposta se perdeu e o banco pode ter gravado: melhor sobrar
    // um arquivo do que a loja apontar para uma imagem apagada.
    if (nova && error.code) await apagarFoto(supabase, nova);
    console.error("Falha ao salvar a imagem:", error.code, error.message);
    return FALHA;
  }

  if (antiga) apagarFotoDepois(supabase, antiga);
  vencerCardapio(loja.slug);
  revalidatePath("/painel/loja");
  return { ok: true };
}

export async function mudarCor(cor: Cor): Promise<Resultado> {
  const loja = await exigirDono();
  if (!corValida(cor)) return FALHA;

  const supabase = await criarClienteServidor();
  const { error } = await supabase
    .from("lojas")
    .update({ cor })
    .eq("id", loja.id)
    .select("id")
    .single();
  if (error) {
    console.error("Falha ao mudar a cor:", error.code, error.message);
    return FALHA;
  }
  vencerCardapio(loja.slug);
  revalidatePath("/painel/loja");
  return { ok: true };
}
