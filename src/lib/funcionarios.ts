/** Quem foi cadastrado antes do login por telefone pode ainda não ter um. */
export type Funcionario = { nome: string; telefone: string | null };

/** Devolve a mensagem de erro, ou undefined se a senha serve. */
export function erroDaSenha(senha: unknown): string | undefined {
  if (typeof senha !== "string" || senha.length < 8) {
    return "A senha precisa ter pelo menos 8 caracteres.";
  }
  // O Supabase não aceita mais de 72 bytes. Letra com acento ocupa dois.
  if (new TextEncoder().encode(senha).length > 72) return "Use uma senha menor.";
}
