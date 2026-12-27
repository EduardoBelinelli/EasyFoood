import {
  Children,
  isValidElement,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Campo } from "@/app/painel/cardapio/campo";
import { Carrinho } from "@/app/loja/[slug]/carrinho";
import { CupomDoPedido } from "@/app/loja/[slug]/cupom-do-pedido";
import { Finalizar } from "@/app/loja/[slug]/finalizar";
import { guardarCupom, useCupom } from "@/app/loja/[slug]/usar-cupom";
import { ERRO_CUPOM } from "@/lib/pedido";

// Sem navegador nos testes: a tela é chamada como função, com um estado de mentira.
const { memoria, enviarPedido, conferirCupom } = vi.hoisted(() => ({
  enviarPedido: vi.fn(),
  conferirCupom: vi.fn(),
  memoria: {
    ...{ vagas: [] as unknown[], vez: 0, fazendo: undefined as unknown },
    efeitos: [] as { fazer: () => unknown; depende: unknown[] }[],
  },
}));
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  useState(inicial: unknown) {
    const { vagas } = memoria;
    const vez = memoria.vez++;
    if (!(vez in vagas)) vagas[vez] = inicial;
    return [vagas[vez], (novo: unknown) => void (vagas[vez] = novo)];
  },
  useRef: (inicial: unknown) => ({ current: inicial }),
  useEffect: (fazer: () => unknown, depende: unknown[]) =>
    void memoria.efeitos.push({ fazer, depende }),
  useEffectEvent: (fazer: unknown) => fazer,
  useSyncExternalStore: (_ouvir: unknown, ler: () => unknown) => ler(),
  useId: () => "id",
  useTransition: () => [false, (fazer: () => unknown) => void (memoria.fazendo = fazer())],
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {} }),
  unstable_rethrow: () => {},
}));
vi.mock("@/app/loja/[slug]/acoes", () => ({ enviarPedido, conferirCupom }));
vi.mock("@/lib/pedidos-navegador", () => ({ guardarPedido: () => {} }));

type Elemento = ReactElement<Record<string, unknown> & { children?: ReactNode }>;
function todos(no: ReactNode): Elemento[] {
  return Children.toArray(no).flatMap((filho) => {
    if (!isValidElement<Elemento["props"]>(filho)) return [];
    if (filho.type === Campo) return [filho, ...todos(Campo(filho.props as never))];
    return [filho, ...todos(filho.props.children)];
  });
}
const texto = (no: ReactNode): string =>
  Children.toArray(no)
    .map((filho) =>
      isValidElement<Elemento["props"]>(filho)
        ? texto(
            typeof filho.type === "function"
              ? (filho.type as (props: unknown) => ReactNode)(filho.props)
              : filho.props.children,
          )
        : String(filho),
    )
    .join("");

beforeEach(() => {
  Object.assign(memoria, { vagas: [], vez: 0, efeitos: [], fazendo: undefined });
  enviarPedido.mockReset();
  conferirCupom.mockReset();
});

type Cupom = ReturnType<typeof useCupom>;
/** O que useCupom devolve sem cupom nenhum. */
const cupomDe = (mudanca: Partial<Cupom> = {}): Cupom => ({
  ...{ codigo: null, conferindo: false, comDesconto: false, aplicado: false },
  ...{ desconto: 0, espera: undefined, recusa: null },
  ...{ aplicar: vi.fn(), tirar: vi.fn(), conferirDeNovo: vi.fn(), esquecerRecusa: vi.fn() },
  ...mudanca,
});
const aplicado = (mudanca: Partial<Cupom> = {}) =>
  cupomDe({ codigo: "NATAL10", comDesconto: true, aplicado: true, desconto: 199, ...mudanca });
const semNbsp = (tela: string) => tela.replace(/\u00a0/g, " ");

