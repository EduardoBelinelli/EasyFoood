import { mascararCep, numerosDoCep, TAMANHOS, type LugarDoCep } from "./cep";
import { textoParaCentavos } from "./dinheiro";
import { slugValido } from "./slug";

/** O que foi digitado no formulário, ainda sem conferir. */
export type DigitadoLoja = {
  nome: string;
  telefone: string;
  cep: string;
  numero: string;
  /** A rua e o bairro só valem se o CEP não trouxer os dele. */
  rua: string;
  bairro: string;
  aceitaEntrega: boolean;
  pedidoMinimo: string;
};

export type ErrosLoja = Partial<Record<keyof DigitadoLoja, string>>;

/** Pronto para gravar, com os nomes das colunas do banco. */
type DadosLoja = {
  nome: string;
  telefone: string;
  aceita_entrega: boolean;
  /** Sem entrega, não vem: o mínimo que já estava gravado continua. */
  pedido_minimo_centavos?: number;
};

/** O que a pessoa informou do endereço. O resto vem do CEP. */
type EnderecoDigitado = { cep: string; numero: string; rua: string; bairro: string };

type ResultadoValidacao =
  /** Endereço null: o CEP ficou vazio. */
  | { ok: true; dados: DadosLoja; endereco: EnderecoDigitado | null }
  | { ok: false; erros: ErrosLoja };

/** Devolvem a mensagem de erro, ou undefined se serve. Já recebem sem espaço nas pontas. */
export function erroDoNome(nome: string): string | undefined {
  if (!nome) return "Escreva o nome da lanchonete.";
  if (nome.length > 80) return "Use no máximo 80 letras.";
}
export function erroDoSlug(slug: string): string | undefined {
  if (!slugValido(slug)) {
    return "Use de 3 a 40 caracteres: letras minúsculas sem acento, números e hífen.";
  }
}

/**
 * Recebe Partial e confere os tipos porque a ação do servidor pode ser chamada por fora da
 * tela. Um endereço do cardápio que venha junto é ignorado: quem o define é o master.
 */
export function validarDadosLoja(
  digitado: Partial<DigitadoLoja> | null | undefined,
): ResultadoValidacao {
  const texto = (valor: unknown) =>
    typeof valor === "string" ? valor.trim() : "";

  const nome = texto(digitado?.nome);
  const telefone = texto(digitado?.telefone);
  const cep = texto(digitado?.cep);
  const numero = texto(digitado?.numero);
  const rua = texto(digitado?.rua);
  const bairro = texto(digitado?.bairro);
  const aceitaEntrega = digitado?.aceitaEntrega === true;
  const erros: ErrosLoja = {};

  const erroNome = erroDoNome(nome);
  if (erroNome) erros.nome = erroNome;

  if (telefone) {
    const numeros = telefone.replace(/\D/g, "").length;
    if (!/^[\d\s()+-]+$/.test(telefone) || numeros < 10 || numeros > 13) {
      erros.telefone = "Escreva o telefone com DDD, como (11) 91234-5678.";
    }
  }

  // Sem CEP, os outros campos do endereço não aparecem na tela.
  if (cep) {
    if (!/^\d{5}-?\d{3}$/.test(cep)) erros.cep = "Escreva o CEP com 8 números.";
    if (!numero) erros.numero = "Escreva o número. Se não tiver, escreva s/n.";
    else if (numero.length > 20) erros.numero = "Use no máximo 20 letras.";
    for (const [campo, valor] of Object.entries({ rua, bairro })) {
      const maximo = TAMANHOS[campo as "rua" | "bairro"];
      if (valor.length > maximo) {
        erros[campo as "rua" | "bairro"] = `Use no máximo ${maximo} letras.`;
      }
    }
  }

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
      telefone,
      aceita_entrega: aceitaEntrega,
      ...(aceitaEntrega && { pedido_minimo_centavos: centavos }),
    },
    endereco: cep ? { cep: numerosDoCep(cep), numero, rua, bairro } : null,
  };
}

/** As colunas do endereço (sql/019). O texto é o que todo o sistema mostra. */
export type ColunasDoEndereco = {
  endereco: string;
  cep: string;
  endereco_rua: string;
  endereco_numero: string;
  endereco_bairro: string;
  endereco_cidade: string;
  endereco_estado: string;
};

export const SEM_ENDERECO: ColunasDoEndereco = {
  ...{ endereco: "", cep: "", endereco_rua: "", endereco_numero: "" },
  ...{ endereco_bairro: "", endereco_cidade: "", endereco_estado: "" },
};

const TAMANHO_DO_ENDERECO = 200;

/** "Av. Central, 100 - Centro, São Paulo - SP, 01001-000". */
export function montarEndereco(
  cep: string,
  numero: string,
  { rua, bairro, cidade, estado }: LugarDoCep,
): ColunasDoEndereco {
  const fim = `, ${numero}${bairro && ` - ${bairro}`}, ${cidade} - ${estado}, ${mascararCep(cep)}`;
  return {
    // Se não couber, corta a rua: ela é a maior parte, e o CEP continua dizendo qual é.
    endereco: rua.slice(0, TAMANHO_DO_ENDERECO - fim.length) + fim,
    cep,
    endereco_rua: rua,
    endereco_numero: numero,
    endereco_bairro: bairro,
    endereco_cidade: cidade,
    endereco_estado: estado,
  };
}
