"use server";

import { revalidatePath } from "next/cache";
import { exigirLoja, type Loja } from "@/lib/acesso";
import {
  ERRO_CATEGORIA_COM_PRODUTOS,
  ERRO_ESCOLHER_CATEGORIA,
  ERRO_GRUPO_EXCLUIDO,
  idValido,
  validarCategoria,
  validarGrupo,
  validarProduto,
  type DigitadoGrupo,
  type DigitadoProduto,
  type ErrosGrupo,
  type ErrosProduto,
} from "@/lib/cardapio";
import { ERRO_ENVIAR_FOTO } from "@/lib/foto";
import { vencerCardapio } from "@/lib/cardapio-guardado";
import {
  apagarFoto,
  apagarFotoDepois,
  conferirFoto,
  enviarFoto,
} from "@/lib/guardar-foto";
import { criarClienteServidor } from "@/lib/supabase/servidor";
import { ERRO_SALVAR } from "../loja/mensagens";

export type Resultado = { ok: true } | { ok: false; erro: string };
type ResultadoProduto =
  | { ok: true }
  | { ok: false; erros: ErrosProduto; geral?: string };
type ResultadoGrupo =
  | { ok: true }
  | { ok: false; erros: ErrosGrupo; geral?: string };

type ErroBanco = { code?: string; message: string };

const FALHA: Resultado = { ok: false, erro: ERRO_SALVAR };
/** Serve para o produto e para o grupo. */
const FALHA_FORMULARIO = { ok: false as const, erros: {}, geral: ERRO_SALVAR };

function registrar(oque: string, erro: ErroBanco) {
  console.error(`Falha ao ${oque}:`, erro.code, erro.message);
}

/** Tudo o que se grava aqui aparece para o cliente. */
function concluir({ slug }: Loja): { ok: true } {
  vencerCardapio(slug);
  revalidatePath("/painel/cardapio");
  return { ok: true };
}

/** Sem id, cria no fim da lista; com id, renomeia. */
export async function salvarCategoria(
  id: string | null,
  digitado: string,
): Promise<Resultado> {
  const loja = await exigirLoja();
  if (id !== null && !idValido(id)) return FALHA;
  const validacao = validarCategoria(digitado);
  if (!validacao.ok) return validacao;
  const { nome } = validacao;

  const supabase = await criarClienteServidor();
  let ordem = 0;
  if (!id) {
    const { data, error } = await supabase
      .from("categorias")
      .select("ordem")
      .eq("loja_id", loja.id)
      .order("ordem", { ascending: false })
      .limit(1)
      .maybeSingle<{ ordem: number }>();
    if (error) {
      registrar("ler as categorias", error);
      return FALHA;
    }
    if (data) ordem = data.ordem + 1;
  }

  const tabela = supabase.from("categorias");
  // O single() acusa erro se nenhuma linha foi gravada.
  const { error } = await (id
    ? tabela.update({ nome }).eq("id", id).eq("loja_id", loja.id)
    : tabela.insert({ nome, ordem, loja_id: loja.id })
  )
    .select("id")
    .single();
  if (error) {
    registrar("salvar a categoria", error);
    return FALHA;
  }
  return concluir(loja);
}

export async function excluirCategoria(id: string): Promise<Resultado> {
  const loja = await exigirLoja();
  if (!idValido(id)) return FALHA;

  const supabase = await criarClienteServidor();
  const { error } = await supabase
    .from("categorias")
    .delete()
    .eq("id", id)
    .eq("loja_id", loja.id);
  if (error) {
    // Quem barra é o banco: 23503, ou 23001 a partir do Postgres 18.
    if (error.code === "23503" || error.code === "23001") {
      return { ok: false, erro: ERRO_CATEGORIA_COM_PRODUTOS };
    }
    registrar("excluir a categoria", error);
    return FALHA;
  }
  return concluir(loja);
}

export async function moverCategoria(
  id: string,
  direcao: "subir" | "descer",
): Promise<Resultado> {
  return mover("categorias", id, direcao);
}

export async function moverGrupo(
  id: string,
  direcao: "subir" | "descer",
): Promise<Resultado> {
  return mover("grupos_opcoes", id, direcao);
}

