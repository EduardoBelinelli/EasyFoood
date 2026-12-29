import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { programaDeLogins } from "../scripts/programa-logins";
import { idDe, supabaseFalso } from "./supabase-falso";

const DONO = idDe(1);
const FUNCIONARIO = idDe(2);
const SENHA = "senha-bem-secreta";

let falso: ReturnType<typeof supabaseFalso>;

/** Responde às perguntas em ordem. Devolve tudo o que apareceu na tela. */
async function rodar(...respostas: string[]) {
  const tela: string[] = [];
  const responder = async (pergunta: string) => {
    tela.push(pergunta);
    const resposta = respostas.shift();
    if (resposta === undefined) throw new Error(`Pergunta a mais: ${pergunta}`);
    return resposta;
  };
  const codigo = await programaDeLogins({
    escrever: (texto) => tela.push(texto),
    perguntar: responder,
    perguntarSenha: responder,
  });
  expect(respostas).toEqual([]);
  const texto = tela.join("\n");
  expect(texto).not.toContain("segredo-de-teste"); // a chave secreta
  expect(texto).not.toContain(SENHA);
  return { codigo, texto };
}
const gravacoes = () => falso.pedidos.filter((p) => p.metodo !== "GET");
const linha = () => falso.tabelas.funcionarios[0];

