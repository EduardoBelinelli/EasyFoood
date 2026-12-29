import "server-only";
import type { User } from "@supabase/supabase-js";
import { exigirMaster } from "./acesso";
import { emOrdemAlfabetica } from "./bairros";
import type { Conta, LoginDoDono } from "./contas";
import { criarClienteSecreto } from "./supabase/secreta";
import { telefoneDoSupabase } from "./telefone";

type Supabase = ReturnType<typeof criarClienteSecreto>;
type LinhaLoja = Pick<Conta, "id" | "nome" | "slug" | "aberta"> & { dono_id: string };

async function buscarUsuarios(supabase: Supabase): Promise<User[]> {
  const todos: User[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    if (data.users.length === 0) return todos;
    todos.push(...data.users);
  }
}

function dadosDoLogin(login: User | undefined) {
  const usuario: unknown = login?.app_metadata.usuario;
  return {
    usuario: typeof usuario === "string" && usuario ? usuario : null,
    telefone: telefoneDoSupabase(login?.phone),
  };
}

/** Todas as lojas, e os donos que ainda não têm uma. Null se a busca falhar. */
export async function buscarContas(): Promise<{
  contas: Conta[];
  semLoja: LoginDoDono[];
} | null> {
  await exigirMaster();
  const supabase = criarClienteSecreto();
  try {
    const [logins, { data: lojas, error }] = await Promise.all([
      buscarUsuarios(supabase),
      supabase
        .from("lojas")
        .select("id, nome, slug, aberta, dono_id")
        .overrideTypes<LinhaLoja[], { merge: false }>(),
    ]);
    if (error) throw error;
    const contas = lojas.map(({ dono_id, ...loja }) => ({
      ...loja,
      ...dadosDoLogin(logins.find(({ id }) => id === dono_id)),
    }));
    const semLoja = logins
      .filter(
        ({ id, app_metadata }) =>
          !app_metadata.papel && !lojas.some(({ dono_id }) => dono_id === id),
      )
      .map((login) => ({ id: login.id, ...dadosDoLogin(login) }));
    return { contas: emOrdemAlfabetica(contas), semLoja };
  } catch (falha) {
    // Só o código: a mensagem poderia trazer um telefone.
    const { code, status } = falha as { code?: string; status?: number };
    console.error("Falha ao ler as lojas:", code || status || "sem resposta");
    return null;
  }
}