async function mover(
  tabela: "categorias" | "grupos_opcoes",
  id: string,
  direcao: "subir" | "descer",
): Promise<Resultado> {
  const loja = await exigirLoja();
  if (!idValido(id) || (direcao !== "subir" && direcao !== "descer")) {
    return FALHA;
  }

  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from(tabela)
    .select("id, ordem")
    .eq("loja_id", loja.id)
    .order("ordem")
    .order("id")
    .overrideTypes<{ id: string; ordem: number }[], { merge: false }>();
  if (error) {
    registrar("ler a ordem", error);
    return FALHA;
  }

  const lista = [...data];
  const de = lista.findIndex((linha) => linha.id === id);
  const para = direcao === "subir" ? de - 1 : de + 1;
  // Já não existe ou já está na ponta: só atualiza a tela.
  if (de < 0 || para < 0 || para >= lista.length) return concluir(loja);
  [lista[de], lista[para]] = [lista[para], lista[de]];

  // Grava a posição de quem mudou. Se uma falhar, a próxima troca conserta.
  const gravacoes = await Promise.all(
    lista.flatMap((linha, ordem) =>
      linha.ordem === ordem
        ? []
        : supabase
            .from(tabela)
            .update({ ordem })
            .eq("id", linha.id)
            .eq("loja_id", loja.id),
    ),
  );
  const falhas = gravacoes.flatMap(({ error }) => error ?? []);
  if (falhas.length > 0) {
    for (const falha of falhas) registrar("mudar a ordem", falha);
    vencerCardapio(loja.slug); // as outras posições podem ter mudado
    return FALHA;
  }
  return concluir(loja);
}

/** Sem id, cria; com id, edita. Sem foto nova ou sem grupos, os atuais continuam. */
export async function salvarProduto(
  id: string | null,
  digitado: DigitadoProduto,
  foto: File | null,
  grupos: string[] | null = null,
): Promise<ResultadoProduto> {
  const loja = await exigirLoja();
  if (id !== null && !idValido(id)) return FALHA_FORMULARIO;
  if (grupos !== null && !(Array.isArray(grupos) && grupos.every(idValido))) {
    return FALHA_FORMULARIO;
  }
  const validacao = validarProduto(digitado);
  if (!validacao.ok) return validacao;

  const supabase = await criarClienteServidor();
  let fotoAntiga: string | null = null;
  let fotoNova: string | null = null;

  if (foto) {
    const conferida = await conferirFoto(foto);
    if (!conferida.ok) return { ok: false, erros: { foto: conferida.erro } };

    if (id) {
      const { data, error } = await supabase
        .from("produtos")
        .select("foto_caminho")
        .eq("id", id)
        .eq("loja_id", loja.id)
        .single<{ foto_caminho: string | null }>();
      if (error) {
        registrar("ler o produto", error);
        return FALHA_FORMULARIO;
      }
      fotoAntiga = data.foto_caminho;
    }

    // A foto vai antes: se falhar, nada muda no banco.
    fotoNova = await enviarFoto(supabase, loja.id, conferida);
    if (!fotoNova) return { ok: false, erros: { foto: ERRO_ENVIAR_FOTO } };
  }

  const { dados } = validacao;
  // Produto e grupos numa transação só. Acusa erro se o produto não existe mais.
  const { error } = await supabase.rpc("salvar_produto", {
    p_loja_id: loja.id,
    p_id: id,
    p_nome: dados.nome,
    p_descricao: dados.descricao,
    p_preco_centavos: dados.preco_centavos,
    p_categoria_id: dados.categoria_id,
    p_foto_caminho: fotoNova,
    p_grupos: grupos,
  });

  if (error) {
    // Sem código, a resposta se perdeu e o banco pode ter gravado: melhor
    // sobrar um arquivo do que um produto apontar para uma foto apagada.
    if (fotoNova && error.code) await apagarFoto(supabase, fotoNova);
    // O grupo foi excluído ou é de outra loja. A lista da tela se atualiza.
    if (error.code === "23503" && error.message.includes("produto_grupos")) {
      revalidatePath("/painel/cardapio");
      return { ok: false, erros: { grupos: ERRO_GRUPO_EXCLUIDO } };
    }
    // A categoria foi excluída ou é de outra loja.
    if (error.code === "23503") {
      return { ok: false, erros: { categoriaId: ERRO_ESCOLHER_CATEGORIA } };
    }
    registrar("salvar o produto", error);
    return FALHA_FORMULARIO;
  }

  if (fotoAntiga) apagarFotoDepois(supabase, fotoAntiga);
  return concluir(loja);
}

/** Sem id, cria no fim da lista; com id, edita. */
export async function salvarGrupo(
  id: string | null,
  digitado: DigitadoGrupo,
): Promise<ResultadoGrupo> {
  const loja = await exigirLoja();
  if (id !== null && !idValido(id)) return FALHA_FORMULARIO;
  const validacao = validarGrupo(digitado);
  if (!validacao.ok) return validacao;
  const { dados } = validacao;

  const supabase = await criarClienteServidor();
  let fotos: string[] = []; // das opções que saem do grupo
  if (id) {
    const { data, error } = await supabase
      .from("opcoes")
      .select("id, foto_caminho")
      .eq("grupo_id", id)
      .eq("loja_id", loja.id)
      .overrideTypes<{ id: string; foto_caminho: string | null }[], { merge: false }>();
    if (error) {
      registrar("ler as opções", error);
      return FALHA_FORMULARIO;
    }
    fotos = data.flatMap(({ id, foto_caminho }) =>
      foto_caminho && !dados.opcoes.some((opcao) => opcao.id === id)
        ? [foto_caminho]
        : [],
    );
  }

  // Grupo e opções numa transação só. Acusa erro se o grupo não existe mais.
  const { error } = await supabase.rpc("salvar_grupo", {
    p_loja_id: loja.id,
    p_id: id,
    p_nome: dados.nome,
    p_minimo: dados.minimo,
    p_maximo: dados.maximo,
    p_opcoes: dados.opcoes,
  });
  if (error) {
    registrar("salvar o grupo", error);
    return FALHA_FORMULARIO;
  }
  apagarFotoDepois(supabase, ...fotos);
  return concluir(loja);
}

