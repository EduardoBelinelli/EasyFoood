import type { User } from "@supabase/supabase-js";
import { erroDaSenha } from "../src/lib/funcionarios";
import { validarLogin } from "../src/lib/login-cliente";
import { configSupabase } from "../src/lib/supabase/config";
import { criarClienteSecreto, temChaveSecreta } from "../src/lib/supabase/secreta";
import {
  mostrarTelefone,
  telefoneDoSupabase,
  telefoneParaSupabase,
} from "../src/lib/telefone";

export type Terminal = {
  escrever: (texto: string) => void;
  perguntar: (texto: string) => Promise<string>;
  /** Não mostra o que é digitado. */
  perguntarSenha: (texto: string) => Promise<string>;
};

type Supabase = ReturnType<typeof criarClienteSecreto>;
type Dados = { usuario: string; telefone: string };
type Linha = { loja_id: string; usuario_id: string; nome: string; telefone: string | null };

type Login = {
  id: string;
  /** Vazio no dono. */
  papel: "master" | "funcionario" | null;
  loja: string | null;
  email: string | null;
  usuario: string | null;
  telefone: string | null;
  confirmado: boolean;
  /** A linha em funcionarios, que o dono vê na página Loja. */
  linha: Linha | null;
};

const JA_EXISTE_MASTER = "Já existe um login master.";
const SENHA_DO_MASTER = 12; // caracteres, no mínimo
const TELEFONE_EM_USO = "Este telefone já é de outro login.";

/** Encerra o programa com um aviso. Nunca recebe o que a pessoa digitou. */
class Parada extends Error {}

/** Só o código: é o que ajuda a achar o problema, e nunca traz a senha. */
type Falha = { code?: string; status?: number };
const codigo = ({ code, status }: Falha) => `(código: ${code || status || "sem resposta"})`;

function pararSe(error: Falha | null) {
  if (!error) return;
  if (error.code === "42703") {
    throw new Parada("Rode antes o sql/013_login_loja.sql no Supabase. Veja o README.");
  }
  throw new Parada(
    `Não consegui ler os logins no Supabase ${codigo(error)}. ` +
      "O que já deu certo continua gravado. Confira a internet e rode de novo.",
  );
}

/** Pergunta ao próprio Supabase se o login por telefone está ligado. */
async function telefoneLigado(): Promise<boolean> {
  const { url, chave } = configSupabase()!;
  try {
    const resposta = await fetch(new URL("/auth/v1/settings", url), {
      headers: { apikey: chave },
    });
    if (resposta.ok) return (await resposta.json()).external?.phone === true;
  } catch {
    // Cai no aviso de baixo.
  }
  throw new Parada("Não consegui falar com o Supabase. Confira a internet e o .env.local.");
}

async function buscarUsuarios(supabase: Supabase): Promise<User[]> {
  const todos: User[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    pararSe(error);
    if (data.users.length === 0) return todos;
    todos.push(...data.users);
  }
}

async function buscarLogins(supabase: Supabase): Promise<Login[]> {
  const [usuarios, lojas, linhas] = await Promise.all([
    buscarUsuarios(supabase),
    supabase
      .from("lojas")
      .select("id, nome, dono_id")
      .overrideTypes<{ id: string; nome: string; dono_id: string }[]>(),
    supabase
      .from("funcionarios")
      .select("loja_id, usuario_id, nome, telefone")
      .overrideTypes<Linha[]>(),
  ]);
  pararSe(lojas.error);
  pararSe(linhas.error);

  return usuarios.map((usuario) => {
    const linha = linhas.data?.find((l) => l.usuario_id === usuario.id) ?? null;
    const loja = lojas.data?.find((l) =>
      linha ? l.id === linha.loja_id : l.dono_id === usuario.id,
    );
    const { usuario: gravado, papel }: Record<string, unknown> = usuario.app_metadata;
    return {
      id: usuario.id,
      papel: papel === "master" || papel === "funcionario" ? papel : null,
      loja: loja?.nome ?? null,
      email: usuario.email || null,
      usuario: typeof gravado === "string" && gravado.trim() ? gravado : null,
      telefone: telefoneDoSupabase(usuario.phone),
      confirmado: Boolean(usuario.phone_confirmed_at),
      linha,
    };
  });
}

