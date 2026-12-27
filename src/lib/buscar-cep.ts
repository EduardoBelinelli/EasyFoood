import "server-only";
import { TAMANHOS, type RespostaCep } from "./cep";

const LIMITE = 5000;

/**
 * Pergunta o CEP ao ViaCEP, que é gratuito e sem chave. Só o CEP sai daqui. O que volta é
 * dado de fora: cada campo é conferido e cortado. A falha vai para o registro sem o CEP.
 */
export async function buscarCep(cep: unknown): Promise<RespostaCep> {
  if (typeof cep !== "string" || !/^\d{8}$/.test(cep)) {
    return { ok: false, motivo: "nao-existe" };
  }
  try {
    const resposta = await fetch(`https://viacep.com.br/ws/${cep}/json/`, {
      cache: "no-store",
      signal: AbortSignal.timeout(LIMITE), // vale também para a leitura do corpo
    });
    if (!resposta.ok) throw new Error(`resposta ${resposta.status}`);
    const dados: unknown = await resposta.json();
    const campo = (nome: string, tamanho: number) => {
      const valor = (dados as Record<string, unknown> | null)?.[nome];
      return typeof valor === "string"
        ? valor.replace(/\s+/g, " ").trim().slice(0, tamanho).trim()
        : "";
    };
    if (String((dados as { erro?: unknown } | null)?.erro) === "true") {
      return { ok: false, motivo: "nao-existe" };
    }
    const cidade = campo("localidade", TAMANHOS.cidade);
    const estado = campo("uf", 3);
    if (!cidade || !/^[A-Z]{2}$/.test(estado)) throw new Error("resposta estranha");
    return {
      ok: true,
      lugar: {
        rua: campo("logradouro", TAMANHOS.rua),
        bairro: campo("bairro", TAMANHOS.bairro),
        ...{ cidade, estado },
      },
    };
  } catch (falha) {
    // Só o tipo: a mensagem de uma falha de rede ou de leitura pode trazer o endereço.
    console.error("Falha ao buscar o CEP:", falha instanceof Error ? falha.name : "");
    return { ok: false, motivo: "falha" };
  }
}