/** O banco apaga junto as opções e tira o grupo dos produtos. */
export async function excluirGrupo(id: string): Promise<Resultado> {
  const loja = await exigirLoja();
  if (!idValido(id)) return FALHA;

  const supabase = await criarClienteServidor();
  const { data: grupo, error: falha } = await supabase
    .from("grupos_opcoes")
    .select("opcoes(foto_caminho)")
    .eq("id", id)
    .eq("loja_id", loja.id)
    .maybeSingle<{ opcoes: { foto_caminho: string | null }[] }>();
  if (falha) {
    registrar("ler o grupo", falha);
    return FALHA;
  }
  const { error } = await supabase
    .from("grupos_opcoes")
    .delete()
    .eq("id", id)
    .eq("loja_id", loja.id);
  if (error) {
    registrar("excluir o grupo", error);
    return FALHA;
  }
  const fotos = grupo?.opcoes.flatMap(({ foto_caminho }) => foto_caminho ?? []);
  apagarFotoDepois(supabase, ...(fotos ?? []));
  return concluir(loja);
}

/** Coloca ou troca a foto de uma opção. Com null, remove. */
export async function salvarFotoOpcao(
  id: string,
  foto: File | null,
): Promise<Resultado> {
  const loja = await exigirLoja();
  if (!idValido(id)) return FALHA;
  const conferida = foto === null ? null : await conferirFoto(foto);
  if (conferida && !conferida.ok) return conferida;

  const supabase = await criarClienteServidor();
  // O single() acusa erro se a opção não existe mais ou é de outra loja.
  const { data, error: falha } = await supabase
    .from("opcoes")
    .select("foto_caminho")
    .eq("id", id)
    .eq("loja_id", loja.id)
    .single<{ foto_caminho: string | null }>();
  if (falha) {
    registrar("ler a opção", falha);
    return FALHA;
  }

  let nova: string | null = null;
  if (conferida) {
    // A foto vai antes: se falhar, nada muda no banco.
    nova = await enviarFoto(supabase, loja.id, conferida);
    if (!nova) return { ok: false, erro: ERRO_ENVIAR_FOTO };
  }

  const { error } = await supabase
    .from("opcoes")
    .update({ foto_caminho: nova })
    .eq("id", id)
    .eq("loja_id", loja.id)
    .select("id")
    .single();
  if (error) {
    // Sem código, a resposta se perdeu e o banco pode ter gravado: melhor sobrar
    // um arquivo do que a opção apontar para uma foto apagada.
    if (nova && error.code) await apagarFoto(supabase, nova);
    registrar("salvar a foto da opção", error);
    return FALHA;
  }

  if (data.foto_caminho) apagarFotoDepois(supabase, data.foto_caminho);
  return concluir(loja);
}

export async function mudarDisponivel(
  id: string,
  disponivel: boolean,
): Promise<Resultado> {
  return gravarDisponivel("produtos", id, disponivel);
}

export async function mudarOpcaoDisponivel(
  id: string,
  disponivel: boolean,
): Promise<Resultado> {
  return gravarDisponivel("opcoes", id, disponivel);
}

async function gravarDisponivel(
  tabela: "produtos" | "opcoes",
  id: string,
  disponivel: boolean,
): Promise<Resultado> {
  const loja = await exigirLoja();
  if (!idValido(id) || typeof disponivel !== "boolean") return FALHA;

  const supabase = await criarClienteServidor();
  const { error } = await supabase
    .from(tabela)
    .update({ disponivel })
    .eq("id", id)
    .eq("loja_id", loja.id)
    .select("id")
    .single();
  if (error) {
    registrar("mudar a disponibilidade", error);
    return FALHA;
  }
  return concluir(loja);
}

export async function excluirProduto(id: string): Promise<Resultado> {
  const loja = await exigirLoja();
  if (!idValido(id)) return FALHA;

  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("produtos")
    .delete()
    .eq("id", id)
    .eq("loja_id", loja.id)
    .select("foto_caminho")
    .maybeSingle<{ foto_caminho: string | null }>();
  if (error) {
    registrar("excluir o produto", error);
    return FALHA;
  }
  if (data?.foto_caminho) apagarFotoDepois(supabase, data.foto_caminho);
  return concluir(loja);
}
