import type { BairroCliente } from "@/lib/bairros";
import { simplificar } from "@/lib/busca";
import type { RespostaCep } from "@/lib/cep";

const NAO_EXISTE = "CEP não encontrado. Preencha o endereço.";
const FALHA = "Não consegui buscar o CEP. Preencha o endereço.";

/** O endereço novo na tela: o que a pessoa vê e o que veio do CEP. */
export type EnderecoComCep = {
  cep: string;
  rua: string;
  bairroId: string;
  buscandoCep?: boolean;
  /** "São Paulo - SP", para a pessoa conferir, ou o aviso de que não deu. */
  sobreCep?: string;
  /** O bairro do CEP, se não está na lista da loja. */
  bairroFora?: string;
  /** O que o último CEP preencheu: sai quando o CEP muda, se a pessoa não mexeu. */
  doCep?: { rua: string; bairroId: string };
};

/**
 * O que muda na tela quando a resposta chega. "antes" é a tela de agora e "pedido", a de
 * quando o CEP ficou completo: o que a pessoa mudou nesse meio-tempo fica como está.
 */
export function preencherCep(
  antes: EnderecoComCep,
  pedido: EnderecoComCep,
  resposta: RespostaCep,
  bairros: BairroCliente[],
): Partial<EnderecoComCep> {
  if (antes.cep !== pedido.cep) return {};
  const lugar = resposta.ok ? resposta.lugar : null;
  const procurado = simplificar(lugar?.bairro ?? "");
  const bairro = bairros.find(({ nome }) => simplificar(nome) === procurado);

  const ruaVelha = antes.rua === antes.doCep?.rua;
  const bairroVelho = antes.bairroId === antes.doCep?.bairroId;
  const novo = {
    rua: lugar?.rua || (ruaVelha ? "" : antes.rua),
    // O CEP diz um bairro que a loja não tem: o escolhido antes não é o dele.
    bairroId: bairro?.id ?? (procurado || bairroVelho ? "" : antes.bairroId),
  };
  return {
    ...(antes.rua === pedido.rua && { rua: novo.rua }),
    ...(antes.bairroId === pedido.bairroId && { bairroId: novo.bairroId }),
    doCep: { rua: lugar?.rua ?? "", bairroId: bairro?.id ?? "" },
    buscandoCep: false,
    sobreCep: lugar
      ? `${lugar.cidade} - ${lugar.estado}`
      : !resposta.ok && resposta.motivo === "nao-existe"
        ? NAO_EXISTE
        : FALHA,
    bairroFora: procurado && !bairro ? lugar?.bairro : undefined,
  };
}
