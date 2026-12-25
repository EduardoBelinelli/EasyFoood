import { textoParaCentavos } from "./dinheiro";

export type Categoria = { id: string; nome: string };

export type Produto = {
  id: string;
  categoria_id: string;
  nome: string;
  descricao: string;
  preco_centavos: number;
  foto_caminho: string | null;
  disponivel: boolean;
};

/** O que foi digitado no formulário, ainda sem conferir. */
export type DigitadoProduto = {
  nome: string;
  descricao: string;
  preco: string;
  categoriaId: string;
};

export type ErrosProduto = Partial<
  Record<keyof DigitadoProduto | "foto", string>
>;

/** Pronto para gravar, com os nomes das colunas do banco. */
export type DadosProduto = {
  nome: string;
  descricao: string;
  preco_centavos: number;
  categoria_id: string;
};

export const ERRO_CATEGORIA_COM_PRODUTOS =
  "Mova ou exclua os produtos desta categoria primeiro.";
export const ERRO_ESCOLHER_CATEGORIA = "Escolha uma categoria.";

const texto = (valor: unknown) =>
  typeof valor === "string" ? valor.trim() : "";

export function idValido(id: unknown): id is string {
  return (
    typeof id === "string" &&
    /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)
  );
}

export function validarCategoria(
  digitado: unknown,
): { ok: true; nome: string } | { ok: false; erro: string } {
  const nome = texto(digitado);
  if (!nome) return { ok: false, erro: "Escreva o nome da categoria." };
  if (nome.length > 80) return { ok: false, erro: "Use no máximo 80 letras." };
  return { ok: true, nome };
}

/** Recebe Partial e confere os tipos porque a ação do servidor pode ser chamada por fora da tela. */
export function validarProduto(
  digitado: Partial<DigitadoProduto> | null | undefined,
): { ok: true; dados: DadosProduto } | { ok: false; erros: ErrosProduto } {
  const nome = texto(digitado?.nome);
  const descricao = texto(digitado?.descricao);
  const centavos = textoParaCentavos(texto(digitado?.preco));
  const categoriaId = digitado?.categoriaId;
  const erros: ErrosProduto = {};

  if (!nome) erros.nome = "Escreva o nome do produto.";
  else if (nome.length > 80) erros.nome = "Use no máximo 80 letras.";
  if (descricao.length > 300) erros.descricao = "Use no máximo 300 letras.";
  if (!centavos) erros.preco = "Digite um preço válido, como 12,50.";
  if (!idValido(categoriaId)) erros.categoriaId = ERRO_ESCOLHER_CATEGORIA;

  if (!centavos || !idValido(categoriaId) || Object.keys(erros).length > 0) {
    return { ok: false, erros };
  }
  return {
    ok: true,
    dados: { nome, descricao, preco_centavos: centavos, categoria_id: categoriaId },
  };
}
