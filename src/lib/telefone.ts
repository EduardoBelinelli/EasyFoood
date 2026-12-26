export const ERRO_TELEFONE =
  "Escreva o telefone com DDD, como (11) 91234-5678.";

/**
 * Só os números, com DDD e sem o 55 do Brasil: é assim que a conta é guardada.
 * Null se não for um telefone. O 55 só sai quando sobra número ou quando veio o
 * "+", porque 55 também é o DDD de Santa Maria, no Rio Grande do Sul.
 */
export function normalizarTelefone(texto: unknown): string | null {
  if (typeof texto !== "string" || !/^[\d\s()+-]+$/.test(texto)) return null;
  let numeros = texto.replace(/\D/g, "");
  if (texto.includes("+") || numeros.length > 11) {
    if (!numeros.startsWith("55")) return null;
    numeros = numeros.slice(2);
  }
  // Nenhum DDD tem zero.
  return /^[1-9]{2}\d{8,9}$/.test(numeros) ? numeros : null;
}

/** O Supabase guarda o telefone do login com o 55 na frente: "5511912345678". */
export function telefoneParaSupabase(numeros: string): string {
  return `55${numeros}`;
}

/** O caminho de volta. Null se o login não tem telefone, ou se não é do Brasil. */
export function telefoneDoSupabase(guardado: string | null | undefined): string | null {
  return guardado ? normalizarTelefone(`+${guardado}`) : null;
}

/** "11912345678" vira "(11) 91234-5678". */
export function mostrarTelefone(numeros: string): string {
  return numeros.replace(/^(\d{2})(\d+)(\d{4})$/, "($1) $2-$3");
}
