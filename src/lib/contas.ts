import { erroDoNome, erroDoSlug } from "./dados-loja";
import { validarLogin, type DigitadoLogin } from "./login-cliente";

/** Uma loja, com o login do dono dela. */
export type Conta = LoginDoDono & { nome: string; slug: string; aberta: boolean };

/** "id" é o da loja, na conta, e o do login, em quem ainda não tem loja. */
export type LoginDoDono = {
  id: string;
  /** Só faltam em login antigo, de antes do "npm run logins". */
  usuario: string | null;
  telefone: string | null;
};

export type DigitadoLojaNova = { nome: string; slug: string };
export type DigitadoConta = DigitadoLojaNova & DigitadoLogin;
export type ErrosConta = Partial<Record<keyof DigitadoConta, string>>;

type Validacao<Dados> = { ok: true; dados: Dados } | { ok: false; erros: ErrosConta };

/** As mesmas regras na tela e no servidor, que também pode ser chamado por fora dela. */
export function validarLojaNova(
  digitado: Partial<DigitadoLojaNova> | null | undefined,
): Validacao<DigitadoLojaNova> {
  const texto = (valor: unknown) => (typeof valor === "string" ? valor.trim() : "");
  const dados = { nome: texto(digitado?.nome), slug: texto(digitado?.slug) };
  const [nome, slug] = [erroDoNome(dados.nome), erroDoSlug(dados.slug)];
  if (nome || slug) return { ok: false, erros: { ...(nome && { nome }), ...(slug && { slug }) } };
  return { ok: true, dados };
}

export function validarConta(
  digitado: Partial<DigitadoConta> | null | undefined,
): Validacao<DigitadoConta> {
  const loja = validarLojaNova(digitado);
  const login = validarLogin(digitado);
  if (loja.ok && login.ok) return { ok: true, dados: { ...loja.dados, ...login.dados } };
  const erros = { ...(!loja.ok && loja.erros), ...(!login.ok && login.erros) };
  return { ok: false, erros };
}
