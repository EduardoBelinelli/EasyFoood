import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/cep/route";
import { preencherCep, type EnderecoComCep } from "@/app/loja/[slug]/preencher-cep";
import { buscarCep } from "@/lib/buscar-cep";
import { mascararCep, perguntarCep, type RespostaCep } from "@/lib/cep";

// Nenhum teste chama o ViaCEP: as respostas são de mentira, no formato das de verdade.
const SE = {
  ...{ cep: "01001-000", logradouro: "Praça da Sé", complemento: "lado ímpar" },
  ...{ bairro: "Sé", localidade: "São Paulo", uf: "SP", estado: "São Paulo" },
};
const LUGAR = { rua: "Praça da Sé", bairro: "Sé", cidade: "São Paulo", estado: "SP" };
const NAO_EXISTE = { ok: false, motivo: "nao-existe" };
const FALHA = { ok: false, motivo: "falha" };

const fetch = vi.fn<(alvo: string, init: RequestInit) => Promise<Response>>();
const responder = (corpo: unknown, status = 200) =>
  fetch.mockImplementation(async () => Response.json(corpo, { status }));

beforeEach(() => {
  fetch.mockReset();
  vi.stubGlobal("fetch", fetch);
  vi.spyOn(console, "error").mockReset().mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const registro = () => vi.mocked(console.error).mock.calls.flat().map(String).join(" ");

describe("máscara", () => {
  it.each([
    ["", ""],
    ["01001", "01001"],
    ["010010", "01001-0"],
    ["01001-", "01001"], // apagou o último: o traço sai junto
    ["01001000", "01001-000"],
    [" 01001-000 9", "01001-000"],
    ["abc", ""],
  ])("%j vira %j", (texto, esperado) => expect(mascararCep(texto)).toBe(esperado));
});

describe("buscar no ViaCEP", () => {
  it("encontrado: só o CEP vai para o serviço, e só quatro campos voltam", async () => {
    responder(SE);
    expect(await buscarCep("01001000")).toEqual({ ok: true, lugar: LUGAR });
    const [alvo, init] = fetch.mock.lastCall!;
    expect(alvo).toBe("https://viacep.com.br/ws/01001000/json/");
    expect(Object.keys(init).sort()).toEqual(["cache", "signal"]);
  });

  it.each(["true", true])("não existe, com erro %j", async (erro) => {
    responder({ erro });
    expect(await buscarCep("99999999")).toEqual(NAO_EXISTE);
    expect(console.error).not.toHaveBeenCalled();
  });

  it.each(["", "0100100", "010010000", "01001-000", "0100100a", "../x", 1001000, null, ["01001000"]])(
    "%j não é CEP: nem chama o serviço",
    async (cep) => {
      expect(await buscarCep(cep)).toEqual(NAO_EXISTE);
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it("CEP único de cidade: sem rua e sem bairro", async () => {
    responder({ ...SE, logradouro: "", bairro: "", localidade: "Pirajuí" });
    expect(await buscarCep("16600000")).toEqual({
      ok: true,
      lugar: { rua: "", bairro: "", cidade: "Pirajuí", estado: "SP" },
    });
  });

  it.each<[string, () => Promise<Response>]>([
    ["sem rede", async () => Promise.reject(new TypeError("falhou em /ws/01001000/"))],
    ["erro 500", async () => new Response("x", { status: 500 })],
    ["página no lugar dos dados", async () => new Response("<html>01001000")],
    ["null", async () => Response.json(null)],
    ["lista", async () => Response.json([SE])],
    ["texto", async () => Response.json("oi")],
    ["sem cidade", async () => Response.json({ ...SE, localidade: undefined })],
    ["cidade de outro tipo", async () => Response.json({ ...SE, localidade: { a: 1 } })],
    ["estado por extenso", async () => Response.json({ ...SE, uf: "São Paulo" })],
  ])("%s é falha, e o CEP não vai para o registro", async (_nome, resposta) => {
    fetch.mockImplementation(resposta);
    expect(await buscarCep("01001000")).toEqual(FALHA);
    expect(registro()).toContain("Falha ao buscar o CEP");
    expect(registro()).not.toMatch(/01001|Sé|html/);
  });

  it("tipos errados viram vazio, e texto enorme é cortado", async () => {
    responder({ ...SE, logradouro: 5, bairro: "b".repeat(5000) });
    expect(await buscarCep("01001000")).toMatchObject({
      lugar: { rua: "", bairro: "b".repeat(60) },
    });
    responder({ ...SE, logradouro: ` Rua\n${"a".repeat(5000)}`, localidade: "c".repeat(99) });
    const { lugar } = (await buscarCep("01001000")) as Extract<RespostaCep, { ok: true }>;
    expect(lugar.rua).toBe(`Rua ${"a".repeat(116)}`);
    expect(lugar.cidade).toHaveLength(60);
  });

  it("demora: desiste em 5 segundos", async () => {
    const prazo = vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      expect(ms).toBe(5000);
      return AbortSignal.abort(new DOMException("tempo", "TimeoutError"));
    });
    fetch.mockImplementation(async (_alvo, init) => {
      init.signal!.throwIfAborted();
      return Response.json(SE);
    });
    expect(await buscarCep("01001000")).toEqual(FALHA);
    prazo.mockRestore();
  });
});

describe("a rota e a tela", () => {
  const chamar = async (body: string) =>
    POST(new Request("http://x.invalid/cep", { method: "POST", body }));

  it("a rota devolve a resposta sem guardar", async () => {
    responder(SE);
    const resposta = await chamar('{"cep":"01001000"}');
    expect(await resposta.json()).toEqual({ ok: true, lugar: LUGAR });
    expect(resposta.headers.get("cache-control")).toBe("no-store");
  });

  it.each(["", "x", "null", "[]", '{"cep":{"a":1}}'])("corpo %j não quebra", async (body) => {
    expect(await (await chamar(body)).json()).toEqual(NAO_EXISTE);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("a tela manda o CEP no corpo, nunca no endereço da página", async () => {
    responder({ ok: true, lugar: LUGAR });
    expect(await perguntarCep("01001-000")).toEqual({ ok: true, lugar: LUGAR });
    const [alvo, init] = fetch.mock.lastCall!;
    expect(alvo).toBe("/cep");
    expect(init).toMatchObject({ method: "POST", body: '{"cep":"01001000"}' });
  });

  it("sem internet ou com erro do servidor, é falha", async () => {
    fetch.mockRejectedValue(new TypeError("rede"));
    expect(await perguntarCep("01001-000")).toEqual(FALHA);
    responder(null, 500);
    expect(await perguntarCep("01001-000")).toEqual(FALHA);
  });
});

describe("preencher o endereço novo", () => {
  const bairros = [
    { id: "b1", nome: " SE ", taxaCentavos: 500 },
    { id: "b2", nome: "Centro", taxaCentavos: 800 },
  ];
  const vazio: EnderecoComCep = { cep: "01001-000", rua: "", bairroId: "", buscandoCep: true };
  const achado = (mudanca = {}): RespostaCep => ({ ok: true, lugar: { ...LUGAR, ...mudanca } });
  const chegou = (
    resposta: RespostaCep,
    antes: Partial<EnderecoComCep> = {},
    pedido: Partial<EnderecoComCep> = {},
  ) => {
    const tela = { ...vazio, ...pedido, ...antes };
    return { ...tela, ...preencherCep(tela, { ...vazio, ...pedido }, resposta, bairros) };
  };

  it("bairro na lista, sem olhar acento nem maiúscula: já vem escolhido", () => {
    expect(chegou(achado())).toMatchObject({
      ...{ rua: "Praça da Sé", bairroId: "b1", sobreCep: "São Paulo - SP" },
      ...{ buscandoCep: false, bairroFora: undefined },
    });
  });

  it("bairro fora da lista: preenche a rua e pede para escolher", () => {
    // O escolhido antes não é o do CEP: não pode ficar com a taxa errada.
    expect(chegou(achado({ bairro: "Moema" }), {}, { bairroId: "b2" })).toMatchObject({
      ...{ rua: "Praça da Sé", bairroId: "", bairroFora: "Moema" },
    });
  });

  it("CEP único de cidade: mostra a cidade e não mexe no que a pessoa escolheu", () => {
    const unico = achado({ rua: "", bairro: "" });
    expect(chegou(unico, {}, { rua: "Rua A", bairroId: "b2" })).toMatchObject({
      ...{ rua: "Rua A", bairroId: "b2", sobreCep: "São Paulo - SP", bairroFora: undefined },
    });
  });

  it.each<[RespostaCep, string]>([
    [{ ok: false, motivo: "nao-existe" }, "CEP não encontrado. Preencha o endereço."],
    [{ ok: false, motivo: "falha" }, "Não consegui buscar o CEP. Preencha o endereço."],
  ])("%j avisa e deixa continuar", (resposta, aviso) => {
    expect(chegou(resposta, {}, { rua: "Rua A", bairroId: "b2" })).toMatchObject({
      ...{ sobreCep: aviso, buscandoCep: false, rua: "Rua A", bairroId: "b2" },
    });
  });

  it("resposta atrasada: não troca o que a pessoa digitou depois, nem vale para outro CEP", () => {
    expect(chegou(achado(), { rua: "Rua B" })).toMatchObject({ rua: "Rua B", bairroId: "b1" });
    expect(chegou(achado(), { bairroId: "b2" })).toMatchObject({
      ...{ rua: "Praça da Sé", bairroId: "b2" },
    });
    const outro = { cep: "04001-000", rua: "", buscandoCep: true };
    expect(chegou(achado(), outro)).toEqual({ ...vazio, ...outro });
  });

  it("CEP novo sem rua: o que veio do CEP anterior sai, e o corrigido pela pessoa fica", () => {
    const primeiro = chegou(achado());
    const falha: RespostaCep = { ok: false, motivo: "falha" };
    expect(chegou(falha, {}, { ...primeiro, cep: "04001-000" })).toMatchObject({
      ...{ rua: "", bairroId: "" },
    });
    const corrigido = { ...primeiro, cep: "04001-000", rua: "Rua certa" };
    expect(chegou(falha, {}, corrigido).rua).toBe("Rua certa");
  });
});
