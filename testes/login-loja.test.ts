import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { entrar } from "@/app/entrar/acoes";
import { FormularioEntrar } from "@/app/entrar/formulario-entrar";
import { normalizarTelefone, telefoneDoSupabase, telefoneParaSupabase } from "@/lib/telefone";
import { idDe, supabaseFalso } from "./supabase-falso";

// Os cookies que sairiam na resposta para o navegador.
const { gravados } = vi.hoisted(() => ({ gravados: [] as [string, string][] }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [],
    set: (nome: string, valor: string) => gravados.push([nome, valor]),
  }),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  redirect: (destino: string) => {
    throw new Error(`IR PARA ${destino}`);
  },
}));

const INCORRETOS = { erro: "Usuário, telefone ou senha incorretos." };
const FALHOU = { erro: "Não consegui entrar. Tente de novo." };
const certo = { usuario: "João", telefone: "(11) 91234-5678", senha: "abc123" };

let falso: ReturnType<typeof supabaseFalso>;
beforeEach(() => {
  gravados.length = 0;
  falso = supabaseFalso();
  falso.logins.push({
    id: idDe(1),
    email: "",
    phone: "5511912345678",
    phone_confirmed_at: "2026-01-01T00:00:00Z",
    password: "abc123", // 6 caracteres, como numa conta antiga
    app_metadata: { usuario: "João" },
  });
  vi.spyOn(console, "error").mockReset().mockImplementation(() => {});
});
afterEach(() => {
  expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("abc123");
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("entrar no painel", () => {
  it("com os três certos, grava a sessão e vai para o painel", async () => {
    await expect(entrar(certo)).rejects.toThrow("IR PARA /painel");
    expect(gravados.length).toBeGreaterThan(0);
    expect(falso.sessoes.size).toBe(1);
    const login = falso.pedidos.find((p) => p.caminho.startsWith("/auth/v1/token"));
    expect(login?.corpo).toMatchObject({ phone: "5511912345678", password: "abc123" });
  });

  it("o master entra pela mesma tela e vai para /master", async () => {
    falso.logins[0].app_metadata = { usuario: "João", papel: "master" };
    await expect(entrar(certo)).rejects.toThrow("IR PARA /master");
    expect(falso.sessoes.size).toBe(1);
  });

  it("o usuário vale sem acento e com maiúsculas trocadas", async () => {
    await expect(entrar({ ...certo, usuario: " JOAO " })).rejects.toThrow("IR PARA /painel");
  });

  it.each([
    ["usuário", { usuario: "Maria" }],
    ["telefone", { telefone: "(11) 91234-5679" }],
    ["senha", { senha: "abc124" }],
    ["usuário fora das regras", { usuario: "a" }],
    ["telefone fora das regras", { telefone: "123" }],
    ["senha vazia", { senha: "" }],
  ])("%s errado: a mesma mensagem, sem cookie e sem sessão aberta", async (_nome, mudanca) => {
    expect(await entrar({ ...certo, ...mudanca })).toEqual(INCORRETOS);
    expect(gravados).toEqual([]);
    expect(falso.sessoes.size).toBe(0);
  });

  it("com o usuário errado, a sessão chegou a existir e foi encerrada", async () => {
    await entrar({ ...certo, usuario: "Maria" });
    const caminhos = falso.pedidos.map((p) => p.caminho.split("?")[0]);
    expect(caminhos).toEqual(["/auth/v1/token", "/auth/v1/logout"]);
    expect(falso.pedidos[1].caminho).toContain("scope=local");
  });

  it.each([[{}], [{ usuario: "" }], [{ usuario: 7 }]])(
    "login sem usuário gravado (%j) não entra",
    async (app_metadata) => {
      falso.logins[0].app_metadata = app_metadata;
      expect(await entrar(certo)).toEqual(INCORRETOS);
      expect(gravados).toEqual([]);
      expect(falso.sessoes.size).toBe(0);
    },
  );

  it("Phone desligado: mensagem geral, e o código só no log", async () => {
    falso.opcoes.phone = false;
    expect(await entrar(certo)).toEqual(FALHOU);
    expect(gravados).toEqual([]);
    expect(vi.mocked(console.error).mock.calls[0]).toContain("phone_provider_disabled");
  });

  it("limite do Supabase e falta de conexão também", async () => {
    falso.falhas["POST /auth/v1/token"] = () => falso.recusa(429, "over_request_rate_limit");
    expect(await entrar(certo)).toEqual(FALHOU);
    expect(vi.mocked(console.error).mock.calls[0]).toContain("over_request_rate_limit");
    falso.falhas["POST /auth/v1/token"] = () => {
      throw new TypeError("fetch failed");
    };
    expect(await entrar(certo)).toEqual(FALHOU);
    expect(gravados).toEqual([]);
  });

  it("se a sessão não puder ser guardada, ela é encerrada", async () => {
    falso.falhas["GET /auth/v1/user"] = () => falso.recusa(500, "unexpected_failure");
    expect(await entrar(certo)).toEqual(FALHOU);
    expect(gravados).toEqual([]);
    expect(falso.sessoes.size).toBe(0);
  });

  it("não quebra com tipo errado", async () => {
    for (const digitado of [null, undefined, "x", { usuario: 1, telefone: {}, senha: [] }]) {
      expect(await entrar(digitado as never)).toEqual(INCORRETOS);
    }
    expect(falso.pedidos).toEqual([]);
  });

  it("a página pede os três campos, com a senha escondida", () => {
    const html = renderToStaticMarkup(createElement(FormularioEntrar));
    const rotulos = [...html.matchAll(/<label[^>]*>([^<]*)/g)].map(([, r]) => r);
    expect(rotulos).toEqual(["Nome de usuário", "Telefone com DDD", "Senha"]);
    expect(html).toContain('type="password"');
    expect(html).toContain("Mostrar</button>");
    expect(html).toContain('method="post"');
  });
});

describe("telefone no Supabase", () => {
  it.each([
    ["11912345678", "5511912345678"],
    ["1133334444", "551133334444"],
    ["55912345678", "5555912345678"], // DDD 55, Santa Maria
    ["5533334444", "555533334444"],
  ])("%s vai como %s e volta igual", (numeros, guardado) => {
    expect(telefoneParaSupabase(numeros)).toBe(guardado);
    expect(telefoneDoSupabase(guardado)).toBe(numeros);
  });

  it("o que a pessoa digita com DDD 55 chega certo", () => {
    expect(telefoneParaSupabase(normalizarTelefone("(55) 91234-5678")!)).toBe("5555912345678");
  });

  it.each([null, undefined, "", "14155552671"])("%s não é um telefone daqui", (guardado) => {
    expect(telefoneDoSupabase(guardado)).toBeNull();
  });
});

it("não sobrou e-mail em src/", () => {
  const src = path.join(import.meta.dirname, "../src");
  const arquivos = readdirSync(src, { recursive: true, withFileTypes: true })
    .filter((item) => item.isFile() && /\.(tsx?|css)$/.test(item.name))
    .map((item) => path.join(item.parentPath, item.name));
  expect(arquivos.length).toBeGreaterThan(50);
  expect(arquivos.filter((a) => /e-?mail/i.test(readFileSync(a, "utf8")))).toEqual([]);
});
