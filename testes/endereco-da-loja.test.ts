import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { salvarLoja } from "@/app/painel/loja/acoes";
import { FormularioLoja } from "@/app/painel/loja/formulario-loja";
import type { Loja } from "@/lib/acesso";
import { montarEndereco, SEM_ENDERECO, type DigitadoLoja } from "@/lib/dados-loja";

const { estado, gravacoes, buscarCep } = vi.hoisted(() => ({
  estado: { loja: null as unknown },
  gravacoes: [] as Record<string, unknown>[],
  buscarCep: vi.fn(),
}));
vi.mock("@/lib/buscar-cep", () => ({ buscarCep }));
vi.mock("@/lib/acesso", () => ({
  exigirDono: async () => estado.loja,
}));
vi.mock("@/lib/supabase/servidor", () => {
  const gravar = (dados: Record<string, unknown>) => {
    gravacoes.push(dados);
    const fim = { eq: () => fim, select: () => fim, single: async () => ({ error: null }) };
    return fim;
  };
  return { criarClienteServidor: async () => ({ from: () => ({ update: gravar }) }) };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {} }));

const LUGAR = { rua: "Av. Central", bairro: "Centro", cidade: "São Paulo", estado: "SP" };
const TEXTO = "Av. Central, 100 - Centro, São Paulo - SP, 01001-000";
const base = {
  ...{ id: "l1", nome: "X-Tudo", slug: "x-tudo", telefone: "", papel: "dono" as const },
  ...{ aberta: true, aceita_entrega: false, pedido_minimo_centavos: 0 },
  ...{ logo_caminho: null, banner_caminho: null, cor: "laranja" as const },
};
const semEndereco: Loja = { ...base, ...SEM_ENDERECO };
const antiga: Loja = { ...semEndereco, endereco: "Rua Velha, 5" };
const comCep: Loja = { ...base, ...montarEndereco("01001000", "100", LUGAR) };

const digitado = (mudanca: Partial<DigitadoLoja> = {}): DigitadoLoja => ({
  ...{ nome: "X-Tudo", telefone: "", aceitaEntrega: false, pedidoMinimo: "" },
  ...{ cep: "01001-000", numero: "100", rua: "Av. Central", bairro: "Centro" },
  ...mudanca,
});
const semCep = { cep: "", numero: "", rua: "", bairro: "" };

beforeEach(() => {
  estado.loja = semEndereco;
  gravacoes.length = 0;
  buscarCep.mockReset().mockResolvedValue({ ok: true, lugar: LUGAR });
});

