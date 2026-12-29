/** Quem foi cadastrado antes do login por telefone pode ainda não ter um. */
export type Funcionario = { nome: string; telefone: string | null };

/** Devolve a mensagem de erro, ou undefined se a senha serve. */
export function erroDaSenha(senha: unknown, minimo = 8): string | undefined {
  if (typeof senha !== "string" || senha.length < minimo) {
    return `A senha precisa ter pelo menos ${minimo} caracteres.`;
  }
  // O Supabase não aceita mais de 72 bytes. Letra com acento ocupa dois.
  if (new TextEncoder().encode(senha).length > 72) return "Use uma senha menor.";
}
