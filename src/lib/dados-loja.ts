import { textoParaCentavos } from "./dinheiro";
import { slugValido } from "./slug";

/** O que foi digitado no formulário, ainda sem conferir. */
export type DigitadoLoja = {
  nome: string;
  slug: string;
  telefone: string;
  endereco: string;
  aceitaEntrega: boolean;
  pedidoMinimo: string;
};

export type ErrosLoja = Partial<Record<keyof DigitadoLoja, string>>;

/** Pronto para gravar, com os nomes das colunas do banco. */
export type DadosLoja = {
  nome: string;
  slug: string;
  telefone: string;
  endereco: string;
  aceita_entrega: boolean;
  /** Sem entrega, não vem: o mínimo que já estava gravado continua. */
  pedido_minimo_centavos?: number;
};

export type ResultadoValidacao =
  | { ok: true; dados: DadosLoja }
  | { ok: false; erros: ErrosLoja };

/** Recebe Partial e confere os tipos porque a ação do servidor pode ser chamada por fora da tela. */
export function validarDadosLoja(
  digitado: Partial<DigitadoLoja> | null | undefined,
): ResultadoValidacao {
  const texto = (valor: unknown) =>
    typeof valor === "string" ? valor.trim() : "";

  const nome = texto(digitado?.nome);
  const slug = texto(digitado?.slug);
  const telefone = texto(digitado?.telefone);
  const endereco = texto(digitado?.endereco);
  const aceitaEntrega = digitado?.aceitaEntrega === true;
  const erros: ErrosLoja = {};

  if (!nome) erros.nome = "Escreva o nome da lanchonete.";
  else if (nome.length > 80) erros.nome = "Use no máximo 80 letras.";

  if (!slugValido(slug)) {
    erros.slug =
      "Use de 3 a 40 caracteres: letras minúsculas sem acento, números e hífen.";
  }

  if (telefone) {
    const numeros = telefone.replace(/\D/g, "").length;
    if (!/^[\d\s()+-]+$/.test(telefone) || numeros < 10 || numeros > 13) {
      erros.telefone = "Escreva o telefone com DDD, como (11) 91234-5678.";
    }
  }

  if (endereco.length > 200) erros.endereco = "Use no máximo 200 letras.";

  // Sem entrega, o pedido mínimo não aparece na tela. Vazio quer dizer sem mínimo.
  const minimo = aceitaEntrega ? texto(digitado?.pedidoMinimo) : "";
  const centavos = minimo ? textoParaCentavos(minimo) : 0;
  if (centavos === null) {
    erros.pedidoMinimo = "Escreva um valor como 20,00, ou deixe vazio.";
  }

  if (centavos === null || Object.keys(erros).length > 0) return { ok: false, erros };
  return {
    ok: true,
    dados: {
      nome,
      slug,
      telefone,
      endereco,
      aceita_entrega: aceitaEntrega,
      ...(aceitaEntrega && { pedido_minimo_centavos: centavos }),
    },
  };
}
