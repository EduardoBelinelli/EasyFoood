import { idValido } from "./cardapio";
import { centavosParaTexto } from "./dinheiro";

export type TipoPedido = "retirada" | "entrega";

/** O que o cliente digitou para finalizar, ainda sem conferir. */
export type DigitadoPedido = {
  nome: string;
  telefone: string;
  email: string;
  tipo: TipoPedido;
  bairroId: string;
  rua: string;
  numero: string;
  complemento: string;
  referencia: string;
  observacao: string;
};

/** Com os nomes que a função criar_pedido espera. Nome e taxa do bairro saem do banco. */
export type EnderecoEntrega = {
  bairro_id: string;
  rua: string;
  numero: string;
  complemento: string;
  referencia: string;
};

export type DadosPedido = {
  nome: string;
  telefone: string;
  email: string;
  tipo: TipoPedido;
  /** Null na retirada. */
  endereco: EnderecoEntrega | null;
  observacao: string;
};

export type ErrosPedido = Partial<Record<keyof DigitadoPedido, string>>;

export const ERRO_ENVIAR = "Não consegui enviar o pedido. Tente de novo.";

/** Recebe Partial e confere os tipos porque a ação do servidor pode ser chamada por fora da tela. */
export function validarPedido(
  digitado: Partial<DigitadoPedido> | null | undefined,
): { ok: true; dados: DadosPedido } | { ok: false; erros: ErrosPedido } {
  const texto = (valor: unknown) =>
    typeof valor === "string" ? valor.trim() : "";

  const nome = texto(digitado?.nome);
  const telefone = texto(digitado?.telefone);
  const email = texto(digitado?.email);
  const tipo = digitado?.tipo;
  const observacao = texto(digitado?.observacao);
  const erros: ErrosPedido = {};

  if (!nome) erros.nome = "Escreva seu nome.";
  else if (nome.length > 80) erros.nome = "Use no máximo 80 letras.";

  const numeros = telefone.replace(/\D/g, "").length;
  if (!/^[\d\s()+-]+$/.test(telefone) || numeros < 10 || numeros > 13) {
    erros.telefone = "Escreva o telefone com DDD, como (11) 91234-5678.";
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    erros.email = "Escreva um e-mail válido, como nome@exemplo.com.";
  }

  if (tipo !== "retirada" && tipo !== "entrega") {
    erros.tipo = "Escolha retirar ou receber em casa.";
  }
  // Na retirada, o endereço não aparece na tela e não é gravado.
  let endereco: EnderecoEntrega | null = null;
  if (tipo === "entrega") {
    endereco = {
      bairro_id: texto(digitado?.bairroId),
      rua: texto(digitado?.rua),
      numero: texto(digitado?.numero),
      complemento: texto(digitado?.complemento),
      referencia: texto(digitado?.referencia),
    };
    const { bairro_id, rua, numero, complemento, referencia } = endereco;
    if (!idValido(bairro_id)) erros.bairroId = "Escolha o bairro.";
    if (!rua) erros.rua = "Escreva a rua.";
    else if (rua.length > 120) erros.rua = "Use no máximo 120 letras.";
    if (!numero) erros.numero = "Escreva o número. Se não tiver, escreva s/n.";
    else if (numero.length > 20) erros.numero = "Use no máximo 20 letras.";
    if (complemento.length > 60) erros.complemento = "Use no máximo 60 letras.";
    if (referencia.length > 100) erros.referencia = "Use no máximo 100 letras.";
  }
  if (observacao.length > 300) erros.observacao = "Use no máximo 300 letras.";

  if (!tipo || Object.keys(erros).length > 0) return { ok: false, erros };
  return { ok: true, dados: { nome, telefone, email, tipo, endereco, observacao } };
}

/** Troca o código de recusa da função criar_pedido por um texto para o cliente. */
export function traduzirRecusa(recusa: {
  erro?: string;
  nome?: string;
  minimo_centavos?: number;
}): string {
  switch (recusa.erro) {
    case "loja_fechada":
      return "A loja fechou agora há pouco.";
    case "produto_esgotado":
      return `“${recusa.nome}” esgotou. Remova do carrinho para continuar.`;
    case "opcao_esgotada":
      return `“${recusa.nome}” esgotou. Escolha outra opção.`;
    case "opcoes_invalidas":
      return `As opções de “${recusa.nome}” mudaram. Escolha de novo.`;
    case "produto_nao_encontrado":
      return "Um item saiu do cardápio. Confira o novo total.";
    case "total_mudou":
      return "O preço de um item ou a taxa de entrega mudou. Confira o novo total.";
    case "entrega_indisponivel":
      return "A loja não está fazendo entregas agora. Você pode retirar no local.";
    case "bairro_indisponivel":
      return "A loja parou de entregar nesse bairro. Escolha outro ou retire no local.";
    case "abaixo_do_minimo":
      return `O pedido mínimo para entrega é ${centavosParaTexto(recusa.minimo_centavos ?? 0)}.`;
    case "total_alto_demais":
      return "O valor do pedido ficou alto demais. Diminua as quantidades.";
    default:
      return ERRO_ENVIAR;
  }
}

/**
 * Uuid aleatório que identifica um envio. Não usa crypto.randomUUID porque ele
 * não existe em endereço sem HTTPS, como ao testar pelo celular na rede de casa.
 */
export function novaChaveEnvio(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40; // versão 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}
