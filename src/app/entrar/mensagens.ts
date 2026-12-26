export const ERRO_SENHA = "Usuário, telefone ou senha incorretos.";
export const ERRO_ENTRAR = "Não consegui entrar. Tente de novo.";

/** Só não pode estar vazia: senhas antigas podem ter menos de 8 caracteres. */
export function erroDaSenhaAoEntrar(senha: unknown): string | undefined {
  if (typeof senha !== "string" || !senha) return "Digite a senha.";
}
