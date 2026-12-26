import { erroDaSenha } from "./funcionarios";
import { semAcento } from "./slug";
import { ERRO_TELEFONE, normalizarTelefone } from "./telefone";

export const ERRO_USUARIO = "Use de 3 a 30 letras ou números.";

export type DigitadoLogin = { usuario: string; telefone: string; senha: string };
export type ErrosLogin = Partial<Record<keyof DigitadoLogin, string>>;

/** As mesmas regras ao entrar e ao criar a conta, na tela e no servidor. */
export function validarLogin(
  digitado: Partial<DigitadoLogin> | null | undefined,
): { ok: true; dados: DigitadoLogin } | { ok: false; erros: ErrosLogin } {
  // "normalize": a letra com acento conta como uma só, em qualquer teclado.
  const usuario =
    typeof digitado?.usuario === "string" ? digitado.usuario.normalize("NFC").trim() : "";
  const telefone = normalizarTelefone(digitado?.telefone);
  const senha = digitado?.senha ?? "";
  const erros: ErrosLogin = {};

  if (!/^[\p{L}\d ._-]{3,30}$/u.test(usuario)) erros.usuario = ERRO_USUARIO;
  if (!telefone) erros.telefone = ERRO_TELEFONE;
  const erroSenha = erroDaSenha(senha);
  if (erroSenha) erros.senha = erroSenha;

  if (!telefone || Object.keys(erros).length > 0) return { ok: false, erros };
  return { ok: true, dados: { usuario, telefone, senha } };
}

/** "João" e " joao " são o mesmo usuário. */
export function mesmoUsuario(um: string, outro: string): boolean {
  const simplificar = (texto: string) =>
    semAcento(texto).toLowerCase().trim().replace(/\s+/g, " ");
  return simplificar(um) === simplificar(outro);
}
