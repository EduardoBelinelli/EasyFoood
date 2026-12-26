import { vi } from "vitest";

/** O que o Supabase guarda de cada login. A senha fica aqui só para o teste conferir. */
export type LoginFalso = {
  id: string;
  email: string;
  phone: string;
  phone_confirmed_at?: string;
  password: string;
  app_metadata: Record<string, unknown>;
};
type Tabela = Record<string, unknown>[];
type Pedido = { metodo: string; caminho: string; corpo: Record<string, unknown> | null };

const json = (corpo: unknown, status = 200) =>
  new Response(corpo === null ? null : JSON.stringify(corpo), {
    status,
    headers: { "content-type": "application/json", "x-supabase-api-version": "2024-01-01" },
  });
const recusa = (status: number, code: string) => json({ code, message: code }, status);

/**
 * Um Supabase de mentira na memória: responde aos mesmos endereços do de verdade, para
 * os testes usarem a biblioteca real sem sair para a internet.
 */
export function supabaseFalso() {
  const logins: LoginFalso[] = [];
  const tabelas: Record<string, Tabela> = { lojas: [], funcionarios: [] };
  const sessoes = new Set<string>();
  const pedidos: Pedido[] = [];
  const opcoes = { phone: true };
  /** Resposta combinada para o próximo pedido "METODO caminho". */
  const falhas: Record<string, () => Response> = {};

  const semSenha = (login: LoginFalso) => ({ ...login, password: undefined });
  /** Como o Supabase: junta o app_metadata com o que já existe. */
  function mudar(login: LoginFalso, corpo: Record<string, unknown>) {
    const { app_metadata, phone_confirm, ...resto } = corpo;
    Object.assign(login, resto);
    Object.assign(login.app_metadata, app_metadata);
    if (phone_confirm) login.phone_confirmed_at = "2026-01-01T00:00:00Z";
  }

  async function responder(alvo: RequestInfo | URL, init: RequestInit = {}) {
    const url = new URL(alvo instanceof Request ? alvo.url : alvo);
    const metodo = init.method ?? "GET";
    const caminho = url.pathname;
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    pedidos.push({ metodo, caminho: caminho + url.search, corpo });

    const falha = falhas[`${metodo} ${caminho.replace(/\/admin\/users\/.+/, "/admin/users/id")}`];
    if (falha) return falha();

    if (caminho === "/auth/v1/settings") {
      return json({ external: { phone: opcoes.phone, email: true } });
    }
    if (caminho === "/auth/v1/token") {
      if (!opcoes.phone) return recusa(422, "phone_provider_disabled");
      const login = logins.find((l) => l.phone && l.phone === corpo.phone);
      if (!login || login.password !== corpo.password) {
        return recusa(400, "invalid_credentials");
      }
      const id = `sessao-${sessoes.size + 1}`;
      sessoes.add(id);
      const parte = (dados: object) =>
        Buffer.from(JSON.stringify(dados)).toString("base64url");
      const exp = Math.floor(Date.now() / 1000) + 3600;
      return json({
        access_token: `${parte({ alg: "HS256" })}.${parte({ sub: login.id, exp, id })}.${parte({})}`,
        refresh_token: `renovar-${id}`,
        token_type: "bearer",
        expires_in: 3600,
        expires_at: exp,
        user: semSenha(login),
      });
    }
    if (caminho === "/auth/v1/user" || caminho === "/auth/v1/logout") {
      const [, meio] = (new Headers(init.headers).get("authorization") ?? "").split(".");
      const { sub, id } = JSON.parse(Buffer.from(meio, "base64url").toString());
      if (caminho.endsWith("user")) return json(semSenha(logins.find((l) => l.id === sub)!));
      sessoes.delete(id);
      return json(null, 204);
    }
    if (caminho === "/auth/v1/admin/users" && metodo === "GET") {
      const [pagina, porPagina] = ["page", "per_page"].map((n) =>
        Number(url.searchParams.get(n)),
      );
      const fim = pagina * porPagina;
      return json({ users: logins.slice(fim - porPagina, fim).map(semSenha) });
    }
    if (caminho === "/auth/v1/admin/users") {
      if (logins.some((l) => l.phone === corpo.phone)) return recusa(422, "phone_exists");
      const novo = { id: idDe(logins.length + 1), email: "", phone: "", password: "" };
      logins.push({ ...novo, app_metadata: { provider: "phone", providers: ["phone"] } });
      mudar(logins.at(-1)!, corpo);
      return json(semSenha(logins.at(-1)!));
    }
    if (caminho.startsWith("/auth/v1/admin/users/")) {
      const login = logins.find((l) => caminho.endsWith(l.id))!;
      // O de verdade também responde assim, sem dizer que o telefone é repetido.
      if (corpo.phone && logins.some((l) => l !== login && l.phone === corpo.phone)) {
        return recusa(500, "unexpected_failure");
      }
      mudar(login, corpo);
      return json(semSenha(login));
    }
    const tabela = tabelas[caminho.replace("/rest/v1/", "")];
    if (tabela && metodo === "GET") return json(tabela);
    if (tabela && metodo === "PATCH") {
      const [coluna, filtro] = [...url.searchParams].find(([, v]) => v.startsWith("eq."))!;
      for (const linha of tabela) {
        if (linha[coluna] === filtro.slice(3)) Object.assign(linha, corpo);
      }
      return json(null, 204);
    }
    throw new Error(`O Supabase de mentira não conhece ${metodo} ${caminho}`);
  }

  vi.stubGlobal("fetch", vi.fn(responder));
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://supabase.invalid");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "chave-de-teste");
  vi.stubEnv("SUPABASE_SECRET_KEY", "segredo-de-teste");
  return { logins, tabelas, sessoes, pedidos, opcoes, falhas, recusa };
}

/** Um id de login válido e fácil de reconhecer: a biblioteca confere o formato. */
export const idDe = (numero: number) =>
  `${String(numero).padStart(8, "0")}-0000-4000-8000-000000000000`;
