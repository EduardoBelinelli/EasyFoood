export type Funcionario = { nome: string; email: string };

export type DigitadoFuncionario = { nome: string; email: string; senha: string };
export type ErrosFuncionario = Partial<Record<keyof DigitadoFuncionario, string>>;

/** Devolve a mensagem de erro, ou undefined se a senha serve. */
export function erroDaSenha(senha: unknown): string | undefined {
  if (typeof senha !== "string" || senha.length < 8) {
    return "A senha precisa ter pelo menos 8 caracteres.";
  }
  // O Supabase não aceita mais de 72 bytes. Letra com acento ocupa dois.
  if (new TextEncoder().encode(senha).length > 72) return "Use uma senha menor.";
}

export function validarFuncionario(
  digitado: Partial<DigitadoFuncionario> | null | undefined,
): { ok: true; dados: DigitadoFuncionario } | { ok: false; erros: ErrosFuncionario } {
  const texto = (valor: unknown) => (typeof valor === "string" ? valor.trim() : "");
  const nome = texto(digitado?.nome);
  const email = texto(digitado?.email).toLowerCase();
  const senha = digitado?.senha ?? "";
  const erros: ErrosFuncionario = {};

  if (!nome) erros.nome = "Escreva o nome do funcionário.";
  else if (nome.length > 60) erros.nome = "Use no máximo 60 letras.";
  if (email.length > 254 || !/^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email)) {
    erros.email = "Escreva um e-mail válido.";
  }
  const erroSenha = erroDaSenha(senha);
  if (erroSenha) erros.senha = erroSenha;

  if (Object.keys(erros).length > 0) return { ok: false, erros };
  return { ok: true, dados: { nome, email, senha } };
}
