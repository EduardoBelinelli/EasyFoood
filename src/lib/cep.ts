/** O que o CEP diz do endereço. Cidade com CEP único vem sem rua e sem bairro. */
export type LugarDoCep = {
  rua: string;
  bairro: string;
  cidade: string;
  /** A sigla, como SP. */
  estado: string;
};

export type RespostaCep =
  | { ok: true; lugar: LugarDoCep }
  | { ok: false; motivo: "nao-existe" | "falha" };

/** Os limites das colunas do sql/019. Os da rua e do bairro também são os do pedido. */
export const TAMANHOS = { rua: 120, bairro: 60, cidade: 60 };

export const numerosDoCep = (texto: string) => texto.replace(/\D/g, "").slice(0, 8);

export const cepCompleto = (texto: string) => numerosDoCep(texto).length === 8;

/** "01001000" vira "01001-000", e continua certo enquanto a pessoa digita. */
export const mascararCep = (texto: string) =>
  numerosDoCep(texto).replace(/^(\d{5})(\d+)$/, "$1-$2");

/**
 * Usado pelas telas. É uma rota, e não uma ação do servidor: as ações rodam uma de cada
 * vez, e um CEP demorado seguraria o cupom e o envio do pedido. O CEP vai no corpo, para
 * não aparecer em endereço de página. Nunca dá erro: sem resposta, é "falha".
 */
export async function perguntarCep(cep: string): Promise<RespostaCep> {
  try {
    const resposta = await fetch("/cep", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cep: numerosDoCep(cep) }),
      // O servidor desiste em 5 segundos. A folga é para a resposta dele chegar.
      signal: AbortSignal.timeout(6000),
    });
    if (resposta.ok) return await resposta.json();
  } catch {
    // Sem internet ou sem resposta.
  }
  return { ok: false, motivo: "falha" };
}