function oQueFalta({ usuario, telefone, confirmado, linha }: Login): string[] {
  const falta: string[] = [];
  if (!usuario) falta.push("nome de usuário");
  if (!telefone || !confirmado) falta.push("telefone");
  // Sobra quando uma gravação anterior parou no meio.
  if (!falta.length && linha && (linha.nome !== usuario || linha.telefone !== telefone)) {
    falta.push("dados na página Loja");
  }
  return falta;
}

function descrever(login: Login): string {
  const falta = oQueFalta(login);
  return [
    login.papel === "master" ? "Master" : login.papel ? "Funcionário" : "Dono",
    login.loja ?? (login.papel !== "master" && "sem loja"),
    login.usuario,
    login.telefone && mostrarTelefone(login.telefone),
    login.email && `e-mail antigo: ${login.email}`,
    falta.length ? `FALTA: ${falta.join(" e ")}` : "completo",
  ]
    .filter(Boolean)
    .join(" | ");
}

/** Null se a pessoa apertar Enter sem escrever nada. */
async function perguntarDados(t: Terminal): Promise<Dados | null> {
  for (;;) {
    const usuario = await t.perguntar("Nome de usuário: ");
    if (!usuario.trim()) return null;
    const telefone = await t.perguntar("Telefone com DDD: ");
    if (!telefone.trim()) return null;
    const validacao = validarLogin({ usuario, telefone }, () => undefined);
    if (validacao.ok) return validacao.dados;
    for (const erro of Object.values(validacao.erros)) t.escrever(erro);
  }
}

async function perguntarSenhaNova(t: Terminal, minimo?: number): Promise<string | null> {
  t.escrever("A senha não aparece enquanto você digita.");
  for (;;) {
    const senha = await t.perguntarSenha("Senha: ");
    if (!senha) return null;
    const erro = erroDaSenha(senha, minimo);
    if (erro) t.escrever(erro);
    else if ((await t.perguntarSenha("Repita a senha: ")) === senha) return senha;
    else t.escrever("As duas senhas não são iguais. Tente de novo.");
  }
}

async function confirmar(t: Terminal, pergunta: string): Promise<boolean> {
  return /^s(im)?$/i.test((await t.perguntar(`${pergunta} (s/n): `)).trim());
}

/** Lê tudo de novo: outra pessoa pode ter cadastrado alguém enquanto isso. */
async function telefoneEmUso(supabase: Supabase, telefone: string, meuId?: string) {
  const logins = await buscarLogins(supabase);
  return logins.some((login) => login.id !== meuId && login.telefone === telefone);
}

function avisarFalha(t: Terminal, error: Falha, aviso: string) {
  if (error.code === "phone_exists") t.escrever(TELEFONE_EM_USO);
  else if (error.code === "weak_password") t.escrever("Escolha uma senha mais forte.");
  else t.escrever(`${aviso} ${codigo(error)}`);
}

async function completarUm(t: Terminal, supabase: Supabase, login: Login) {
  t.escrever(`\n${descrever(login)}`);
  let dados: Dados | null;
  // O login já está certo: só falta repetir o usuário e o telefone na página Loja.
  const soLinha = Boolean(login.usuario && login.telefone && login.confirmado);
  if (soLinha) {
    dados = { usuario: login.usuario!, telefone: login.telefone! };
  } else {
    t.escrever("Para pular este login, aperte Enter sem escrever nada.");
    for (;;) {
      dados = await perguntarDados(t);
      if (!dados) return t.escrever("Pulado. Nada mudou neste login.");
      if (!(await telefoneEmUso(supabase, dados.telefone, login.id))) break;
      t.escrever(TELEFONE_EM_USO);
    }
  }

  t.escrever(
    `Vou gravar: usuário "${dados.usuario}" e telefone ${mostrarTelefone(dados.telefone)}. ` +
      "A senha e o e-mail não mudam.",
  );
  if (!(await confirmar(t, "Posso gravar?"))) {
    return t.escrever("Pulado. Nada mudou neste login.");
  }

  if (!soLinha) {
    const { error } = await supabase.auth.admin.updateUserById(login.id, {
      phone: telefoneParaSupabase(dados.telefone),
      phone_confirm: true, // sem isso, o Supabase tentaria mandar um SMS
      // O Supabase junta com o que já existe. O papel vai junto só por garantia.
      app_metadata: {
        ...(login.papel && { papel: login.papel }),
        usuario: dados.usuario,
      },
    });
    if (error) {
      return avisarFalha(
        t,
        error,
        "Não consegui confirmar a gravação deste login. Use a opção 1 de novo: se ainda faltar algo, ele aparece.",
      );
    }
  }
  if (login.linha) {
    const { error } = await supabase
      .from("funcionarios")
      .update({ nome: dados.usuario, telefone: dados.telefone })
      .eq("usuario_id", login.id);
    if (error) {
      return avisarFalha(
        t,
        error,
        "O login foi gravado e já funciona, mas a página Loja ainda não mostra o usuário e o telefone. Use a opção 1 de novo para terminar.",
      );
    }
  }
  t.escrever("Gravado.");
}

