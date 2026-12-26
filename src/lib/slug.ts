export const TAMANHO_MAXIMO_SLUG = 40;

/** "João" vira "Joao". */
export function semAcento(texto: string): string {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

/** "Lanchonete do João" vira "lanchonete-do-joao". */
export function nomeParaSlug(nome: string): string {
  return semAcento(nome)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, TAMANHO_MAXIMO_SLUG + 1)
    .replace(/^-+/, "")
    .slice(0, TAMANHO_MAXIMO_SLUG)
    .replace(/-+$/, "");
}

/** Mesma regra do banco: letras minúsculas, números e hífen, de 3 a 40. */
export function slugValido(slug: string): boolean {
  return /^[a-z0-9-]{3,40}$/.test(slug);
}
