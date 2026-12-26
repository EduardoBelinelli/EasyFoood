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

export type Opcao = {
  id: string;
  nome: string;
  preco_centavos: number;
  disponivel: boolean;
};

/** A opção como o painel lê do banco. */
export type OpcaoPainel = Opcao & {
  descricao: string;
  foto_caminho: string | null;
};

export type Grupo = {
  id: string;
  nome: string;
  minimo: number;
  maximo: number;
  opcoes: OpcaoPainel[];
  /** Os produtos que usam este grupo. */
  produto_grupos: { produto_id: string }[];
};

/** O que foi digitado no formulário, ainda sem conferir. */
export type DigitadoProduto = {
  nome: string;
  descricao: string;
  preco: string;
  categoriaId: string;
};

export type ErrosProduto = Partial<
  Record<keyof DigitadoProduto | "foto" | "grupos", string>
>;

/** Pronto para gravar, com os nomes das colunas do banco. */
export type DadosProduto = {
  nome: string;
  descricao: string;
  preco_centavos: number;
  categoria_id: string;
};

export type DigitadoOpcao = {
  /** Null na opção nova. */
  id: string | null;
  nome: string;
  preco: string;
  /** Sem ela, a descrição gravada continua. */
  descricao?: string;
};

export type DigitadoGrupo = {
  nome: string;
  obrigatorio: boolean;
  maximo: string;
  opcoes: DigitadoOpcao[];
};

export type ErrosGrupo = {
  nome?: string;
  maximo?: string;
  lista?: string;
  /** Um por opção, na ordem da tela; vazio quando a opção está certa. */
  opcoes?: { nome?: string; preco?: string; descricao?: string }[];
};

export type DadosGrupo = {
  nome: string;
  minimo: number;
  maximo: number;
  opcoes: {
    id: string | null;
    nome: string;
    preco_centavos: number;
    descricao?: string;
  }[];
};

export const MAXIMO_OPCOES = 30;

export const ERRO_CATEGORIA_COM_PRODUTOS =
  "Mova ou exclua os produtos desta categoria primeiro.";
export const ERRO_ESCOLHER_CATEGORIA = "Escolha uma categoria.";
export const ERRO_GRUPO_EXCLUIDO =
  "Um dos grupos foi excluído. Confira os grupos e salve de novo.";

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
  if (descricao.length > 600) erros.descricao = "Use no máximo 600 letras.";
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

/** Preço a mais vazio ou zero quer dizer grátis. */
export function validarGrupo(
  digitado: Partial<DigitadoGrupo> | null | undefined,
): { ok: true; dados: DadosGrupo } | { ok: false; erros: ErrosGrupo } {
  const nome = texto(digitado?.nome);
  const maximo = texto(digitado?.maximo);
  const lista = Array.isArray(digitado?.opcoes) ? digitado.opcoes : [];
  const erros: ErrosGrupo = {};

  if (!nome) erros.nome = "Escreva o nome do grupo.";
  else if (nome.length > 60) erros.nome = "Use no máximo 60 letras.";
  if (!/^([1-9]|1\d|20)$/.test(maximo)) {
    erros.maximo = "Digite um número de 1 a 20.";
  }
  if (lista.length < 1) erros.lista = "Adicione pelo menos uma opção.";
  else if (lista.length > MAXIMO_OPCOES) {
    erros.lista = `Use no máximo ${MAXIMO_OPCOES} opções.`;
  }

  const errosOpcoes: NonNullable<ErrosGrupo["opcoes"]> = [];
  const opcoes = lista.slice(0, MAXIMO_OPCOES).map((opcao, posicao) => {
    const nome = texto(opcao?.nome);
    const preco = texto(opcao?.preco);
    const descricao = texto(opcao?.descricao);
    const centavos = preco ? textoParaCentavos(preco) : 0;
    const erro: (typeof errosOpcoes)[number] = {};
    if (!nome) erro.nome = "Escreva o nome da opção.";
    else if (nome.length > 60) erro.nome = "Use no máximo 60 letras.";
    if (centavos === null) erro.preco = "Digite um preço válido, como 4,00.";
    if (descricao.length > 200) erro.descricao = "Use no máximo 200 letras.";
    errosOpcoes[posicao] = erro;
    return {
      id: idValido(opcao?.id) ? opcao.id : null,
      nome,
      preco_centavos: centavos ?? 0,
      ...(opcao?.descricao !== undefined && { descricao }),
    };
  });
  if (errosOpcoes.some((erro) => Object.keys(erro).length > 0)) {
    erros.opcoes = errosOpcoes;
  }

  if (Object.keys(erros).length > 0) return { ok: false, erros };
  return {
    ok: true,
    dados: {
      nome,
      minimo: digitado?.obrigatorio === true ? 1 : 0,
      maximo: Number(maximo),
      opcoes,
    },
  };
}