async function completar(t: Terminal, supabase: Supabase, logins: Login[]) {
  const incompletos = logins.filter((login) => oQueFalta(login).length > 0);
  if (!incompletos.length) return t.escrever("Todos os logins já estão completos.");
  for (const login of incompletos) await completarUm(t, supabase, login);
}

const temMaster = (logins: Login[]) => logins.some(({ papel }) => papel === "master");

async function criarMaster(t: Terminal, supabase: Supabase, logins: Login[]) {
  if (temMaster(logins)) return t.escrever(JA_EXISTE_MASTER);
  t.escrever("Para desistir, aperte Enter sem escrever nada.");
  const dados = await perguntarDados(t);
  if (!dados) return t.escrever("Nenhum login foi criado.");
  if (await telefoneEmUso(supabase, dados.telefone)) return t.escrever(TELEFONE_EM_USO);
  const senha = await perguntarSenhaNova(t, SENHA_DO_MASTER);
  if (!senha) return t.escrever("Nenhum login foi criado.");
  // De novo: outro terminal pode ter criado enquanto isso.
  if (temMaster(await buscarLogins(supabase))) return t.escrever(JA_EXISTE_MASTER);

  const { error } = await supabase.auth.admin.createUser({
    phone: telefoneParaSupabase(dados.telefone),
    password: senha,
    phone_confirm: true,
    app_metadata: { papel: "master", usuario: dados.usuario },
  });
  if (error) {
    return avisarFalha(
      t,
      error,
      "Não consegui confirmar a criação. Veja na lista abaixo se o login apareceu antes de tentar de novo.",
    );
  }
  t.escrever("Login master criado. Entre pela mesma tela do painel: ela leva à página Lojas.");
}

async function trocarSenha(t: Terminal, supabase: Supabase, logins: Login[]) {
  const numero = (await t.perguntar("Número do login na lista: ")).trim();
  const login = /^\d+$/.test(numero) ? logins[Number(numero) - 1] : undefined;
  if (!login) return t.escrever("Este número não está na lista. Nada mudou.");
  t.escrever(descrever(login));
  const minimo = login.papel === "master" ? SENHA_DO_MASTER : undefined;
  const senha = await perguntarSenhaNova(t, minimo);
  if (!senha) return t.escrever("A senha não mudou.");

  const { error } = await supabase.auth.admin.updateUserById(login.id, {
    password: senha,
  });
  if (error) return avisarFalha(t, error, "Não consegui confirmar a troca. Tente de novo.");
  t.escrever("Senha trocada. Quem estava com o painel aberto precisa entrar de novo.");
}

/** Devolve o código de saída: 0 se terminou bem, 1 se precisou parar. */
export async function programaDeLogins(t: Terminal): Promise<number> {
  try {
    if (!temChaveSecreta()) throw new Parada("Falta preencher o .env.local. Veja o README.");
    if (!(await telefoneLigado())) {
      throw new Parada("Ligue o Phone no Supabase antes. Veja o README.");
    }
    const supabase = criarClienteSecreto();
    for (;;) {
      const logins = await buscarLogins(supabase);
      t.escrever("\nLOGINS DO PAINEL");
      if (!logins.length) t.escrever("Nenhum login ainda.");
      logins.forEach((login, i) => t.escrever(`${i + 1}. ${descrever(login)}`));
      t.escrever("\n1 - Completar logins antigos");
      t.escrever("2 - Criar login master");
      t.escrever("3 - Trocar senha de um login");
      const opcao = (await t.perguntar("Escolha uma opção, ou Enter para sair: ")).trim();
      if (!opcao) return 0;
      if (opcao === "1") await completar(t, supabase, logins);
      else if (opcao === "2") await criarMaster(t, supabase, logins);
      else if (opcao === "3") await trocarSenha(t, supabase, logins);
      else t.escrever("Escolha 1, 2 ou 3.");
    }
  } catch (erro) {
    if (!(erro instanceof Parada)) throw erro;
    t.escrever(erro.message);
    return 1;
  }
}