describe("salvar o endereço da loja", () => {
  it.each([
    ["na loja sem endereço", semEndereco],
    ["no lugar do endereço antigo", antiga],
  ])("com CEP, %s: grava o texto e as partes", async (_nome, loja) => {
    estado.loja = loja;
    expect(await salvarLoja(digitado())).toEqual({ ok: true, lugar: LUGAR });
    expect(buscarCep).toHaveBeenCalledExactlyOnceWith("01001000");
    expect(gravacoes).toEqual([
      expect.objectContaining({
        ...{ endereco: TEXTO, cep: "01001000", endereco_rua: "Av. Central" },
        ...{ endereco_numero: "100", endereco_bairro: "Centro" },
        ...{ endereco_cidade: "São Paulo", endereco_estado: "SP" },
      }),
    ]);
  });

  it("endereço forjado: vale o do CEP, e nada mais entra", async () => {
    const forjado = {
      ...digitado({ rua: "Rua Falsa", bairro: "Falso" }),
      ...{ endereco: "Falso", cidade: "Falsa", endereco_cidade: "Falsa", estado: "XX" },
    };
    estado.loja = comCep; // mesmo CEP e número: só a rua e o bairro foram trocados
    await salvarLoja(forjado);
    expect(gravacoes[0].endereco).toBe(TEXTO);
    expect(JSON.stringify(gravacoes)).not.toMatch(/Fals|XX/);
  });

  it("endereço do cardápio forjado: salva o resto, e ele não chega ao banco", async () => {
    const forjado = { ...digitado({ nome: "Novo nome" }), slug: "roubado", dono_id: "u2" };
    expect((await salvarLoja(forjado)).ok).toBe(true);
    expect(gravacoes[0]).toMatchObject({ nome: "Novo nome" });
    expect(gravacoes[0]).not.toHaveProperty("slug");
    expect(gravacoes[0]).not.toHaveProperty("dono_id");
  });

  it.each([
    ["com CEP", comCep, {}],
    ["antigo, sem CEP", antiga, semCep],
    ["nenhum", semEndereco, semCep],
  ])("endereço %s que não mudou: o telefone é salvo com o ViaCEP fora do ar", async (_n, loja, e) => {
    estado.loja = loja;
    buscarCep.mockResolvedValue({ ok: false, motivo: "falha" });
    const telefone = "(11) 91234-5678";
    expect((await salvarLoja(digitado({ ...e, telefone }))).ok).toBe(true);
    expect(buscarCep).not.toHaveBeenCalled();
    expect(gravacoes[0]).toMatchObject({ telefone });
    expect(Object.keys(gravacoes[0]).filter((c) => /cep|endereco/.test(c))).toEqual([]);
  });

  it("apagar o CEP deixa a loja sem endereço", async () => {
    estado.loja = comCep;
    expect((await salvarLoja(digitado({ cep: "" }))).ok).toBe(true);
    expect(gravacoes[0]).toMatchObject(SEM_ENDERECO);
    expect(buscarCep).not.toHaveBeenCalled();
  });

  it.each<[string, object, object]>([
    ["fora do ar", { motivo: "falha" }, { erros: {}, geral: "Não consegui buscar o CEP. Tente de novo." }],
    ["inexistente", { motivo: "nao-existe" }, { erros: { cep: "CEP não encontrado. Confira os números." } }],
  ])("%s: nada é salvo", async (_nome, resposta, aviso) => {
    estado.loja = comCep;
    buscarCep.mockResolvedValue({ ok: false, ...resposta });
    expect(await salvarLoja(digitado({ numero: "200" }))).toEqual({ ok: false, ...aviso });
    expect(gravacoes).toEqual([]);
  });

  it("CEP único de cidade: a rua e o bairro digitados valem, e a rua é obrigatória", async () => {
    const lugar = { ...LUGAR, rua: "", bairro: "" };
    buscarCep.mockResolvedValue({ ok: true, lugar });
    expect(await salvarLoja(digitado({ rua: "", bairro: "" }))).toEqual({
      ok: false,
      erros: { rua: "Escreva a rua." },
      lugar,
    });
    expect(gravacoes).toEqual([]);
    await salvarLoja(digitado({ rua: "Rua 1", bairro: "" }));
    expect(gravacoes[0].endereco).toBe("Rua 1, 100, São Paulo - SP, 01001-000");
    await salvarLoja(digitado({ rua: "Rua 1", bairro: "Vila" }));
    expect(gravacoes[1].endereco).toBe("Rua 1, 100 - Vila, São Paulo - SP, 01001-000");
  });

  it("o texto nunca passa de 200 letras, e o fim dele não é cortado", () => {
    const a = (n: number) => "a".repeat(n);
    const enorme = { rua: a(120), bairro: a(60), cidade: a(60), estado: "SP" };
    const { endereco, endereco_rua } = montarEndereco("01001000", a(20), enorme);
    expect(endereco).toHaveLength(200);
    expect(endereco).toMatch(/ - SP, 01001-000$/);
    expect(endereco_rua).toHaveLength(120);
    expect(montarEndereco("01001000", "100 loja 2", LUGAR).endereco).toContain(
      "Av. Central, 100 loja 2 - Centro",
    );
  });
});

describe("formulário da loja", () => {
  const abrir = (loja: Loja) =>
    renderToStaticMarkup(createElement(FormularioLoja, { loja }));
  const campo = (html: string, rotulo: string) =>
    html.match(new RegExp(`>${rotulo}</label><input([^>]*)>`))?.[1];

  it("endereço antigo: mostra o atual e pede o CEP", () => {
    const html = abrir(antiga);
    expect(html).toContain("Rua Velha, 5");
    expect(html).toContain("Informe o CEP para atualizar o endereço.");
    expect(campo(html, "CEP")).toContain('value=""');
    expect(campo(html, "Rua")).toBeUndefined();
  });

  it("com CEP: rua, bairro, cidade e estado só para leitura", () => {
    const html = abrir(comCep);
    expect(html).not.toContain("Informe o CEP");
    expect(campo(html, "CEP")).toContain('value="01001-000"');
    expect(campo(html, "Número")).not.toContain("readOnly");
    for (const nome of ["Rua", "Bairro", "Cidade e estado"]) {
      expect(campo(html, nome)).toContain("readOnly");
    }
  });

  it("o endereço do cardápio é um link, e não um campo", () => {
    const html = abrir(semEndereco);
    expect(html).toMatch(/<a href="\/loja\/x-tudo" target="_blank"[^>]*>\/loja\/x-tudo<\/a>/);
    expect(campo(html, "Endereço do cardápio")).toBeUndefined();
    expect(html).not.toContain('value="x-tudo"');
  });

  it("loja sem endereço: só o CEP, sem o aviso", () => {
    const html = abrir(semEndereco);
    expect(campo(html, "CEP")).toBeDefined();
    expect(html).not.toContain("Informe o CEP");
    expect(campo(html, "Número")).toBeUndefined();
  });
});