beforeEach(() => {
  falso = supabaseFalso();
  const antigo = { phone: "", password: "abc123" };
  falso.logins.push(
    {
      ...antigo,
      id: DONO,
      email: "dono@exemplo.com",
      app_metadata: { provider: "email", providers: ["email"] },
    },
    {
      ...antigo,
      id: FUNCIONARIO,
      email: "bia@exemplo.com",
      app_metadata: { provider: "email", providers: ["email"], papel: "funcionario" },
    },
  );
  falso.tabelas.lojas.push({ id: "loja-1", nome: "X-Tudo", dono_id: DONO });
  falso.tabelas.funcionarios.push({
    loja_id: "loja-1",
    usuario_id: FUNCIONARIO,
    nome: "Bia Souza",
    telefone: null,
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("antes de começar", () => {
  it("com Phone desligado, avisa e sai sem ler nem mudar nada", async () => {
    falso.opcoes.phone = false;
    const { codigo, texto } = await rodar();
    expect(codigo).toBe(1);
    expect(texto).toBe("Ligue o Phone no Supabase antes. Veja o README.");
    expect(falso.pedidos.map((p) => p.caminho)).toEqual(["/auth/v1/settings"]);
  });

  it("sem o .env.local preenchido, nem tenta", async () => {
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    expect((await rodar()).texto).toBe("Falta preencher o .env.local. Veja o README.");
    expect(falso.pedidos).toEqual([]);
  });

  it("sem conexão, avisa e sai", async () => {
    falso.falhas["GET /auth/v1/settings"] = () => {
      throw new TypeError("fetch failed");
    };
    const { codigo, texto } = await rodar();
    expect(codigo).toBe(1);
    expect(texto).toContain("Não consegui falar com o Supabase.");
  });

  it("sem o SQL 013, diz qual arquivo falta", async () => {
    falso.falhas["GET /rest/v1/funcionarios"] = () => falso.recusa(400, "42703");
    expect((await rodar()).texto).toContain("Rode antes o sql/013_login_loja.sql");
  });
});

it("lista quem é cada um, a loja, o que falta e o e-mail antigo", async () => {
  const { codigo, texto } = await rodar("");
  expect(codigo).toBe(0);
  const falta = "FALTA: nome de usuário e telefone";
  expect(texto).toContain(`1. Dono | X-Tudo | e-mail antigo: dono@exemplo.com | ${falta}`);
  expect(texto).toContain(
    `2. Funcionário | X-Tudo | e-mail antigo: bia@exemplo.com | ${falta}`,
  );
  expect(gravacoes()).toEqual([]);
});

it("lista todos, mesmo com muitos logins", async () => {
  for (let n = 3; n <= 450; n++) {
    falso.logins.push({ ...falso.logins[0], id: idDe(n), app_metadata: {} });
  }
  expect((await rodar("")).texto).toContain("450. Dono | sem loja");
});

describe("completar logins antigos", () => {
  const dono = ["Zé", "Zeca", "11 1234", "Zeca", "(11) 91234-5678", "s"];
  const bia = ["Bia", "(55) 91234-5678", "s"];

  it("completa os dois; senha, e-mail e papel não mudam", async () => {
    const { texto } = await rodar("1", "Zeca", "(11) 91234-5678", "s", ...bia, "");
    expect(falso.logins).toMatchObject([
      {
        email: "dono@exemplo.com",
        password: "abc123",
        phone: "5511912345678",
        app_metadata: { usuario: "Zeca", provider: "email" },
      },
      {
        email: "bia@exemplo.com",
        password: "abc123",
        phone: "5555912345678",
        app_metadata: { usuario: "Bia", papel: "funcionario" },
      },
    ]);
    expect(falso.logins[0].app_metadata).not.toHaveProperty("papel");
    expect(falso.logins.every((l) => l.phone_confirmed_at)).toBe(true);
    expect(linha()).toMatchObject({ nome: "Bia", telefone: "55912345678" });
    expect(texto).toContain('Vou gravar: usuário "Zeca" e telefone (11) 91234-5678.');
    expect(texto).toContain("1. Dono | X-Tudo | Zeca | (11) 91234-5678 | e-mail antigo");
    // Nada do que foi enviado leva senha ou e-mail.
    expect(JSON.stringify(gravacoes())).not.toMatch(/password|"email/);
  });

  it("o que está fora das regras é perguntado de novo", async () => {
    const { texto } = await rodar("1", "Zé", "11 1234", ...dono.slice(3), "", "");
    expect(texto).toContain("Use de 3 a 30 letras ou números.");
    expect(texto).toContain("Escreva o telefone com DDD, como (11) 91234-5678.");
    expect(falso.logins[0].phone).toBe("5511912345678");
  });

  it("Enter vazio pula, e responder não também não grava", async () => {
    await rodar("1", "", "Bia", "", "");
    await rodar("1", "", "Bia", "(55) 91234-5678", "n", "");
    expect(gravacoes()).toEqual([]);
  });

  it("telefone de outro login é recusado antes de gravar", async () => {
    const { texto } = await rodar(
      "1",
      ...["Zeca", "11912345678", "s"],
      ...["Bia", "(11) 91234-5678", "Bia", "(11) 91234-5679", "s"],
      "",
    );
    expect(texto).toContain("Este telefone já é de outro login.");
    expect(falso.logins.map((l) => l.phone)).toEqual(["5511912345678", "5511912345679"]);
    expect(gravacoes()).toHaveLength(3);
  });

  it("falha no meio: diz o que ficou feito, e rodar de novo conserta sem perguntar tudo", async () => {
    falso.falhas["PATCH /rest/v1/funcionarios"] = () => falso.recusa(503, "XX000");
    const { texto } = await rodar("1", "", ...bia, "");
    expect(texto).toContain("O login foi gravado e já funciona, mas a página Loja");
    expect(texto).toContain("FALTA: dados na página Loja");
    expect(falso.logins[1].phone).toBe("5555912345678");
    expect(linha()).toMatchObject({ nome: "Bia Souza", telefone: null });

    delete falso.falhas["PATCH /rest/v1/funcionarios"];
    falso.pedidos.length = 0;
    await rodar("1", "", "s", "");
    expect(linha()).toMatchObject({ nome: "Bia", telefone: "55912345678" });
    expect(gravacoes().map((p) => p.metodo)).toEqual(["PATCH"]);
  });

  it("se o login não gravar, a linha do funcionário também não muda", async () => {
    falso.falhas["PUT /auth/v1/admin/users/id"] = () => falso.recusa(500, "unexpected_failure");
    const { texto } = await rodar("1", "", ...bia, "");
    expect(texto).toContain("Não consegui confirmar a gravação deste login.");
    expect(texto).toContain("(código: 500)");
    expect(linha()).toMatchObject({ nome: "Bia Souza", telefone: null });

    delete falso.falhas["PUT /auth/v1/admin/users/id"];
    await rodar("1", "", ...bia, "");
    expect(linha()).toMatchObject({ nome: "Bia", telefone: "55912345678" });
  });

  it("com todos completos, não pergunta nada", async () => {
    await rodar("1", "Zeca", "(11) 91234-5678", "s", ...bia, "");
    expect((await rodar("1", "")).texto).toContain("Todos os logins já estão completos.");
  });
});

describe("criar login master", () => {
  const ana = ["2", "Ana", "(21) 91234-5678"];

  it("cria confirmado, com o usuário e o papel, e a lista mostra Master", async () => {
    const { texto } = await rodar(...ana, SENHA, SENHA, "");
    expect(falso.logins[2]).toMatchObject({
      email: "",
      phone: "5521912345678",
      password: SENHA,
      app_metadata: { usuario: "Ana", papel: "master" },
    });
    expect(falso.logins[2].phone_confirmed_at).toBeTruthy();
    expect(texto).toContain("2 - Criar login master");
    expect(texto).toContain("3. Master | Ana | (21) 91234-5678 | completo");
    expect(texto).not.toContain("Criar login de dono");
  });

  it("só pode existir um: o segundo é recusado sem perguntar nada", async () => {
    await rodar(...ana, SENHA, SENHA, "");
    falso.pedidos.length = 0;
    expect((await rodar("2", "")).texto).toContain("Já existe um login master.");
    expect(gravacoes()).toEqual([]);
    expect(falso.logins).toHaveLength(3);
  });

  it("outro terminal criou enquanto a senha era digitada: não cria outro", async () => {
    const respostas = [...ana, SENHA, SENHA, ""];
    const tela: string[] = [];
    const responder = async () => {
      if (respostas.length === 2) {
        falso.logins.push({ ...falso.logins[0], id: idDe(9), app_metadata: { papel: "master" } });
      }
      return respostas.shift()!;
    };
    await programaDeLogins({
      escrever: (texto) => tela.push(texto),
      perguntar: responder,
      perguntarSenha: responder,
    });
    expect(tela).toContain("Já existe um login master.");
    expect(gravacoes()).toEqual([]);
  });

  it("senha com menos de 12 caracteres ou diferente é pedida de novo", async () => {
    const { texto } = await rodar(
      ...[...ana, "12345678901", SENHA, "outra-senha-longa", SENHA, SENHA, ""],
    );
    expect(texto).toContain("A senha precisa ter pelo menos 12 caracteres.");
    expect(texto).toContain("As duas senhas não são iguais.");
    expect(falso.logins[2].password).toBe(SENHA);
  });

  it("telefone repetido não chega a pedir a senha", async () => {
    falso.logins[0].phone = "5511912345678";
    const { texto } = await rodar("2", "Ana", "(11) 91234-5678", "");
    expect(texto).toContain("Este telefone já é de outro login.");
    expect(gravacoes()).toEqual([]);
  });

  it("a opção 3 troca a senha dele, também com 12 caracteres", async () => {
    await rodar(...ana, SENHA, SENHA, "");
    const nova = "nova-senha-longa";
    const { texto } = await rodar("3", "3", "12345678901", nova, nova, "");
    expect(texto).toContain("A senha precisa ter pelo menos 12 caracteres.");
    expect(falso.logins[2]).toMatchObject({
      password: nova,
      app_metadata: { papel: "master" },
    });
  });
});

describe("trocar senha", () => {
  it("troca só a do login escolhido", async () => {
    const { texto } = await rodar("3", "2", "1234567", SENHA, SENHA, "");
    expect(texto).toContain("A senha precisa ter pelo menos 8 caracteres.");
    expect(falso.logins.map((l) => l.password)).toEqual(["abc123", SENHA]);
    expect(gravacoes().map((p) => p.corpo)).toEqual([{ password: SENHA }]);
  });

  it("número fora da lista, ou senha vazia, não muda nada", async () => {
    await rodar("3", "9", "3", "0", "3", "x", "3", "1", "", "");
    expect(gravacoes()).toEqual([]);
  });
});