describe("o cupom do carrinho", () => {
  const chamar = useCupom; // fora de uma tela, com o estado de mentira
  let carrinho = { quantidade: 1, subtotal: 1999 };
  let telefone = "119";
  let limpar: unknown;
  let antes: unknown[] = [];
  /** Desenha e, como no React, só refaz o efeito se algo de que ele depende mudou. */
  const desenhar = () => {
    Object.assign(memoria, { vez: 0, efeitos: [] });
    const cupom = chamar("x-tudo", carrinho, telefone);
    const [{ fazer, depende }] = memoria.efeitos;
    if (depende.some((valor, i) => valor !== antes[i]) || !antes.length) {
      if (typeof limpar === "function") limpar();
      limpar = fazer();
      antes = depende;
    }
    return cupom;
  };
  /** Passa o tempo e desenha com o que chegou. */
  const passar = async (ms: number) => {
    await vi.advanceTimersByTimeAsync(ms);
    return desenhar();
  };
  const ok = (desconto: number) => ({ ok: true, codigo: "NATAL10", desconto });

  beforeEach(() => {
    vi.useFakeTimers();
    guardarCupom("x-tudo", null);
    guardarCupom("outra", null);
    carrinho = { quantidade: 1, subtotal: 1999 };
    telefone = "119";
    antes = [];
    limpar = undefined;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("aplica em maiúsculas, confere no servidor e só então dá o desconto", async () => {
    conferirCupom.mockResolvedValue(ok(199));
    desenhar().aplicar(" natal10 ");
    expect(desenhar()).toMatchObject({ codigo: "NATAL10", conferindo: true, desconto: 0 });
    expect(await passar(400)).toMatchObject({
      ...{ conferindo: false, aplicado: true, desconto: 199 },
    });
    expect(conferirCupom).toHaveBeenCalledExactlyOnceWith("x-tudo", "NATAL10", 1999, "119");
  });

  it("vazio avisa, sem perguntar ao servidor", async () => {
    desenhar().aplicar(" ");
    expect(await passar(1000)).toMatchObject({
      ...{ codigo: null, conferindo: false, recusa: { codigo: "", erro: "Cupom inválido." } },
    });
    expect(conferirCupom).not.toHaveBeenCalled();
  });

  it("vários toques na quantidade fazem uma conferência só, no fim", async () => {
    conferirCupom.mockResolvedValue(ok(199));
    desenhar().aplicar("NATAL10");
    desenhar();
    await passar(400);
    conferirCupom.mockClear().mockResolvedValue(ok(999));
    for (const vezes of [2, 3, 4, 5]) {
      carrinho = { quantidade: vezes, subtotal: 1999 * vezes };
      expect(desenhar()).toMatchObject({ conferindo: true, comDesconto: true, desconto: 0 });
      await passar(200);
    }
    expect(conferirCupom).not.toHaveBeenCalled();
    expect(await passar(200)).toMatchObject({ aplicado: true, desconto: 999 });
    expect(conferirCupom).toHaveBeenCalledExactlyOnceWith("x-tudo", "NATAL10", 9995, "119");
  });

  it("a resposta de um carrinho que já mudou é ignorada", async () => {
    const respostas: ((resposta: object) => void)[] = [];
    conferirCupom.mockImplementation(() => new Promise((pronto) => respostas.push(pronto)));
    desenhar().aplicar("NATAL10");
    desenhar();
    await passar(400);
    carrinho = { quantidade: 2, subtotal: 3998 };
    desenhar();
    respostas[0](ok(199));
    expect(await passar(400)).toMatchObject({ conferindo: true, desconto: 0 });
    respostas[1](ok(399));
    expect(await passar(0)).toMatchObject({ conferindo: false, desconto: 399 });
  });

  it("abaixo do mínimo, fica sem desconto; passou dele, entra sozinho", async () => {
    const erro = "Este cupom vale para pedidos a partir de R$ 30,00 em produtos.";
    conferirCupom.mockImplementation(async (_slug, _codigo, subtotal) =>
      subtotal < 3000 ? { ok: false, erro, espera: true } : ok(399),
    );
    desenhar().aplicar("NATAL10");
    desenhar();
    const falta = {
      ...{ codigo: "NATAL10", espera: erro, conferindo: false, aplicado: false },
      ...{ comDesconto: false, desconto: 0, recusa: null },
    };
    expect(await passar(400)).toMatchObject(falta);
    carrinho = { quantidade: 2, subtotal: 3998 };
    desenhar();
    expect(await passar(400)).toMatchObject({
      ...{ aplicado: true, desconto: 399, espera: undefined },
    });
    carrinho = { quantidade: 1, subtotal: 1999 };
    desenhar();
    expect(await passar(400)).toMatchObject(falta);
  });

  it.each([
    ["recusado", async () => ({ ok: false, erro: "Este cupom venceu." }), "Este cupom venceu.", 400],
    ["sem internet", async () => Promise.reject(new Error("rede")), ERRO_CUPOM, 400],
    ["sem resposta nenhuma", () => new Promise(() => {}), ERRO_CUPOM, 10_400],
  ])("%s: o cupom sai, com o motivo, e não fica conferindo", async (_n, resposta, erro, ms) => {
    conferirCupom.mockImplementation(resposta);
    desenhar().aplicar("NATAL10");
    desenhar();
    expect(await passar(ms)).toMatchObject({
      ...{ codigo: null, conferindo: false, recusa: { codigo: "NATAL10", erro } },
    });
    desenhar().esquecerRecusa();
    expect(desenhar().recusa).toBeNull();
  });

  it("com o carrinho vazio, espera o primeiro item sem perguntar", async () => {
    conferirCupom.mockResolvedValue(ok(199));
    guardarCupom("x-tudo", "NATAL10");
    carrinho = { quantidade: 0, subtotal: 0 };
    desenhar();
    expect(await passar(1000)).toMatchObject({ codigo: "NATAL10", conferindo: false });
    expect(conferirCupom).not.toHaveBeenCalled();
    carrinho = { quantidade: 1, subtotal: 1999 };
    desenhar();
    expect(await passar(400)).toMatchObject({ aplicado: true, desconto: 199 });
    // Esvaziado, por exemplo em outra aba: o desconto não pode sobrar.
    carrinho = { quantidade: 0, subtotal: 0 };
    expect(desenhar()).toMatchObject({
      ...{ codigo: "NATAL10", aplicado: false, conferindo: false, desconto: 0 },
    });
  });

  it("remover e aplicar de novo confere outra vez; conferirDeNovo também", async () => {
    conferirCupom.mockResolvedValue(ok(199));
    desenhar().aplicar("NATAL10");
    desenhar();
    (await passar(400)).tirar();
    expect(desenhar()).toMatchObject({ codigo: null, recusa: null, desconto: 0 });
    desenhar().aplicar("NATAL10");
    expect(desenhar().conferindo).toBe(true);
    (await passar(400)).conferirDeNovo();
    expect(desenhar().conferindo).toBe(true);
    await passar(400);
    expect(conferirCupom).toHaveBeenCalledTimes(3);
  });

  it("guarda só o código, só nesta aba e um por loja", () => {
    const [aba, navegador] = [new Map<string, string>(), new Map<string, string>()];
    const guarda = (mapa: Map<string, string>) => ({
      getItem: (chave: string) => mapa.get(chave) ?? null,
      setItem: (chave: string, valor: string) => void mapa.set(chave, valor),
    });
    vi.stubGlobal("sessionStorage", guarda(aba));
    vi.stubGlobal("localStorage", guarda(navegador));
    guardarCupom("x-tudo", "NATAL10");
    expect([...aba]).toEqual([["cupom:x-tudo", '"NATAL10"']]);
    expect(navegador.size).toBe(0);
    expect(desenhar().codigo).toBe("NATAL10");
    memoria.vez = 0;
    expect(chamar("outra", carrinho, "").codigo).toBeNull();
  });

  it.each(["{", "5", '""', "{}"])("guardado estranho vale como sem cupom: %s", (valor) => {
    vi.stubGlobal("sessionStorage", { getItem: () => valor });
    memoria.vez = 0;
    expect(chamar("nova", carrinho, "").codigo).toBeNull();
  });
});

describe("o campo do cupom", () => {
  const desenhar = (cupom = cupomDe()) => {
    Object.assign(memoria, { vez: 0, efeitos: [] });
    const tela = CupomDoPedido({ cupom });
    const tudo = todos(tela);
    return {
      cupom,
      tela: texto(tela),
      botao: (nome: string) =>
        tudo.find((e) => e.type === "button" && texto(e) === nome)!.props
          .onClick as () => void,
      input: tudo.find((e) => e.type === "input")?.props as
        | (Record<string, unknown> & {
            onChange(e: object): void;
            onKeyDown(e: object): void;
          })
        | undefined,
      erro: () => tudo.find((e) => e.type === Campo)?.props.erro,
    };
  };
  const digitar = (value: string) => {
    desenhar().botao("Adicionar cupom")();
    desenhar().input!.onChange({ target: { value } });
  };

  it("Enter e o botão aplicam o que foi digitado", () => {
    digitar("natal10");
    const { cupom, input, botao } = desenhar();
    const preventDefault = vi.fn();
    input!.onKeyDown({ key: "a", preventDefault });
    expect(cupom.aplicar).not.toHaveBeenCalled();
    expect(preventDefault).not.toHaveBeenCalled();
    input!.onKeyDown({ key: "Enter", preventDefault });
    // Sem isto, o mesmo Enter apertaria o Remover, que entra no lugar com o foco.
    expect(preventDefault).toHaveBeenCalledOnce();
    botao("Aplicar")();
    expect(vi.mocked(cupom.aplicar).mock.calls).toEqual([["natal10"], ["natal10"]]);
  });

  it("recusado, abre com o motivo e o código para corrigir", () => {
    const recusa = { codigo: "NATAL10", erro: "Este cupom venceu." };
    const { erro, input } = desenhar(cupomDe({ recusa }));
    expect(erro()).toBe("Este cupom venceu.");
    expect(input!.value).toBe("NATAL10");
  });

  it("aplicado, conferindo ou à espera do valor, dá para remover", () => {
    const { tela, botao, cupom } = desenhar(aplicado());
    expect(tela).toBe("Cupom NATAL10 aplicadoRemover");
    botao("Remover")();
    expect(cupom.tirar).toHaveBeenCalledOnce();
    expect(desenhar(aplicado({ conferindo: true })).tela).toBe(
      "Conferindo o cupom...Remover",
    );
    expect(desenhar(cupomDe({ codigo: "NATAL10", espera: "Falta valor." })).tela).toBe(
      "Cupom NATAL10Falta valor.Remover",
    );
  });

  it("não puxa o foco sozinho: nem autoFocus, nem o efeito sem a pessoa usar o cupom", () => {
    const olhou = vi.fn();
    vi.stubGlobal("document", {
      get activeElement() {
        return olhou();
      },
    });
    for (const cupom of [cupomDe(), aplicado(), cupomDe({ recusa: { codigo: "A", erro: "x" } })]) {
      expect(desenhar(cupom).input?.autoFocus).toBeUndefined();
      memoria.efeitos[0].fazer();
    }
    expect(olhou).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe("carrinho com cupom", () => {
  const desenhar = (cupom: Cupom, quantidade = 1) => {
    memoria.vez = 0;
    const produto = { nome: "X-Burger", disponivel: true };
    const linhas = quantidade
      ? [{ item: { quantidade }, produto, escolhas: [], preco: 1999, refazer: false }]
      : [];
    return semNbsp(
      texto(
        Carrinho({
          carrinho: { linhas, itens: [], quantidade, subtotal: 1999 * quantidade, mudar() {} },
          cupom,
          aoEditar() {},
          aoContinuar() {},
        } as unknown as ComponentProps<typeof Carrinho>),
      ),
    );
  };

  it("aplicado: Subtotal, Desconto negativo e Total dos produtos, depois do campo", () => {
    expect(desenhar(aplicado())).toContain(
      "Cupom NATAL10 aplicadoRemoverSubtotalR$ 19,99Desconto-R$ 1,99Total dos produtosR$ 18,00Continuar",
    );
    expect(desenhar(aplicado({ conferindo: true, aplicado: false, desconto: 0 }))).toContain(
      "DescontoConferindo...",
    );
  });

  it("sem cupom ou à espera do valor, só o Subtotal", () => {
    expect(desenhar(cupomDe())).toContain("Adicionar cupomSubtotalR$ 19,99Continuar");
    const espera = desenhar(cupomDe({ codigo: "NATAL10", espera: "Falta valor." }));
    expect(espera).toContain("Falta valor.RemoverSubtotalR$ 19,99Continuar");
  });

  it("vazio, não mostra o cupom", () => {
    expect(desenhar(aplicado(), 0)).toBe("Seu carrinho está vazio.");
  });
});

describe("finalizar com cupom", () => {
  const BAIRRO = "90000000-0000-4000-8000-000000000013";
  const aoMudar = vi.fn();
  const chaves: string[] = [];
  beforeEach(() => {
    aoMudar.mockReset();
    chaves.length = 0;
  });
  const abrir = (cupom = cupomDe(), { subtotal = 1999, tipo = "entrega" } = {}) => {
    memoria.vez = 0;
    const tela = Finalizar({
      cardapio: {
        ...{ slug: "x-tudo", aberta: true, aceitaEntrega: true, pedidoMinimoCentavos: 1999 },
        bairros: [{ id: BAIRRO, nome: "Centro", taxaCentavos: 500 }],
      },
      carrinho: { itens: [{}], subtotal, mudar: () => {} },
      cupom,
      digitado: {
        ...{ nome: "Ana", telefone: "11912345678", tipo, bairroId: BAIRRO, rua: "Rua A" },
        ...{ numero: "1", referencia: "", observacao: "" },
      },
      ...{ aoMudar, aoVoltar: () => {} },
      chaveDoEnvio: (conteudo: string) => chaves.push(conteudo) && "chave",
    } as unknown as ComponentProps<typeof Finalizar>);
    const tudo = todos(tela);
    const valores = tudo.find(({ type }) => type === "dl")!;
    return {
      tela: texto(tudo.find(({ type }) => type === "form")),
      valores: semNbsp(texto(valores)),
      travado: tudo.find((e) => e.props.type === "submit")!.props.disabled,
      async enviar() {
        const { onSubmit } = tudo.find(({ type }) => type === "form")!.props;
        (onSubmit as (e: object) => void)({ preventDefault() {} });
        await memoria.fazendo;
        const [, , pedido, , total, , codigo] = enviarPedido.mock.lastCall!;
        return { pedido, total, codigo };
      },
    };
  };

  it.each([
    ["entrega", "SubtotalR$ 19,99Desconto (NATAL10)-R$ 1,99Taxa de entregaR$ 5,00TotalR$ 23,00", 2300],
    ["retirada", "SubtotalR$ 19,99Desconto (NATAL10)-R$ 1,99TotalR$ 18,00", 1800],
  ])("na %s, o total é subtotal menos desconto mais taxa", async (tipo, esperado, total) => {
    enviarPedido.mockResolvedValue({ ok: true, codigo: "x", naConta: true });
    const tela = abrir(aplicado(), { tipo });
    expect(tela.valores).toBe(esperado);
    // O mínimo da loja, de 19,99, olha o subtotal antes do desconto.
    expect(tela.travado).toBe(false);
    const enviado = await tela.enviar();
    expect(enviado).toMatchObject({ total, codigo: "NATAL10" });
    expect(enviado.pedido).not.toHaveProperty("cupom");
  });

  it("carrinho mudou: não envia antes de conferir de novo", () => {
    const tela = abrir(aplicado({ conferindo: true, desconto: 0 }));
    expect(tela.valores).toContain("Desconto (NATAL10)Conferindo...");
    expect(tela.travado).toBe(true);
  });

  it("sem cupom, os valores são os de antes", () => {
    expect(abrir().valores).toBe("SubtotalR$ 19,99Taxa de entregaR$ 5,00TotalR$ 24,99");
  });

  it("o cupom entra no conteúdo que define a chave do envio", async () => {
    enviarPedido.mockResolvedValue({ ok: false });
    await abrir(aplicado()).enviar();
    await abrir(aplicado()).enviar();
    await abrir().enviar();
    expect(chaves[0]).toBe(chaves[1]);
    expect(chaves[2]).not.toBe(chaves[0]);
  });

  it("à espera do valor mínimo, o pedido vai sem cupom e sem a linha Desconto", async () => {
    enviarPedido.mockResolvedValue({ ok: false });
    const tela = abrir(cupomDe({ codigo: "NATAL10", espera: "Falta valor." }));
    expect(tela.valores).not.toContain("Desconto");
    expect(tela.travado).toBe(false);
    expect(await tela.enviar()).toMatchObject({ total: 2499, codigo: undefined });
  });

  it("não tem o campo, mas mostra por que o cupom saiu", () => {
    expect(abrir().tela).not.toContain("Adicionar cupom");
    const recusa = { codigo: "NATAL10", erro: "Este cupom venceu." };
    expect(abrir(cupomDe({ recusa })).tela).toContain("Este cupom venceu.");
  });

  it("pedido enviado: o cupom some", async () => {
    enviarPedido.mockResolvedValue({ ok: true, codigo: "x", naConta: true });
    for (const cupom of [aplicado(), cupomDe({ codigo: "NATAL10", espera: "Falta valor." })]) {
      memoria.vagas = [];
      await abrir(cupom).enviar();
      expect(cupom.tirar).toHaveBeenCalledOnce();
    }
  });

  it.each([
    ["sai", "tirar", "conferirDeNovo"],
    ["confere", "conferirDeNovo", "tirar"],
  ] as const)("recusa que diz %s: o que foi digitado fica", async (resposta, faz, nao) => {
    enviarPedido.mockResolvedValue({ ok: false, geral: "motivo", cupom: resposta });
    const cupom = aplicado();
    await abrir(cupom).enviar();
    expect(cupom[faz]).toHaveBeenCalledOnce();
    expect(cupom[nao]).not.toHaveBeenCalled();
    expect(aoMudar).not.toHaveBeenCalled();
    expect(memoria.vagas).toContain("motivo");
  });

  it("sem resposta do servidor, o cupom fica: a chave precisa ser a mesma", async () => {
    enviarPedido.mockRejectedValue(new Error("rede"));
    const cupom = aplicado();
    await abrir(cupom).enviar();
    expect(cupom.tirar).not.toHaveBeenCalled();
    expect(cupom.conferirDeNovo).not.toHaveBeenCalled();
  });
});
